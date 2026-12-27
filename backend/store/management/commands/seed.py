from django.core.management.base import BaseCommand

from catalog.products import seed_products


class Command(BaseCommand):
    help = 'Adds missing products from catalog/data/products.json.'

    def add_arguments(self, parser):
        parser.add_argument('--force', action='store_true', help='also overwrite existing products and their stock')

    def handle(self, force, **_):
        self.stdout.write(f'Checked {seed_products(force)} products')
