from django.urls import path

from . import admin_views as admin
from . import views

urlpatterns = [
    path('products/<str:slug>/reviews', views.ProductReviewsView.as_view()),
    path('admin/reviews', admin.ReviewListView.as_view()),
    path('admin/reviews/import', admin.ImportReviewsView.as_view()),
    path('admin/reviews/<str:pk>', admin.ReviewDetailView.as_view()),
]
