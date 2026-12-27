import hashlib
import hmac
import json
import tempfile
import threading
from io import StringIO
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils.timezone import now

from accounts.views import LoginView
from catalog.products import seed_products
from catalog.views import NotifyMeView
from core.services import ServiceError
from orders import shiprocket
from orders.payments import cancel_if_unpaid
from orders.views import ConfirmPaymentView, CreateOrderView, CreateReturnView, DeliveryEstimateView
from pages.views import SubscribeView
from reviews.views import ProductReviewsView

from .models import Admin, Order, Product, ProductSize

KEYS = {
    'RAZORPAY_KEY_ID': 'rzp_test', 'RAZORPAY_KEY_SECRET': 'sec', 'RAZORPAY_WEBHOOK_SECRET': 'whs', 'SHIPROCKET_EMAIL': 'a',
    'CLOUDINARY_CLOUD_NAME': 'shop', 'CLOUDINARY_API_KEY': '123', 'CLOUDINARY_API_SECRET': 'csec', 'SHIPROCKET_PASSWORD': 'b', 'SHIPROCKET_PICKUP_LOCATION': 'Home', 'SHIPROCKET_WEBHOOK_TOKEN': 'ck',
}
OFF = dict.fromkeys(KEYS, '')
FAST = {'PASSWORD_HASHERS': ['django.contrib.auth.hashers.MD5PasswordHasher']}


def sign(secret, message):
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()


class Response:
    def __init__(self, data, status=200):
        self.data, self.status_code, self.ok = data, status, status < 400

    def json(self):
        return self.data


class Services:
    """Stands in for Razorpay and Shiprocket."""

    def __init__(self):
        self.calls, self.payments, self.wallet_empty, self.refund_status = [], {}, False, 200

    def __call__(self, method, url, timeout, **options):
        path, data = url.split('/v1')[1].removeprefix('/external'), options.get('json')
        self.calls.append((path, data))
        if path == '/orders':
            return Response({'id': f'order_{len(self.calls)}'})
        if path.endswith('/payments'):
            return Response({'items': self.payments.get(path.split('/')[2], [])})
        if path.endswith('/capture'):
            return Response({'id': path.split('/')[2], 'status': 'captured'})
        if path.endswith('/refund'):
            return Response({'error': {'description': 'no balance'}}, self.refund_status)
        if path == '/courier/assign/awb' and self.wallet_empty:
            return Response({'message': 'Insufficient wallet balance'}, 400)
        return Response({
            '/auth/login': {'token': 't'},
            '/orders/create/adhoc': {'order_id': 9, 'shipment_id': 7},
            '/courier/assign/awb': {'response': {'data': {'awb_code': 'AWB1', 'courier_name': 'Delhivery'}}},
            '/courier/generate/label': {'label_url': 'https://x/l.pdf'},
            '/settings/company/pickup': {'data': {'shipping_address': [{'pickup_location': 'Home', 'pin_code': '452001'}]}},
            '/courier/serviceability/': {'data': {'available_courier_companies': [{'estimated_delivery_days': '4'}, {'estimated_delivery_days': '3'}]}},
        }.get(path, {}))

    def count(self, ending):
        return sum(path.endswith(ending) for path, _ in self.calls)


class Helpers:
    def setUp(self):
        for view in (LoginView, NotifyMeView, ConfirmPaymentView, CreateOrderView, CreateReturnView, DeliveryEstimateView, SubscribeView, ProductReviewsView):
            view.limit.visitors.clear()
        DeliveryEstimateView.saved.clear()
        shiprocket._session.update(token=None, expires=0)
        self.services = Services()
        patcher = patch('core.services.requests.request', self.services)
        patcher.start()
        self.addCleanup(patcher.stop)
        seed_products()
        self.tee = Product.objects.get(slug='perfect-fit-tee')
        admin = Admin(name='A', email='a@test.local', role='superadmin')
        admin.set_password('test-pass-123')
        admin.save()

    def call(self, method, path, data=None, status=200, token=None, client=None, **headers):
        if token:
            headers['Authorization'] = f'Bearer {token}'
        content = data if isinstance(data, str) else json.dumps(data or {})
        r = (client or self.client).generic(method, f'/api{path}', content if method != 'GET' else '', content_type='application/json', headers=headers)
        self.assertEqual(r.status_code, status, r.content[:300])
        return r.json()

    def sign_in(self, email='a@test.local', password='test-pass-123'):
        return self.call('POST', '/admin/auth/login', {'email': email, 'password': password})['token']

    def cart(self, quantity=1, size='M', **extra):
        return {
            'items': [{'productId': str(self.tee.id), 'size': size, 'quantity': quantity}],
            'customer': {'name': 'Test User', 'email': 'T@example.com', 'phone': '+91 98765 43210'},
            'shippingAddress': {'line1': '1 Road', 'city': 'Indore', 'state': 'Madhya Pradesh', 'pincode': '452001'},
            **extra,
        }

    def stock(self, size='M'):
        return ProductSize.objects.get(product=self.tee, size=size).stock


@override_settings(**OFF, **FAST)
class StoreTests(Helpers, TestCase):
    def test_catalogue(self):
        self.assertEqual(len(self.call('GET', '/products')), 12)
        tee = self.call('GET', '/products/perfect-fit-tee')
        self.assertEqual((tee['price'], tee['compareAtPrice'], tee['stock'], tee['inStock'], tee['rating']['count']), (599, 799, 125, True, 0))
        self.assertEqual(self.call('GET', '/collections/all')['products'][0]['slug'], 'perfect-fit-tee')
        self.assertTrue(all('tanks' in p['collections'] for p in self.call('GET', '/collections/tanks')['products']))
        self.assertEqual([p['slug'] for p in self.call('GET', '/products?q=quarter%20zip')], ['perfect-fit-quarter-zip'])
        self.assertEqual(self.call('GET', '/products?q=%25'), [])
        for path in ('/products/nope', '/collections/nope', '/nope', '/products/a/b'):
            self.call('GET', path, status=404)
        self.call('GET', '/products?q=%00', status=400)

    def test_bad_input(self):
        self.call('POST', '/orders', '{bad', 400)
        self.call('POST', '/orders', '"\\ud800"', 400)
        self.call('POST', '/orders', '{"a":"\\u0000"}', 400)
        self.call('POST', '/orders', '[]', 400)
        for change in (
            {'items': []}, {'items': [None]}, {'items': [{'productId': 'x', 'size': 'M', 'quantity': 1}]}, {'customer': None},
            {'items': [{'productId': str(self.tee.id), 'size': 'M', 'quantity': True}]}, {'shippingAddress': {'line1': 'x' * 201}},
        ):
            self.call('POST', '/orders', self.cart(**change), 400)
            CreateOrderView.limit.visitors.clear()
        self.call('POST', '/orders', self.cart(quantity=11), 400)
        self.call('POST', '/orders', self.cart(size='XXL'), 400)
        self.assertEqual(self.stock(), 25)

    def test_cod_and_whatsapp_orders(self):
        cod = self.call('POST', '/orders', self.cart(checkoutKey='k'), 201)
        self.assertEqual((cod['total'], cod['codFee'], cod['status'], cod['customer']['phone'], cod['customer']['email']), (749, 150, 'placed', '9876543210', 't@example.com'))
        self.assertEqual(self.call('POST', '/orders', self.cart(checkoutKey='k'))['orderNumber'], cod['orderNumber'])
        self.assertEqual(self.stock(), 24)
        self.assertEqual(self.call('GET', f"/orders/{cod['orderNumber'].lower()}")['total'], 749)

        prepaid = self.call('POST', '/orders', self.cart(paymentMethod='prepaid'), 201)
        self.assertEqual((prepaid['total'], prepaid['status'], 'checkout' in prepaid), (599, 'placed', False))
        token, url = self.sign_in(), f"/admin/orders/{prepaid['orderNumber']}"
        self.call('POST', f"/orders/{prepaid['orderNumber']}/payment", {'paymentId': 'x', 'signature': 'y'}, 400)
        self.call('POST', f'{url}/paid', status=401)
        self.call('POST', f"/admin/orders/{cod['orderNumber']}/paid", status=400, token=token)
        self.assertEqual(self.call('POST', f'{url}/paid', token=token)['order']['payment']['status'], 'paid')
        self.assertEqual(self.call('PATCH', url, {'status': 'cancelled'}, token=token)['order']['payment']['status'], 'refund_due')
        self.assertEqual(self.stock(), 24)
        self.assertEqual(self.call('POST', f'{url}/refund', token=token)['order']['payment']['status'], 'refunded')
        self.call('POST', f'{url}/refund', status=400, token=token)
        self.assertEqual(self.call('GET', '/admin/stats', token=token)['revenue'], 749)

    def test_reviews(self):
        self.call('POST', '/orders', self.cart(), 201)
        review = {'name': 'R', 'email': 't@example.com', 'rating': 4, 'title': 'Good', 'body': 'Nice fit', 'size': 'M'}
        self.call('POST', '/products/perfect-fit-tee/reviews', review, 201)
        self.call('POST', '/products/perfect-fit-tee/reviews', {**review, 'rating': 6}, 400)
        self.assertEqual(self.call('GET', '/products/perfect-fit-tee/reviews')['reviews'], [])
        token = self.sign_in()
        pending = self.call('GET', '/admin/reviews?status=pending', token=token)[0]
        self.assertTrue(pending['verified'])
        self.call('PATCH', f"/admin/reviews/{pending['_id']}", {'status': 'approved'}, token=token)
        shown = self.call('GET', '/products/perfect-fit-tee/reviews?q=nice&sort=lowest&page=1')
        self.assertEqual((shown['average'], shown['count'], shown['histogram']['4'], len(shown['reviews'])), (4, 1, 1, 1))
        self.assertNotIn('email', shown['reviews'][0])
        self.assertEqual(self.call('GET', '/products/perfect-fit-tee')['rating'], {'average': 4, 'count': 1, 'shared': False})
        # every product shows it, and a different garment says which product it is about
        for slug, about in (('perfect-fit-tee-3-pack', None), ('rib-tank-3-pack', {'name': 'PERFECT FIT TEE', 'slug': 'perfect-fit-tee'})):
            other = self.call('GET', f'/products/{slug}/reviews')
            self.assertEqual((other['count'], other['reviews'][0]['about']), (1, about))
            self.assertEqual(self.call('GET', f'/products/{slug}')['rating'], {'average': 4, 'count': 1, 'shared': bool(about)})
        self.call('DELETE', f"/admin/reviews/{pending['_id']}", token=token)

    def send_csv(self, token, rows, status=200, header='product_handle,rating,title,body,review_date,reviewer_name,reviewer_email,picture_urls', **fields):
        upload = SimpleUploadedFile('r.csv', '\n'.join([header, *rows]).encode(), 'text/csv')
        r = self.client.post('/api/admin/reviews/import', {'file': upload, **fields}, headers={'Authorization': f'Bearer {token}'})
        self.assertEqual(r.status_code, status, r.content[:300])
        return r.json()

    def test_import_parent_reviews(self):
        token, url = self.sign_in(), '/products/perfect-fit-tee/reviews'
        rows = [
            'perfect-fit-tee,5,Great,"Fits well, soft",2026-01-31,Asha,a@b.co,https://x.co/1.jpg',
            'perfect-fit-tee,1,,Shrank,2026-02-01 10:00:00 UTC,Ravi,,http://x.co/2.jpg',
            'perfect-fit-tee,1,,Shrank,2026-02-01 10:00:00 UTC,Ravi,,http://x.co/2.jpg',
            'perfect-fit-tee,4,,I love minks,2026-02-02,Om,,',
            'other-tee,3,,Okay,2026-02-03,Jo,,',
            'perfect-fit-tee,6,,Bad rating,2026-02-03,Jo,,',
            'perfect-fit-tee,5,,Bad date,31/01/2026,Jo,,',
            'perfect-fit-tee,5,,EXAMPLE: text,2026-02-03,Jo,,',
        ]
        self.send_csv('bad', rows, 401)
        self.send_csv(token, ['x'], 400, header='nope')
        seen = self.send_csv(token, rows)
        self.assertEqual((seen['total'], seen['heldBack'], seen['errorCount'], [p['slug'] for p in seen['products']]), (4, 1, 3, ['', 'perfect-fit-tee']))
        self.assertEqual(self.call('GET', url)['parentCount'], 0)

        chosen = {'perfect-fit-tee': 'perfect-fit-tee', 'other-tee': ''}
        self.send_csv(token, rows, 400, save='1', products=json.dumps(chosen))
        self.send_csv(token, rows, 400, save='1', sameProduct='1', kind='parent', products='{"perfect-fit-tee":"perfect-fit-tee"}')
        self.send_csv(token, rows, 400, save='1', sameProduct='1', products=json.dumps(chosen))
        send = lambda **more: self.send_csv(token, rows, save='1', sameProduct='1', kind='parent', products=json.dumps(chosen), **more)
        self.assertEqual((send()['added'], send()['updated']), (3, 3))
        own, parent = self.call('GET', url), self.call('GET', url + '?from=parent')
        self.assertEqual((own['count'], own['reviews'], own['parentCount']), (0, [], 2))
        self.assertEqual((parent['count'], parent['average'], parent['notShown']), (2, 3, 1))
        first = parent['reviews'][1]
        self.assertEqual((first['name'], first['photos'], first['body'], first['createdAt'][:10]), ('Customer', [], 'Fits well, soft', '2026-01-31'))
        self.assertEqual((first['source'], first['verified'], 'email' in first), ('parent', False, False))
        send(showPeople='1')
        self.assertEqual([(r['name'], r['photos']) for r in self.call('GET', url + '?from=parent')['reviews']], [('Ravi', []), ('Asha', ['https://x.co/1.jpg'])])
        self.assertEqual([r['name'] for r in self.call('GET', url + '?from=parent&sort=photos')['reviews']], ['Asha', 'Ravi'])
        self.assertEqual(self.call('GET', '/products/perfect-fit-tee')['rating']['count'], 0)

        self.call('DELETE', f"/admin/reviews/{first['_id']}", status=400, token=token)
        self.call('PATCH', f"/admin/reviews/{first['_id']}", {'status': 'rejected'}, token=token)
        send()
        self.assertEqual(self.call('GET', url + '?from=parent')['notShown'], 2)
        self.assertEqual(self.call('DELETE', '/admin/reviews/import', token=token)['removed'], 3)

    def test_import_store_reviews(self):
        token, url = self.sign_in(), '/products/perfect-fit-tee/reviews'
        rows = ['perfect-fit-tee,4,Great,Fits well,2026-01-31,Asha,,']
        fields = {'save': '1', 'sameProduct': '1', 'showPeople': '1', 'products': '{"perfect-fit-tee":"perfect-fit-tee"}'}
        self.assertEqual(self.send_csv(token, rows, kind='store', **fields)['added'], 1)
        self.assertEqual(self.send_csv(token, rows, kind='store', **fields)['updated'], 1)
        self.send_csv(token, rows, 400, kind='parent', **fields)
        self.assertEqual(self.call('GET', url)['count'], 0)  # waits for approval
        pending = self.call('GET', '/admin/reviews?status=pending', token=token)[0]
        self.call('PATCH', f"/admin/reviews/{pending['_id']}", {'status': 'approved'}, token=token)
        own = self.call('GET', url)
        self.assertEqual((own['count'], own['average'], own['parentCount']), (1, 4, 0))
        shown = own['reviews'][0]
        self.assertEqual((shown['name'], shown['source'], shown['verified'], shown['createdAt'][:10]), ('Asha', '', False, '2026-01-31'))
        self.assertEqual(self.call('DELETE', '/admin/reviews/import', token=token)['removed'], 0)
        self.call('DELETE', f"/admin/reviews/{pending['_id']}", token=token)

    def test_database(self):
        token, tee = self.sign_in(), str(self.tee.id)
        get = lambda path, status=200: self.call('GET', f'/admin/database{path}', status=status, token=token)
        run = lambda sql, status=200: self.call('POST', '/admin/database/query', {'sql': sql}, status, token=token)
        self.call('GET', '/admin/database', status=401)
        staff = Admin(name='B', email='b@test.local')
        staff.set_password('test-pass-123')
        staff.save()
        self.call('GET', '/admin/database', status=403, token=self.sign_in('b@test.local'))

        tables = {t['name']: t for t in get('')['tables']}
        link = next(c for c in tables['store_productsize']['columns'] if c['name'] == 'product_id')
        self.assertEqual(link['references'], {'table': 'store_product', 'column': 'id'})
        self.assertTrue(tables['store_product']['columns'][0]['primary'])
        admins = get('/tables/store_admin')
        self.assertEqual({r[admins['columns'].index('password_hash')] for r in admins['rows']}, {'••••••'})
        get('/tables/store_admin?column=password_hash&op=contains&value=a', 400)
        get('/tables/pg_authid', 404)
        self.assertEqual(get(f'/tables/store_productsize?column=product_id&op=eq&value={tee}&sort=stock&dir=desc')['total'], self.tee.sizes.count())
        get('/tables/store_productsize?column=stock&op=gt&value=abc', 400)
        ProductSize.objects.filter(product=self.tee, size='M').update(stock=9)
        self.assertEqual(get('/tables/store_productsize?sort=stock&dir=asc')['rows'][0][2], '9')  # sorted as a number, not as text
        ProductSize.objects.filter(product=self.tee, size='M').update(stock=25)

        # rows can be edited, but not accounts, keys or broken links
        url = '/admin/database/tables/store_product'
        self.call('PATCH', url, {'key': tee, 'changes': {'name': 'New "name"'}}, token=token)
        self.assertEqual(Product.objects.get(pk=tee).name, 'New "name"')
        for changes in ({'id': tee}, {'nope': 'x'}, {'name': None}, {'created_at': 'soon'}, {}, {'name" = 1 --': 'x'}):
            self.call('PATCH', url, {'key': tee, 'changes': changes}, 400, token=token)
        self.call('DELETE', url, {'key': tee}, 400, token=token)
        self.assertTrue(Product.objects.filter(pk=tee).exists())
        self.call('PATCH', '/admin/database/tables/store_admin', {'key': str(staff.id), 'changes': {'role': 'superadmin'}}, 400, token=token)
        url = '/admin/database/tables/store_subscriber'
        key = self.call('POST', url, {'values': {'email': 'new@test.local'}}, 201, token=token)['key']
        self.assertEqual(get('/tables/store_subscriber?column=email&op=eq&value=new@test.local')['total'], 1)
        self.call('DELETE', url, {'key': key}, token=token)
        self.call('DELETE', url, {'key': key}, 404, token=token)

        self.assertEqual(run('SELECT 1 AS a, 2 AS a;')['rows'], [[1, 2]])
        self.assertEqual(run('WITH x AS (SELECT name FROM store_product) SELECT count(*) FROM x')['rows'], [[Product.objects.count()]])
        self.assertTrue(run('SELECT generate_series(1, 600)')['more'])
        for sql in (
            '', 'nope', 'DELETE FROM store_product', "UPDATE store_product SET name = 'x'", 'SELECT 1; DELETE FROM store_productsize', 'SELECT 1; COMMIT',
            'WITH d AS (DELETE FROM store_productsize RETURNING 1) SELECT * FROM d', 'SELECT * FROM store_admin', "SELECT pg_read_file('/etc/passwd')",
            "SELECT nextval('django_migrations_id_seq')",
        ):
            run(sql, 400)
        self.assertEqual(self.stock(), 25)

    def test_returns(self):
        order = self.call('POST', '/orders', self.cart(), 201)
        token, url = self.sign_in(), f"/admin/orders/{order['orderNumber']}"
        ask = {'orderNumber': order['orderNumber'], 'email': 't@example.com', 'type': 'exchange', 'exchangeSize': 'L', 'reason': 'Size or fit issue'}
        self.call('POST', '/returns', ask, 400)
        for status in ('confirmed', 'shipped', 'delivered'):
            view = self.call('PATCH', url, {'status': status}, token=token)
        self.assertEqual((view['order']['payment']['status'], view['nextStatuses']), ('paid', []))
        self.call('PATCH', url, {'status': 'cancelled'}, 400, token)
        self.call('POST', '/returns', {**ask, 'email': 'other@example.com'}, 404)
        self.call('POST', '/returns', {**ask, 'exchangeSize': 'XXL'}, 400)
        self.call('POST', '/returns', ask, 201)
        self.call('POST', '/returns', ask, 409)
        found = self.call('GET', '/admin/returns', token=token)[0]
        self.assertEqual(self.call('PATCH', f"/admin/returns/{found['_id']}", {'status': 'completed'}, token=token)['status'], 'completed')
        Order.objects.update(delivered_at=now() - timedelta(days=8))
        self.call('POST', '/returns', ask, 400)

    def test_alerts_and_newsletter(self):
        ask = {'productId': str(self.tee.id), 'size': 'M', 'email': 'w@example.com'}
        self.call('POST', '/notify', ask, 409)
        ProductSize.objects.filter(product=self.tee, size='M').update(stock=0)
        self.call('POST', '/notify', ask)
        self.call('POST', '/notify', ask)
        self.call('POST', '/orders', self.cart(), 409)
        token = self.sign_in()
        rows = self.call('GET', '/admin/alerts', token=token)
        self.assertEqual((len(rows), rows[0]['product']['sizes'][2]['stock']), (1, 0))
        self.call('DELETE', f"/admin/alerts/{rows[0]['_id']}", token=token)
        for _ in range(2):
            self.call('POST', '/subscribe', {'email': 'w@example.com'})
        self.call('POST', '/subscribe', {'email': 'nope'}, 400)

    def test_product_admin(self):
        token = self.sign_in()
        new = {'name': 'Cap', 'slug': 'Cap ', 'category': 'Caps', 'price': '499', 'compareAtPrice': '', 'sizes': [{'size': 'One', 'stock': 3}]}
        cap = self.call('POST', '/admin/products', new, 201, token)
        self.assertEqual((cap['slug'], cap['price'], cap['stock'], 'compareAtPrice' in cap), ('cap', 499, 3, False))
        self.call('POST', '/admin/products', new, 409, token)
        for bad in ({'price': -1}, {'price': 9.5}, {'name': ' '}, {'sizes': [{'size': 'A'}, {'size': 'A'}]}, {'sizes': [{'size': 'A', 'stock': -1}]}, {'images': 'x'}):
            self.call('PUT', f"/admin/products/{cap['_id']}", bad, 400, token)
        saved = self.call('PUT', f"/admin/products/{cap['_id']}", {'sizes': [{'size': 'B', 'stock': 1}, {'size': 'One', 'stock': 2}], 'active': False}, token=token)
        self.assertEqual((saved['stock'], saved['sizes'][0]['size'], saved['name']), (3, 'B', 'Cap'))
        self.call('GET', '/products/cap', status=404)
        self.assertEqual([p['slug'] for p in self.call('GET', '/admin/products?status=low', token=token)], ['cap'])
        self.call('DELETE', f"/admin/products/{cap['_id']}", token=token)
        self.call('GET', '/admin/products/not-an-id', status=404, token=token)
        # What the edit form loads can be saved back unchanged.
        tee = self.call('GET', f'/admin/products/{self.tee.id}', token=token)
        again = self.call('PUT', f'/admin/products/{self.tee.id}', tee, token=token)
        self.assertEqual({**tee, 'updatedAt': 0}, {**again, 'updatedAt': 0})

    def test_upload(self):
        token = self.sign_in()
        with tempfile.TemporaryDirectory() as folder, override_settings(UPLOAD_DIR=Path(folder)):
            send = lambda content: self.client.post(
                '/api/admin/products/upload', {'images': SimpleUploadedFile('../x.png', content, 'image/png')}, headers={'Authorization': f'Bearer {token}'}
            )
            self.assertEqual(send(b'<script>').status_code, 400)
            path = send(b'\x89PNG\r\n\x1a\nrest').json()['paths'][0]
            shown = self.client.get(path)
            self.assertEqual((shown.status_code, shown['Content-Type']), (200, 'image/png'))
            self.assertTrue(b''.join(shown.streaming_content).startswith(b'\x89PNG'))  # reading to the end closes the file
        self.assertEqual(self.client.get('/images/..%2f..%2f.env').status_code, 404)
        self.assertEqual(self.client.get('/images/products/../../../.env').status_code, 404)

    def test_uploads_without_cloudinary(self):
        self.assertEqual(self.call('POST', '/admin/uploads/sign', token=self.sign_in()), {'enabled': False})

    def test_team(self):
        token = self.sign_in()
        self.call('GET', '/admin/admins', status=401)
        self.call('GET', '/admin/stats', status=401, token='bad')
        new = self.call('POST', '/admin/admins', {'name': 'B', 'email': 'b@test.local', 'password': 'another-pass'}, 201, token)
        self.call('POST', '/admin/admins', {'name': 'B', 'email': 'b@test.local', 'password': 'another-pass'}, 409, token)
        other = self.sign_in('b@test.local', 'another-pass')
        self.call('GET', '/admin/admins', status=403, token=other)
        self.call('POST', '/admin/auth/password', {'currentPassword': 'no', 'newPassword': 'new-pass-123'}, 400, other)
        self.call('POST', '/admin/auth/password', {'currentPassword': 'another-pass', 'newPassword': 'new-pass-123'}, token=other)
        self.call('PATCH', f"/admin/admins/{new['_id']}", {'active': False}, token=token)
        self.call('GET', '/admin/auth/me', status=401, token=other)
        mine = self.call('GET', '/admin/auth/me', token=token)['_id']
        self.call('PATCH', f'/admin/admins/{mine}', {'role': 'admin'}, 400, token)
        self.call('DELETE', f'/admin/admins/{mine}', status=400, token=token)
        self.call('DELETE', f"/admin/admins/{new['_id']}", token=token)

    def test_login_limit(self):
        for _ in range(10):
            self.call('POST', '/admin/auth/login', {'email': 'a@test.local', 'password': 'wrong'}, 401)
        self.call('POST', '/admin/auth/login', {'email': 'a@test.local', 'password': 'test-pass-123'}, 429)


@override_settings(**KEYS, **FAST)
class PaymentAndCourierTests(Helpers, TestCase):
    def prepaid(self):
        order = self.call('POST', '/orders', self.cart(paymentMethod='prepaid'), 201)
        return order, order['checkout']['orderId']

    def pay(self, razorpay_id, **change):
        self.services.payments[razorpay_id] = [{'id': 'pay_1', 'status': 'authorized', 'amount': 59900, 'currency': 'INR', **change}]

    def confirm(self, number, razorpay_id, status=200, signature=None):
        return self.call('POST', f'/orders/{number}/payment', {'paymentId': 'pay_1', 'signature': signature or sign('sec', f'{razorpay_id}|pay_1')}, status)

    def test_razorpay(self):
        order, rid = self.prepaid()
        number = order['orderNumber']
        self.assertEqual((order['status'], order['checkout']['amount']), ('payment_pending', 59900))
        self.confirm(number, rid, 400, 'bad')
        self.assertEqual(self.confirm(number, rid)['status'], 'payment_pending')
        self.pay(rid, amount=100)
        self.assertEqual(self.confirm(number, rid)['status'], 'payment_pending')
        self.pay(rid)
        event = json.dumps({'payload': {'payment': {'entity': {'order_id': rid}}}})
        self.call('POST', '/webhooks/payments', event, 400, **{'X-Razorpay-Signature': 'x'})
        for _ in range(2):
            self.call('POST', '/webhooks/payments', event, **{'X-Razorpay-Signature': sign('whs', event)})
        self.assertEqual(self.call('GET', f'/orders/{number}')['payment']['status'], 'paid')

        token, url = self.sign_in(), f'/admin/orders/{number}'
        self.call('PATCH', url, {'status': 'cancelled'}, token=token)
        self.services.refund_status = 400
        self.call('POST', f'{url}/refund', status=502, token=token)
        self.services.refund_status = 200
        self.assertEqual(self.call('POST', f'{url}/refund', token=token)['order']['payment']['status'], 'refunded')
        self.assertEqual(self.services.count('/refund'), 2)

    def test_unpaid_orders_are_released(self):
        order, rid = self.prepaid()
        Order.objects.update(created_at=now() - timedelta(minutes=31))
        self.assertEqual(self.stock(), 24)
        self.assertEqual(self.call('GET', f"/orders/{order['orderNumber']}")['status'], 'cancelled')
        self.assertEqual(self.stock(), 25)
        self.pay(rid)  # money arrives too late
        self.assertEqual(self.confirm(order['orderNumber'], rid)['payment']['status'], 'refund_due')

        order, rid = self.prepaid()
        Order.objects.filter(number=order['orderNumber']).update(created_at=now() - timedelta(minutes=31))
        with patch('orders.razorpay.payments', side_effect=ServiceError('down', refused=False)):
            self.assertEqual(cancel_if_unpaid(Order.objects.get(number=order['orderNumber'])).status, 'payment_pending')

    def test_razorpay_down_puts_stock_back(self):
        with patch('orders.razorpay.create_order', side_effect=ServiceError('Razorpay: x')):
            self.call('POST', '/orders', self.cart(paymentMethod='prepaid'), 502)
        self.assertEqual((self.stock(), Order.objects.count()), (25, 0))

    def test_courier(self):
        order = self.call('POST', '/orders', self.cart(), 201)
        token, url = self.sign_in(), f"/admin/orders/{order['orderNumber']}"
        parcel = self.call('GET', url, token=token)['courier']['parcel']
        self.services.wallet_empty = True
        self.assertIn('wallet', self.call('POST', f'{url}/ship', parcel, 502, token)['message'])
        self.services.wallet_empty = False
        booked = self.call('POST', f'{url}/ship', parcel, token=token)['order']
        self.assertEqual((booked['shipment']['awb'], booked['status']), ('AWB1', 'confirmed'))
        self.assertEqual(self.services.count('/orders/create/adhoc'), 1)
        sent = next(data for path, data in self.services.calls if path == '/orders/create/adhoc')
        self.assertEqual((sent['sub_total'], sent['payment_method'], sent['billing_phone']), (749, 'COD', 9876543210))
        self.assertTrue(self.call('POST', f'{url}/label', token=token)['url'])

        def update(status_id, key='ck', status=200):
            scans = [{'date': '2026-12-24 10:00:00', 'activity': 'Picked up', 'location': 'Indore'}, {'date': '2026-12-25 10:00:00', 'activity': 'Moving', 'location': 'Bhopal'}]
            self.call('POST', '/webhooks/courier', {'awb': 'AWB1', 'current_status': 'X', 'shipment_status_id': status_id, 'scans': scans}, status, **{'X-Api-Key': key})
            return self.call('GET', f"/orders/{order['orderNumber']}")

        self.assertEqual(update(18, 'wrong', 401)['status'], 'confirmed')
        moving = update(18)
        self.assertEqual((moving['status'], moving['shipment']['events'][0]['location']), ('shipped', 'Bhopal'))
        done = update(7)
        self.assertEqual((done['status'], done['payment']['status'], 'deliveredAt' in done), ('delivered', 'paid', True))

    def test_parcel_returned_to_us_is_restocked_once(self):
        self.call('POST', '/orders', self.cart(), 201)
        Order.objects.update(awb='AWB1', status='shipped')
        for _ in range(2):
            self.call('POST', '/webhooks/courier', {'awb': 'AWB1', 'shipment_status_id': '10'}, **{'X-Api-Key': 'ck'})
        self.assertEqual((Order.objects.get().status, self.stock()), ('returned', 25))

    def test_cloudinary(self):
        self.call('POST', '/admin/uploads/sign', status=401)
        fields = self.call('POST', '/admin/uploads/sign', token=self.sign_in())['fields']
        expected = f"allowed_formats=jpg,png,webp,mp4,mov,webm&folder=zoro-store&timestamp={fields['timestamp']}csec"
        self.assertEqual(fields['signature'], hashlib.sha1(expected.encode()).hexdigest())
        self.assertNotIn('csec', json.dumps(fields))

        sent = []

        def service(method, url, timeout, data, files):
            sent.append(url)
            return Response({'version': 7, 'public_id': data['public_id']})

        before = Product.objects.get(slug='perfect-fit-tee')
        with patch('core.services.requests.request', return_value=Response({'error': {'message': 'full'}}, 400)):
            with self.assertRaises(CommandError):
                call_command('move_media')
        self.assertEqual(Product.objects.get(slug='perfect-fit-tee').images, before.images)
        with patch('core.services.requests.request', service):
            call_command('move_media', stdout=StringIO())
            count = len(sent)
            call_command('move_media', stdout=StringIO())
        self.assertEqual(len(sent), count)  # nothing left to move
        tee = Product.objects.get(slug='perfect-fit-tee')
        self.assertTrue(all(i.startswith('https://res.cloudinary.com/shop/image/upload/f_auto') for i in tee.images), tee.images)
        self.assertTrue(all('/video/upload/' in v['src'] and v['src'].endswith('-mp4.mp4') and '/image/upload/' in v['poster'] for v in tee.videos))
        self.assertEqual((len(tee.images), len(tee.videos)), (len(before.images), len(before.videos)))

    def test_pincode(self):
        self.assertEqual(self.call('GET', '/shop/delivery/110001'), {'serviceable': True, 'days': 3, 'etd': ''})
        self.call('GET', '/shop/delivery/01', status=400)


@override_settings(**KEYS, **FAST)
class ConcurrencyTests(Helpers, TransactionTestCase):
    def together(self, n, work):
        results, barrier = [], threading.Barrier(n)

        def run():
            try:
                barrier.wait()
                results.append(work(Client()))
            finally:
                connection.close()

        threads = [threading.Thread(target=run) for _ in range(n)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        return results

    def order(self, client, **extra):
        return client.post('/api/orders', json.dumps(self.cart(**extra)), content_type='application/json').status_code

    def test_last_item_sells_once(self):
        ProductSize.objects.filter(product=self.tee, size='M').update(stock=1)
        self.assertEqual(sorted(self.together(6, self.order)), [201] + [409] * 5)
        self.assertEqual((self.stock(), Order.objects.count()), (0, 1))

    def test_double_submit_makes_one_order(self):
        codes = self.together(4, lambda c: self.order(c, checkoutKey='same'))
        self.assertTrue(set(codes) <= {200, 201}, codes)
        self.assertEqual((self.stock(), Order.objects.count()), (24, 1))

    def test_double_refund_and_double_booking(self):
        self.order(self.client)
        Order.objects.update(payment_status='refund_due', razorpay_payment_id='pay_1')
        token, url = self.sign_in(), f'/api/admin/orders/{Order.objects.get().number}'
        post = lambda c, path, data: c.post(url + path, json.dumps(data), content_type='application/json', headers={'Authorization': f'Bearer {token}'}).status_code
        self.assertEqual(sorted(self.together(3, lambda c: post(c, '/refund', {}))), [200, 400, 400])
        self.together(3, lambda c: post(c, '/ship', {'weight': 0.3, 'length': 30, 'breadth': 25, 'height': 3}))
        self.assertEqual((self.services.count('/refund'), self.services.count('/orders/create/adhoc')), (1, 1))
