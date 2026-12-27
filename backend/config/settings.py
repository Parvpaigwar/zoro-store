import os
import secrets
from datetime import timedelta
from pathlib import Path

import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')

PRODUCTION = os.environ.get('PRODUCTION') == '1'
DEBUG = False  # errors go to the log; the API always answers in JSON

JWT_SECRET = os.environ.get('JWT_SECRET', '')
if not JWT_SECRET:
    if PRODUCTION:
        raise RuntimeError('JWT_SECRET must be set in production')
    JWT_SECRET = secrets.token_hex(32)  # admin sessions end on restart
SECRET_KEY = JWT_SECRET

# How long an admin stays signed in: 7d, 12h or 30m
_expires = os.environ.get('JWT_EXPIRES_IN') or '7d'
_unit = {'d': 'days', 'h': 'hours', 'm': 'minutes'}[_expires[-1]]
JWT_LIFETIME = timedelta(**{_unit: int(_expires[:-1])})

if PRODUCTION and not os.environ.get('DATABASE_URL'):
    raise RuntimeError('DATABASE_URL must be set in production')
DATABASES = {
    'default': dj_database_url.parse(
        os.environ.get('DATABASE_URL') or 'postgres:///zoro_store', conn_max_age=60, conn_health_checks=True
    )
}
DATABASES['default']['DISABLE_SERVER_SIDE_CURSORS'] = True  # works behind Supabase's connection pooler too
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

ALLOWED_HOSTS = ['*']  # the Host header is never used to build links
INSTALLED_APPS = [
    'rest_framework',
    'store',  # all the database tables
    'core',  # shared code
    'catalog',
    'orders',
    'reviews',
    'accounts',
    'dashboard',
    'pages',
]
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [],  # the shop needs no login; admin views use accounts.auth.AdminView
    'DEFAULT_PERMISSION_CLASSES': [],
    'DEFAULT_PARSER_CLASSES': ['core.parsers.SafeJSONParser'],  # views that take files set MultiPartParser themselves
    'DEFAULT_CONTENT_NEGOTIATION_CLASS': 'core.negotiation.AlwaysJSON',
    'DEFAULT_METADATA_CLASS': None,
    'DEFAULT_RENDERER_CLASSES': ['rest_framework.renderers.JSONRenderer'],
    'EXCEPTION_HANDLER': 'core.errors.exception_handler',
    'UNAUTHENTICATED_USER': None,
}
MIDDLEWARE = ['core.errors.ErrorMiddleware']
ROOT_URLCONF = 'config.urls'
WSGI_APPLICATION = 'config.wsgi.application'
APPEND_SLASH = False
DATA_UPLOAD_MAX_MEMORY_SIZE = 500 * 1024
DATA_UPLOAD_MAX_NUMBER_FILES = 12
PASSWORD_HASHERS = ['django.contrib.auth.hashers.PBKDF2PasswordHasher']

USE_TZ = True
TIME_ZONE = 'Asia/Kolkata'

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'loggers': {'store': {'handlers': ['console'], 'level': 'INFO'}},
}

IMAGES_DIR = BASE_DIR / 'public' / 'images'  # served at /images
UPLOAD_DIR = Path(os.environ.get('UPLOAD_DIR') or IMAGES_DIR / 'products')
STORE_DIST = BASE_DIR.parent / 'frontend' / 'dist'
ADMIN_DIST = BASE_DIR.parent / 'admin' / 'dist'

# Fly's proxy puts the visitor's address in this header; elsewhere it can't be trusted.
CLIENT_IP_HEADER = 'HTTP_FLY_CLIENT_IP' if os.environ.get('FLY_APP_NAME') else 'REMOTE_ADDR'

COD_FEE = int(os.environ.get('COD_FEE') or 150)  # delivery is included in prepaid prices
MAX_QUANTITY = 10  # per product and size in one order
MIN_PASSWORD_LENGTH = 8

CLOUDINARY_CLOUD_NAME = os.environ.get('CLOUDINARY_CLOUD_NAME', '')
CLOUDINARY_API_KEY = os.environ.get('CLOUDINARY_API_KEY', '')
CLOUDINARY_API_SECRET = os.environ.get('CLOUDINARY_API_SECRET', '')

RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID', '')
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET', '')
RAZORPAY_WEBHOOK_SECRET = os.environ.get('RAZORPAY_WEBHOOK_SECRET', '')
SHIPROCKET_EMAIL = os.environ.get('SHIPROCKET_EMAIL', '')
SHIPROCKET_PASSWORD = os.environ.get('SHIPROCKET_PASSWORD', '')
SHIPROCKET_PICKUP_LOCATION = os.environ.get('SHIPROCKET_PICKUP_LOCATION', '')
SHIPROCKET_WEBHOOK_TOKEN = os.environ.get('SHIPROCKET_WEBHOOK_TOKEN', '')
