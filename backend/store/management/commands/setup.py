import os

from django.core.management.base import BaseCommand

from catalog.products import seed_products
from store.models import Admin, Product


class Command(BaseCommand):
    help = 'First start: fills an empty catalogue and creates the first super admin from ADMIN_EMAIL and ADMIN_PASSWORD.'

    def handle(self, **_):
        self.add_products()
        self.add_super_admin()

    def add_products(self):
        if Product.objects.exists():
            return
        count = seed_products()
        self.stdout.write(f'Added {count} products')

    def add_super_admin(self):
        if Admin.objects.filter(role='superadmin').exists():
            return
        name = os.environ.get('ADMIN_NAME') or 'Super Admin'
        email = os.environ.get('ADMIN_EMAIL', '').strip().lower()
        password = os.environ.get('ADMIN_PASSWORD')
        if not email or not password:
            self.stderr.write('No super admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.')
            return
        admin = Admin(name=name, email=email, role='superadmin')
        admin.set_password(password)
        admin.save()
        self.stdout.write('Super admin created')
