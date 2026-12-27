"""The admin panel's home page figures and its Database page."""
from datetime import timedelta

from django.db.models import Count, Sum
from django.db.models.functions import Coalesce
from django.utils.timezone import now
from rest_framework.response import Response

from accounts.auth import AdminView, SuperAdminView
from catalog.products import products_with_total
from orders.common import order_json
from store.models import Order, Product

from . import database

LOW_STOCK = 5


def low_stock_json(product):
    return {
        '_id': str(product.id),
        'name': product.name,
        'slug': product.slug,
        'stock': product.total,
        'images': product.images,
    }


class StatsView(AdminView):
    """
    The figures on the admin home page.

    GET /api/admin/stats
    """

    def get(self, request):
        # Money and number of orders: ever, and in the last 30 days
        sold = Order.objects.exclude(status__in=['payment_pending', 'cancelled', 'returned'])
        last_month = sold.filter(created_at__gte=now() - timedelta(days=30))
        ever_total = sold.aggregate(revenue=Coalesce(Sum('total'), 0), orders=Count('id'))
        month_total = last_month.aggregate(revenue=Coalesce(Sum('total'), 0), orders=Count('id'))

        # Number of orders in each status, like {"placed": 4, "shipped": 2}
        by_status = Order.objects.order_by().values_list('status').annotate(Count('id'))

        low_stock = products_with_total().filter(total__lte=LOW_STOCK).order_by('total', 'name')[:5]
        recent_orders = Order.objects.prefetch_related('items')[:6]

        return Response({
            'revenue': ever_total['revenue'],
            'orders': ever_total['orders'],
            'revenue30d': month_total['revenue'],
            'orders30d': month_total['orders'],
            'products': Product.objects.count(),
            'byStatus': dict(by_status),
            'lowStock': [low_stock_json(product) for product in low_stock],
            'recent': [order_json(order) for order in recent_orders],
        })


# --- database page ----------------------------------------------------------------------------------------------


class SchemaView(SuperAdminView):
    """
    Every table, its columns and how the tables are linked.

    GET /api/admin/database
    """

    def get(self, request):
        return Response(database.get_schema())


class TableView(SuperAdminView):
    """
    The rows of one table.

    GET    /api/admin/database/tables/<table>?page=1&sort=name&dir=desc&column=stock&op=gt&value=5
    POST   /api/admin/database/tables/<table>   {"values": {"email": "asha@example.com"}}
    PATCH  /api/admin/database/tables/<table>   {"key": "<id>", "changes": {"name": "New name"}}
    DELETE /api/admin/database/tables/<table>   {"key": "<id>"}
    """

    def get(self, request, table):
        return Response(database.get_rows(table, request.GET))

    def post(self, request, table):
        result = database.insert_row(request.user, table, request.data.get('values'))
        return Response(result, status=201)

    def patch(self, request, table):
        key = request.data.get('key')
        changes = request.data.get('changes')
        return Response(database.update_row(request.user, table, key, changes))

    def delete(self, request, table):
        key = request.data.get('key')
        return Response(database.delete_row(request.user, table, key))


class QueryView(SuperAdminView):
    """
    Runs one SELECT query. It can't change anything.

    POST /api/admin/database/query

    Request: {"sql": "SELECT name, price FROM store_product"}
    """

    def post(self, request):
        return Response(database.run_query(request.data.get('sql')))
