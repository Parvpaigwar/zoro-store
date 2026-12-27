"""Admin sign-in, passwords and the team."""
import jwt
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.utils.timezone import now
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError
from core.helpers import clean_email, clean_text, format_date
from core.rate_limit import RateLimit
from store.models import Admin

from .auth import AdminView, SuperAdminView, find_row


def check_new_password(password, label='Password'):
    if not isinstance(password, str) or len(password) < settings.MIN_PASSWORD_LENGTH:
        raise ApiError(400, f'{label} must be at least {settings.MIN_PASSWORD_LENGTH} characters')


def admin_json(admin):
    data = {
        '_id': str(admin.id),
        'name': admin.name,
        'email': admin.email,
        'role': admin.role,
        'active': admin.active,
        'createdAt': format_date(admin.created_at),
    }
    if admin.last_login_at:
        data['lastLoginAt'] = format_date(admin.last_login_at)
    return data


def create_token(admin):
    token_data = {'sub': str(admin.id), 'role': admin.role, 'exp': now() + settings.JWT_LIFETIME}
    return jwt.encode(token_data, settings.JWT_SECRET, algorithm='HS256')


class LoginView(APIView):
    """
    Sign in to the admin panel.

    POST /api/admin/auth/login   (public)

    Request:  {"email": "admin@example.com", "password": "..."}
    Response: {"token": "eyJ...", "admin": {"_id": "...", "name": "...", "role": "superadmin", ...}}

    Send the token with every admin request: "Authorization: Bearer <token>"
    """

    limit = RateLimit(limit=10, message='Too many sign-in attempts. Try again in 15 minutes.')

    def post(self, request):
        self.limit.check(request)
        email = request.data.get('email')
        password = request.data.get('password')
        if not isinstance(email, str) or not isinstance(password, str):
            raise ApiError(400, 'Email and password are required')

        # Find the admin
        admin = Admin.objects.filter(email=email.strip().lower(), active=True).first()
        if not admin:
            make_password(password)  # takes as long as a real check, so nobody can find out which emails exist
            raise ApiError(401, 'Incorrect email or password')

        # Check the password
        if not admin.check_password(password):
            raise ApiError(401, 'Incorrect email or password')

        admin.last_login_at = now()
        admin.save()
        return Response({'token': create_token(admin), 'admin': admin_json(admin)})


class MeView(AdminView):
    """
    The signed-in admin.

    GET /api/admin/auth/me
    """

    def get(self, request):
        return Response(admin_json(request.user))


class ChangePasswordView(AdminView):
    """
    Change your own password.

    POST /api/admin/auth/password

    Request: {"currentPassword": "...", "newPassword": "..."}
    """

    def post(self, request):
        admin = request.user
        current_password = request.data.get('currentPassword')
        new_password = request.data.get('newPassword')

        check_new_password(new_password, 'New password')
        if not isinstance(current_password, str) or not admin.check_password(current_password):
            raise ApiError(400, 'Current password is incorrect')

        admin.set_password(new_password)
        admin.save()
        return Response({'ok': True})


class TeamView(SuperAdminView):
    """
    All admins.

    GET  /api/admin/admins
    POST /api/admin/admins

    Request: {"name": "Asha", "email": "asha@example.com", "password": "...", "role": "admin"}
    """

    def get(self, request):
        return Response([admin_json(admin) for admin in Admin.objects.all()])

    def post(self, request):
        name = clean_text(request.data.get('name'), 100)
        email = clean_email(request.data.get('email'))
        password = request.data.get('password')
        role = request.data.get('role', 'admin')

        if not name or not email:
            raise ApiError(400, 'A name and a valid email are required')
        if role not in Admin.ROLES:
            raise ApiError(400, 'Invalid role')
        check_new_password(password)

        admin = Admin(name=name, email=email, role=role)
        admin.set_password(password)
        try:
            with transaction.atomic():
                admin.save()
        except IntegrityError:
            raise ApiError(409, 'An admin with that email already exists') from None
        return Response(admin_json(admin), status=201)


class TeamMemberView(SuperAdminView):
    """
    One admin.

    PATCH  /api/admin/admins/<id>
    DELETE /api/admin/admins/<id>

    Request (send only what changes): {"role": "admin", "active": false, "password": "..."}
    """

    def patch(self, request, pk):
        admin = find_row(Admin, pk, 'Admin')
        data = request.data

        # A super admin can't lock themselves out
        if admin == request.user and ('role' in data or 'active' in data):
            raise ApiError(400, "You can't change your own role or status")

        if 'role' in data:
            if data['role'] not in Admin.ROLES:
                raise ApiError(400, 'Invalid role')
            admin.role = data['role']
        if 'active' in data:
            admin.active = bool(data['active'])
        if 'password' in data:
            check_new_password(data['password'])
            admin.set_password(data['password'])
        admin.save()
        return Response(admin_json(admin))

    def delete(self, request, pk):
        admin = find_row(Admin, pk, 'Admin')
        if admin == request.user:
            raise ApiError(400, "You can't delete yourself")
        admin.delete()
        return Response({'ok': True})
