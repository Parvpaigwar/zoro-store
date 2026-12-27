import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
application = get_wsgi_application()

from django.conf import settings  # noqa: E402

from orders.payments import start_unpaid_timer  # noqa: E402

start_unpaid_timer()

if settings.PRODUCTION:
    # One server for everything: built store, admin panel and images (with range requests for video).
    from whitenoise import WhiteNoise

    application = WhiteNoise(application, max_age=7 * 24 * 3600, immutable_file_test=lambda _path, url: '/assets/' in url)
    application.add_files(settings.STORE_DIST)
    application.add_files(settings.ADMIN_DIST, prefix='admin/')
    application.add_files(settings.IMAGES_DIR, prefix='images/')
