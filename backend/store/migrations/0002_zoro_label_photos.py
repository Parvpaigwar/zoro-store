"""The photos with the ZORO neck label have new file names, so browsers don't show the old ones from their cache."""
import json
import re

from django.db import migrations

OLD = re.compile(r'/(images/products|media)/(rgvtb|hdhdhd|hbtb|rgvbtbv|rtgt|rtgty|egtrgt5|out-pdp|rgvtb-1|grbvt53rb)\.webp')


def rename(text):
    return OLD.sub(r'/\1/zoro-\2.webp', text)


def forwards(apps, _schema):
    fields = ('images', 'swatch_images', 'pack_options')
    for product in apps.get_model('store', 'Product').objects.all():
        for field in fields:
            setattr(product, field, json.loads(rename(json.dumps(getattr(product, field)))))
        product.save(update_fields=fields)
    for item in apps.get_model('store', 'OrderItem').objects.filter(image__endswith='.webp'):
        item.image = rename(item.image)
        item.save(update_fields=['image'])


class Migration(migrations.Migration):
    dependencies = [('store', '0001_initial')]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
