"""Takes stock off the shelf for an order, and puts it back."""
from django.db import transaction
from django.db.models import F

from store.models import ProductSize


class SoldOut(Exception):
    def __init__(self, item):
        super().__init__(item.name)
        self.item = item


def in_fixed_order(items):
    """Always the same order, so two checkouts never wait on each other forever."""
    return sorted(items, key=lambda item: (str(item.product_id), item.size))


@transaction.atomic
def take_stock(items):
    """Takes every item, or none. Raises SoldOut with the item that ran out."""
    for item in in_fixed_order(items):
        # Checks and reduces the stock in one step, so two customers can't both get the last piece.
        enough = ProductSize.objects.filter(product=item.product_id, size=item.size, stock__gte=item.quantity)
        updated = enough.update(stock=F('stock') - item.quantity)
        if not updated:
            raise SoldOut(item)


@transaction.atomic
def return_stock(items):
    """A size that no longer exists on the product is skipped."""
    for item in in_fixed_order(items):
        row = ProductSize.objects.filter(product=item.product_id, size=item.size)
        row.update(stock=F('stock') + item.quantity)
