from django.db import migrations

OLD = 'None if the item is defective or we sent the wrong one. For other returns a return-shipping fee may apply, and we tell you the amount before you confirm.'
NEW = 'Rs. 100 per return or exchange. There is no charge if the item is damaged or defective, or if we sent the wrong one.'


def replace(old, new):
    def run(apps, _schema_editor):
        """Only the original answer changes; one rewritten in the admin panel stays."""
        for product in apps.get_model('store', 'Product').objects.all():
            faqs = [{**f, 'a': new} if f.get('a') == old else f for f in product.returns_faqs]
            if faqs != product.returns_faqs:
                product.returns_faqs = faqs
                product.save(update_fields=['returns_faqs'])

    return run


class Migration(migrations.Migration):
    dependencies = [('store', '0003_parent_reviews')]
    operations = [migrations.RunPython(replace(OLD, NEW), replace(NEW, OLD))]
