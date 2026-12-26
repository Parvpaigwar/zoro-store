"""Small JSON API layer: errors, request bodies, routing by method and rate limits."""
import json
import logging
import re
import threading
import time

from django.conf import settings
from django.core.exceptions import RequestDataTooBig, SuspiciousOperation
from django.http import HttpResponse, JsonResponse

log = logging.getLogger('store')
EMAIL = re.compile(r'[^\s@]+@[^\s@]+\.[^\s@]{2,}')


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def reply(data, status=200):
    return JsonResponse(data, status=status, safe=False, json_dumps_params={'ensure_ascii': False})


class ErrorMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # PostgreSQL text can't hold NUL characters.
        if '\0' in request.path or any('\0' in v for values in request.GET.lists() for v in values[1]):
            return reply({'message': 'Invalid request'}, 400)
        return self.get_response(request)

    def process_exception(self, _request, err):
        if isinstance(err, ApiError):
            return reply({'message': err.message}, err.status)
        if isinstance(err, RequestDataTooBig):
            return reply({'message': 'Invalid request'}, 413)
        if isinstance(err, SuspiciousOperation):
            return reply({'message': 'Invalid request'}, 400)
        log.exception('Unhandled error')
        return reply({'message': 'Something went wrong'}, 500)


def routes(**handlers):
    """One view per URL. Handlers return data, or (status, data)."""

    def view(request, **params):
        handler = handlers.get('GET' if request.method == 'HEAD' else request.method)
        if not handler:
            raise ApiError(404, 'Not found')
        result = handler(request, **params)
        if isinstance(result, HttpResponse):
            return result
        status, data = result if isinstance(result, tuple) else (200, result)
        return reply(data, status)

    return view


def body(request):
    """The JSON object sent with the request ({} when it is missing or not an object)."""
    if not request.body:
        return {}
    try:
        data = json.loads(request.body, parse_constant=lambda _: None)
        plain = json.dumps(data, ensure_ascii=False)
        plain.encode()  # refuses broken unicode
    except (ValueError, RecursionError):
        raise ApiError(400, 'Invalid request') from None
    if '\\u0000' in plain:
        raise ApiError(400, 'Invalid request')
    return data if isinstance(data, dict) else {}


def text(value, limit=200):
    """Trimmed string, or '' when the value isn't a string or is longer than limit."""
    if not isinstance(value, str):
        return ''
    value = value.strip()
    return value if len(value) <= limit else ''


def email_address(value):
    email = text(value, 254).lower()
    return email if EMAIL.fullmatch(email) else ''


def page_number(value):
    digits = re.match(r'\d{1,6}', value or '')
    return min(10000, max(1, int(digits[0]))) if digits else 1


class RateLimit:
    """Counts requests per visitor in memory, which is enough for one server process."""

    def __init__(self, limit=20, minutes=15, message='Too many requests. Please try again in a few minutes.'):
        self.limit, self.seconds, self.message = limit, minutes * 60, message
        self.hits, self.lock = {}, threading.Lock()

    def check(self, request):
        ip, now = request.META.get(settings.CLIENT_IP_HEADER, ''), time.monotonic()
        with self.lock:
            if len(self.hits) > 10000:
                self.hits = {k: v for k, v in self.hits.items() if v[1] > now}
            count, resets = self.hits.get(ip, (0, 0))
            if resets <= now:
                count, resets = 0, now + self.seconds
            self.hits[ip] = (count + 1, resets)
        if count >= self.limit:
            raise ApiError(429, self.message)
