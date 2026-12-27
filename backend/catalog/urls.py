from django.urls import path

from . import admin_views as admin
from . import views

urlpatterns = [
    path('products', views.ProductListView.as_view()),
    path('products/categories', views.CategoryListView.as_view()),
    path('products/<str:slug>', views.ProductDetailView.as_view()),
    path('collections/<str:handle>', views.CollectionDetailView.as_view()),
    path('notify', views.NotifyMeView.as_view()),
    path('admin/products', admin.ProductListView.as_view()),
    path('admin/products/upload', admin.UploadImagesView.as_view()),
    path('admin/products/<str:pk>', admin.ProductDetailView.as_view()),
    path('admin/uploads/sign', admin.SignUploadView.as_view()),
    path('admin/alerts', admin.AlertListView.as_view()),
    path('admin/alerts/<str:pk>', admin.AlertDetailView.as_view()),
]
