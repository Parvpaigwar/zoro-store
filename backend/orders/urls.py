from django.urls import path

from . import admin_views as admin
from . import views

urlpatterns = [
    path('shop', views.ShopInfoView.as_view()),
    path('shop/delivery/<str:pincode>', views.DeliveryEstimateView.as_view()),
    path('orders', views.CreateOrderView.as_view()),
    path('orders/<str:number>', views.OrderDetailView.as_view()),
    path('orders/<str:number>/payment', views.ConfirmPaymentView.as_view()),
    path('returns', views.CreateReturnView.as_view()),
    path('webhooks/payments', views.PaymentWebhookView.as_view()),
    path('webhooks/courier', views.CourierWebhookView.as_view()),  # Shiprocket forbids "shiprocket", "sr" and "kr" in it
    path('admin/orders', admin.OrderListView.as_view()),
    path('admin/orders/<str:number>', admin.OrderDetailView.as_view()),
    path('admin/orders/<str:number>/paid', admin.MarkPaidView.as_view()),
    path('admin/orders/<str:number>/refund', admin.RefundView.as_view()),
    path('admin/orders/<str:number>/ship', admin.ShipView.as_view()),
    path('admin/orders/<str:number>/label', admin.LabelView.as_view()),
    path('admin/orders/<str:number>/track', admin.TrackView.as_view()),
    path('admin/returns', admin.ReturnListView.as_view()),
    path('admin/returns/<str:pk>', admin.ReturnDetailView.as_view()),
]
