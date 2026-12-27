"""Each app lists its own addresses in its urls.py: the shop's first, then the admin panel's under admin/."""
from django.urls import include, path, re_path

from pages import views as pages

urlpatterns = [
    path('api/', include('catalog.urls')),  # products, collections, stock alerts
    path('api/', include('orders.urls')),  # checkout, payments, courier, returns
    path('api/', include('reviews.urls')),
    path('api/', include('accounts.urls')),  # admin sign-in and team
    path('api/', include('dashboard.urls')),  # admin figures and database
    path('api/health', pages.HealthView.as_view()),
    path('api/subscribe', pages.SubscribeView.as_view()),
    re_path(r'^api(?:/|$)', pages.ApiNotFoundView.as_view()),
    path('images/<path:name>', pages.ImageView.as_view()),
    re_path(r'^', pages.PageView.as_view()),
]
