"""Stops one visitor from sending too many requests."""
import threading
import time

from django.conf import settings

from .errors import ApiError


class RateLimit:
    """Allows each visitor a number of requests per period. Kept in memory, which is enough for one server process."""

    def __init__(self, limit=20, minutes=15, message='Too many requests. Please try again in a few minutes.'):
        self.limit = limit
        self.seconds = minutes * 60
        self.message = message
        self.visitors = {}  # ip -> (number of requests, when the count starts again)
        self.lock = threading.Lock()

    def check(self, request):
        ip = request.META.get(settings.CLIENT_IP_HEADER, '')
        current_time = time.monotonic()
        with self.lock:
            self.forget_old_visitors(current_time)
            count, resets_at = self.visitors.get(ip, (0, 0))
            if resets_at <= current_time:
                count = 0
                resets_at = current_time + self.seconds
            count += 1
            self.visitors[ip] = (count, resets_at)
        if count > self.limit:
            raise ApiError(429, self.message)

    def forget_old_visitors(self, current_time):
        if len(self.visitors) <= 10000:
            return
        self.visitors = {ip: entry for ip, entry in self.visitors.items() if entry[1] > current_time}
