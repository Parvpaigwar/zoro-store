import json
import re

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from store import cloudinary
from store.models import Product
from store.services import ServiceError

LOCAL = re.compile(r'"(/(?:images|media|videos)/[^"]+)"')
FIELDS = ('images', 'swatch_images', 'pack_options', 'videos')


def file_for(path):
    kind, _, name = path[1:].partition('/')
    if kind != 'images':
        folders = [settings.STORE_DIST / kind, settings.BASE_DIR.parent / 'frontend' / 'public' / kind]
    else:
        folders = [settings.IMAGES_DIR]
        if name.startswith('products/'):
            uploaded = settings.UPLOAD_DIR / name.removeprefix('products/')
            if uploaded.is_file():
                return uploaded
    return next((f / name for f in folders if (f / name).is_file()), None)


class Command(BaseCommand):
    help = "Copies every product photo and video to Cloudinary and points the products at the copies. The originals stay. Safe to repeat."

    def handle(self, **_):
        if not cloudinary.enabled():
            raise CommandError('Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET first')
        products = list(Product.objects.all())
        paths = sorted({p for product in products for field in FIELDS for p in LOCAL.findall(json.dumps(getattr(product, field)))})
        moved = {}
        for path in paths:
            found = file_for(path)
            if not found:
                self.stderr.write(f'Not found, left as it is: {path}')
                continue
            try:
                # The ending is part of the name, so clip.mp4 and its cover clip.jpg stay separate.
                moved[path] = cloudinary.upload(found, path[1:].replace('.', '-'))['src']
            except ServiceError as err:
                raise CommandError(f'{path}: {err}. No product was changed.') from None
        for product in products:
            # Read again under the save, so edits made while files were uploading are kept.
            product.refresh_from_db()
            for field in FIELDS:
                text = LOCAL.sub(lambda m: json.dumps(moved.get(m[1], m[1])), json.dumps(getattr(product, field)))
                setattr(product, field, json.loads(text))
            product.save(update_fields=FIELDS)
        self.stdout.write(f'{len(moved)} of {len(paths)} files are now on Cloudinary')
