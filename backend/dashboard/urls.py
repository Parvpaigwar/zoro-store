from django.urls import path

from . import views

urlpatterns = [
    path('admin/stats', views.StatsView.as_view()),
    path('admin/database', views.SchemaView.as_view()),
    path('admin/database/query', views.QueryView.as_view()),
    path('admin/database/tables/<str:table>', views.TableView.as_view()),
]
