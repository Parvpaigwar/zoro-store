import os

from django.core.management.base import BaseCommand

from store.catalog import seed_products
from store.models import Admin, Product


class Command(BaseCommand):
    help = 'First start: fills an empty catalogue and creates the first super admin from ADMIN_EMAIL and ADMIN_PASSWORD.'

    def handle(self, **_):
        if not Product.objects.exists():
            self.stdout.write(f'Added {seed_products()} products')
        if Admin.objects.filter(role='superadmin').exists():
            return
        email, password = os.environ.get('ADMIN_EMAIL', '').strip().lower(), os.environ.get('ADMIN_PASSWORD')
        if not email or not password:
            self.stderr.write('No super admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.')
            return
        admin = Admin(name=os.environ.get('ADMIN_NAME') or 'Super Admin', email=email, role='superadmin')
        admin.set_password(password)
        admin.save()
        self.stdout.write('Super admin created')
