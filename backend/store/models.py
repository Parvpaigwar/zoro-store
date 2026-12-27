import uuid

from django.contrib.auth.hashers import check_password, make_password
from django.db import models


class Base(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


def json_list():
    return models.JSONField(default=list)


class Product(Base):
    name = models.TextField()
    slug = models.TextField(unique=True)
    tagline = models.TextField(default='')
    description = models.TextField(default='')
    category = models.TextField()
    collections = json_list()  # handles from data/collections.json
    price = models.PositiveIntegerField()  # INR, whole rupees
    compare_at_price = models.PositiveIntegerField(null=True)
    unit_note = models.TextField(default='')
    color = models.TextField(default='')
    pack_label = models.TextField(default='')
    swatch_images = json_list()
    pack_options = json_list()  # {slug, label, unitLabel, price, image}
    model_note = models.TextField(default='')
    images = json_list()
    videos = json_list()  # {src, poster, caption}
    preorder = models.BooleanField(default=False)
    size_guide = models.JSONField(null=True)  # {title, note, rows, height, fitNote}
    faqs = json_list()  # {q, a}
    returns_faqs = json_list()
    highlights = json_list()
    details = json_list()  # {title, body}
    featured = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    sort_order = models.FloatField(default=0)

    class Meta:
        ordering = ['sort_order', '-created_at']

    @property
    def stock(self):
        return sum(size.stock for size in self.sizes.all())


class ProductSize(models.Model):
    product = models.ForeignKey(Product, models.CASCADE, related_name='sizes')
    size = models.TextField()
    stock = models.PositiveIntegerField(default=0)  # the database refuses to go below zero
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['position']
        constraints = [models.UniqueConstraint(fields=['product', 'size'], name='one_row_per_size')]


class Order(Base):
    # payment_pending: online order waiting for payment. returned: parcel came back undelivered.
    STATUSES = ['payment_pending', 'placed', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled']

    number = models.TextField(unique=True)
    checkout_key = models.TextField(unique=True, null=True)  # makes a retried checkout return the same order
    status = models.TextField(default='placed', db_index=True)

    customer_name = models.TextField()
    customer_email = models.TextField(db_index=True)
    customer_phone = models.TextField()
    line1 = models.TextField()
    line2 = models.TextField(default='')
    city = models.TextField()
    state = models.TextField()
    pincode = models.TextField()

    subtotal = models.PositiveIntegerField()
    cod_fee = models.PositiveIntegerField(default=0)
    total = models.PositiveIntegerField()

    payment_method = models.TextField(default='cod')  # cod, prepaid
    # pending, paid, refund_due (money received for a closed order), refunding, refunded
    payment_status = models.TextField(default='pending')
    razorpay_order_id = models.TextField(null=True, db_index=True)
    razorpay_payment_id = models.TextField(null=True)
    paid_at = models.DateTimeField(null=True)

    sr_order_id = models.TextField(default='')
    shipment_id = models.TextField(default='')
    awb = models.TextField(default='', db_index=True)
    courier = models.TextField(default='')
    pickup_requested = models.BooleanField(default=False)
    booking_until = models.DateTimeField(null=True)  # stops two admins booking the same parcel
    tracking_status = models.TextField(default='')
    tracking_status_id = models.IntegerField(default=0)
    etd = models.TextField(default='')
    tracking_events = json_list()
    tracked_at = models.DateTimeField(null=True)

    delivered_at = models.DateTimeField(null=True)  # starts the return window

    class Meta:
        ordering = ['-created_at']


class OrderItem(models.Model):
    """A snapshot, so later product changes don't alter past orders."""

    order = models.ForeignKey(Order, models.CASCADE, related_name='items')
    product = models.ForeignKey(Product, models.SET_NULL, null=True)
    name = models.TextField()
    slug = models.TextField()
    image = models.TextField(default='')
    size = models.TextField()
    price = models.PositiveIntegerField()
    quantity = models.PositiveIntegerField()

    class Meta:
        ordering = ['id']


class Review(Base):
    STATUSES = ['pending', 'approved', 'rejected']

    product = models.ForeignKey(Product, models.CASCADE)
    name = models.TextField()
    email = models.TextField(default='')  # admin only, never sent to the store
    rating = models.PositiveSmallIntegerField()
    title = models.TextField(default='')
    body = models.TextField()
    size = models.TextField(default='')
    verified = models.BooleanField(default=False)
    status = models.TextField(default='pending')
    source = models.TextField(default='')  # 'parent': written by a customer of the parent brand, always labelled
    photos = json_list()
    import_key = models.TextField(default='')

    class Meta:
        ordering = ['-created_at', 'id']
        indexes = [models.Index(fields=['product', 'status', '-created_at'])]
        constraints = [models.UniqueConstraint(fields=['import_key'], condition=~models.Q(import_key=''), name='review_imported_once')]


class ReturnRequest(Base):
    STATUSES = ['requested', 'approved', 'rejected', 'completed']

    order = models.ForeignKey(Order, models.CASCADE)
    email = models.TextField()
    type = models.TextField()  # return, exchange
    exchange_size = models.TextField(default='')
    reason = models.TextField()
    details = models.TextField(default='')
    status = models.TextField(default='requested')

    class Meta:
        ordering = ['-created_at']


class StockAlert(Base):
    product = models.ForeignKey(Product, models.CASCADE)
    size = models.TextField()
    email = models.TextField()

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['product', 'size', 'email'], name='one_alert_per_size')]


class Subscriber(Base):
    email = models.TextField(unique=True)


class Admin(Base):
    ROLES = ['superadmin', 'admin']

    name = models.TextField()
    email = models.TextField(unique=True)
    password_hash = models.TextField()
    role = models.TextField(default='admin')
    active = models.BooleanField(default=True)
    last_login_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['created_at']

    def set_password(self, password):
        self.password_hash = make_password(password)

    def check_password(self, password):
        return check_password(password, self.password_hash)
