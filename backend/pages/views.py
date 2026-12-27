"""Everything that is not the shop's data: health check, newsletter, images and the built React apps."""
import re
from pathlib import Path

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse
from django.utils._os import safe_join
from django.views import View
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError
from core.helpers import clean_email
from core.rate_limit import RateLimit
from store.models import Subscriber


class HealthView(APIView):
    """
    Tells the hosting company that the server is running.

    GET /api/health
    """

    def get(self, request):
        return Response({'ok': True})


class SubscribeView(APIView):
    """
    Newsletter sign-up.

    POST /api/subscribe

    Request: {"email": "asha@example.com"}
    """

    limit = RateLimit()

    def post(self, request):
        self.limit.check(request)
        email = clean_email(request.data.get('email'))
        if not email:
            raise ApiError(400, 'Please enter a valid email address')
        Subscriber.objects.get_or_create(email=email)
        return Response({'message': "You're subscribed — welcome to ZORO!"})


class ApiNotFoundView(View):
    """Any other address under /api."""

    def dispatch(self, request, *args, **kwargs):
        raise ApiError(404, 'Not found')


# --- files ------------------------------------------------------------------------------------------------------


class FileView(View):
    """Base of the views that send a file. They only answer GET."""

    http_method_names = ['get', 'head']

    def http_method_not_allowed(self, request, *args, **kwargs):
        raise ApiError(404, 'Not found')


def find_file(folder, name):
    """None when there is no such file, or when the name tries to leave the folder."""
    try:
        path = Path(safe_join(folder, name))
    except (ValueError, SuspiciousFileOperation):
        return None
    if not path.is_file():
        return None
    return path


class ImageView(FileView):
    """
    Product images.

    GET /images/<name>
    """

    def get(self, request, name):
        path = None
        # Photos uploaded in the admin panel come first, then the images that ship with the code.
        if name.startswith('products/'):
            path = find_file(settings.UPLOAD_DIR, name.removeprefix('products/'))
        if not path:
            path = find_file(settings.IMAGES_DIR, name)
        if not path:
            raise ApiError(404, 'Not found')
        headers = {'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff'}
        return FileResponse(path.open('rb'), headers=headers)


class PageView(FileView):
    """
    Every page of the shop and the admin panel. React decides what to show, so they all get index.html.

    GET /<anything>
    """

    def get(self, request):
        is_admin = re.match(r'/admin(/|$)', request.path)
        folder = settings.ADMIN_DIST if is_admin else settings.STORE_DIST
        index = folder / 'index.html'

        last_part = request.path.split('/')[-1]
        is_missing_file = '.' in last_part  # like /logo.png
        if is_missing_file or not index.is_file():
            raise ApiError(404, 'Not found')
        return FileResponse(index.open('rb'), content_type='text/html; charset=utf-8', headers={'Cache-Control': 'no-cache'})
