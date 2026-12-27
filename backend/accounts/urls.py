from django.urls import path

from . import views

urlpatterns = [
    path('admin/auth/login', views.LoginView.as_view()),
    path('admin/auth/me', views.MeView.as_view()),
    path('admin/auth/password', views.ChangePasswordView.as_view()),
    path('admin/admins', views.TeamView.as_view()),
    path('admin/admins/<str:pk>', views.TeamMemberView.as_view()),
]
