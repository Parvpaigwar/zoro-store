from django.urls import path, re_path

from store import admin_views as a
from store import views as v
from store.http import routes

urlpatterns = [
    path('api/health', routes(GET=lambda _r: {'ok': True})),
    path('api/products', routes(GET=v.products)),
    path('api/products/categories', routes(GET=v.categories)),
    path('api/products/<str:slug>', routes(GET=v.product)),
    path('api/products/<str:slug>/reviews', routes(GET=v.reviews, POST=v.create_review)),
    path('api/collections/<str:handle>', routes(GET=v.collection)),
    path('api/shop', routes(GET=v.shop)),
    path('api/shop/delivery/<str:pincode>', routes(GET=v.delivery)),
    path('api/orders', routes(POST=v.create_order)),
    path('api/orders/<str:number>', routes(GET=v.order)),
    path('api/orders/<str:number>/payment', routes(POST=v.confirm_payment)),
    path('api/notify', routes(POST=v.notify)),
    path('api/returns', routes(POST=v.create_return)),
    path('api/subscribe', routes(POST=v.subscribe)),
    path('api/webhooks/payments', routes(POST=v.payment_webhook)),
    path('api/webhooks/courier', routes(POST=v.courier_webhook)),  # Shiprocket forbids "shiprocket", "sr" and "kr" in it
    path('api/admin/auth/login', routes(POST=a.login)),
    path('api/admin/auth/me', routes(GET=a.me)),
    path('api/admin/auth/password', routes(POST=a.change_password)),
    path('api/admin/stats', routes(GET=a.stats)),
    path('api/admin/products', routes(GET=a.products, POST=a.create_product)),
    path('api/admin/products/upload', routes(POST=a.upload)),
    path('api/admin/products/<str:pk>', routes(GET=a.product, PUT=a.update_product, DELETE=a.delete_product)),
    path('api/admin/orders', routes(GET=a.orders)),
    path('api/admin/orders/<str:number>', routes(GET=a.order, PATCH=a.move_order)),
    path('api/admin/orders/<str:number>/ship', routes(POST=a.ship_order)),
    path('api/admin/orders/<str:number>/paid', routes(POST=a.mark_order_paid)),
    path('api/admin/orders/<str:number>/label', routes(POST=a.order_label)),
    path('api/admin/orders/<str:number>/track', routes(POST=a.track_order)),
    path('api/admin/orders/<str:number>/refund', routes(POST=a.refund_order)),
    path('api/admin/reviews', routes(GET=a.reviews)),
    path('api/admin/reviews/<str:pk>', routes(PATCH=a.move_review, DELETE=a.delete_review)),
    path('api/admin/returns', routes(GET=a.returns)),
    path('api/admin/returns/<str:pk>', routes(PATCH=a.move_return)),
    path('api/admin/alerts', routes(GET=a.alerts)),
    path('api/admin/alerts/<str:pk>', routes(DELETE=a.delete_alert)),
    path('api/admin/admins', routes(GET=a.admins, POST=a.create_admin)),
    path('api/admin/admins/<str:pk>', routes(PATCH=a.update_admin, DELETE=a.delete_admin)),
    re_path(r'^api(?:/|$)', v.api_not_found),
    path('images/<path:name>', v.image),
    re_path(r'^', v.page),
]
