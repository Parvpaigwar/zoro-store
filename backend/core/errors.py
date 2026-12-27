"""How errors reach the browser: always as {"message": "..."}."""
import logging

from django.core.exceptions import RequestDataTooBig, SuspiciousOperation
from django.http import JsonResponse
from rest_framework.exceptions import APIException, MethodNotAllowed
from rest_framework.response import Response

log = logging.getLogger('store')


class ApiError(Exception):
    """Raise this anywhere to send an error message to the browser: raise ApiError(404, 'Order not found')"""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def exception_handler(error, context):
    """Django REST Framework calls this when an API view raises an error."""
    if isinstance(error, ApiError):
        return Response({'message': error.message}, status=error.status)
    if isinstance(error, MethodNotAllowed):
        return Response({'message': 'Not found'}, status=404)
    if isinstance(error, APIException):
        return Response({'message': 'Invalid request'}, status=error.status_code)
    return None  # anything else goes to ErrorMiddleware


def error_response(message, status):
    return JsonResponse({'message': message}, status=status)


def has_null_character(request):
    """PostgreSQL text can't hold NUL characters."""
    if '\0' in request.path:
        return True
    for _name, values in request.GET.lists():
        for value in values:
            if '\0' in value:
                return True
    return False


class ErrorMiddleware:
    """Catches the errors that no API view handled."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if has_null_character(request):
            return error_response('Invalid request', 400)
        return self.get_response(request)

    def process_exception(self, _request, error):
        if isinstance(error, ApiError):
            return error_response(error.message, error.status)
        if isinstance(error, RequestDataTooBig):
            return error_response('Invalid request', 413)
        if isinstance(error, SuspiciousOperation):
            return error_response('Invalid request', 400)
        log.exception('Unhandled error')
        return error_response('Something went wrong', 500)
