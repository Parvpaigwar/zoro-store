import json
import re

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from catalog import cloudinary
from core.services import ServiceError
from store.models import Product

LOCAL_PATH = re.compile(r'"(/(?:images|media|videos)/[^"]+)"')  # like "/images/products/tee.jpg"
FIELDS = ('images', 'swatch_images', 'pack_options', 'videos')


def find_file(path):
    """The file on disk for a path like /images/products/tee.jpg. None when it is missing."""
    kind, _, name = path[1:].partition('/')
    if kind == 'images':
        candidates = [settings.IMAGES_DIR / name]
        if name.startswith('products/'):
            candidates.insert(0, settings.UPLOAD_DIR / name.removeprefix('products/'))
    else:
        candidates = [
            settings.STORE_DIST / kind / name,
            settings.BASE_DIR.parent / 'frontend' / 'public' / kind / name,
        ]
    for file in candidates:
        if file.is_file():
            return file
    return None


class Command(BaseCommand):
    help = "Copies every product photo and video to Cloudinary and points the products at the copies. The originals stay. Safe to repeat."

    def handle(self, **_):
        if not cloudinary.enabled():
            raise CommandError('Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET first')
        products = list(Product.objects.all())
        paths = self.find_paths(products)
        links = self.upload_all(paths)
        for product in products:
            self.update_product(product, links)
        self.stdout.write(f'{len(links)} of {len(paths)} files are now on Cloudinary')

    def find_paths(self, products):
        paths = set()
        for product in products:
            for field in FIELDS:
                text = json.dumps(getattr(product, field))
                paths.update(LOCAL_PATH.findall(text))
        return sorted(paths)

    def upload_all(self, paths):
        """Returns {local path: link on Cloudinary}."""
        links = {}
        for path in paths:
            file = find_file(path)
            if not file:
                self.stderr.write(f'Not found, left as it is: {path}')
                continue
            # The ending is part of the name, so clip.mp4 and its cover clip.jpg stay separate.
            public_id = path[1:].replace('.', '-')
            try:
                links[path] = cloudinary.upload(file, public_id)['src']
            except ServiceError as error:
                raise CommandError(f'{path}: {error}. No product was changed.') from None
        return links

    def update_product(self, product, links):
        def new_link(match):
            path = match[1]
            return json.dumps(links.get(path, path))

        # Read again just before saving, so edits made while files were uploading are kept.
        product.refresh_from_db()
        for field in FIELDS:
            text = json.dumps(getattr(product, field))
            text = LOCAL_PATH.sub(new_link, text)
            setattr(product, field, json.loads(text))
        product.save(update_fields=FIELDS)
