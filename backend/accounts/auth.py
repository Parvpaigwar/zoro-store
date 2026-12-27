"""Checks that a request comes from a signed-in admin."""
import jwt
from django.conf import settings
from rest_framework.authentication import BaseAuthentication
from rest_framework.views import APIView

from core.errors import ApiError
from core.helpers import clean_uuid
from core.services import ServiceError
from store.models import Admin


class AdminAuthentication(BaseAuthentication):
    """Reads the header "Authorization: Bearer <token>". The admin is then in request.user."""

    def authenticate(self, request):
        header = request.headers.get('Authorization', '')
        scheme, _, token = header.partition(' ')
        if scheme != 'Bearer' or not token:
            raise ApiError(401, 'Not signed in')

        try:
            token_data = jwt.decode(token, settings.JWT_SECRET, algorithms=['HS256'], options={'require': ['exp', 'sub']})
        except jwt.InvalidTokenError:
            raise ApiError(401, 'Session expired — please sign in again') from None

        # The admin is read on every request, so disabling an account works immediately.
        admin = Admin.objects.filter(pk=clean_uuid(token_data['sub']), active=True).first()
        if not admin:
            raise ApiError(401, 'Account disabled')
        return admin, token


class AdminView(APIView):
    """Base of every admin panel API. Any signed-in admin may use it."""

    authentication_classes = [AdminAuthentication]

    def handle_exception(self, error):
        # Courier and payment errors are useful to the admin, so show them.
        if isinstance(error, ServiceError):
            error = ApiError(502, str(error))
        return super().handle_exception(error)


class SuperAdminView(AdminView):
    """Base of the APIs only a super admin may use."""

    def check_permissions(self, request):
        if request.user.role != 'superadmin':
            raise ApiError(403, 'Not allowed')


# --- used by the admin pages that list, open and change rows -----------------------------------------------------


def find_row(model, pk, name):
    row = model.objects.filter(pk=clean_uuid(pk)).first()
    if not row:
        raise ApiError(404, f'{name} not found')
    return row


def filter_by_status(request, rows):
    """Uses ?status= when it is a real status. At most 500 rows."""
    status = request.GET.get('status')
    if status in rows.model.STATUSES:
        rows = rows.filter(status=status)
    return rows[:500]


def change_status(request, model, pk, name):
    status = request.data.get('status')
    if status not in model.STATUSES:
        raise ApiError(400, 'Invalid status')
    row = find_row(model, pk, name)
    row.status = status
    row.save()
    return row
