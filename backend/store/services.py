"""Shared HTTP helper for Razorpay and Shiprocket."""
import requests


class ServiceError(Exception):
    """refused is True when the service clearly said no, False when we can't know what happened."""

    def __init__(self, message, refused=True):
        super().__init__(message)
        self.refused = refused


def send(service, method, url, timeout, **options):
    try:
        response = requests.request(method, url, timeout=timeout, **options)
    except requests.RequestException as err:
        raise ServiceError(f'{service} could not be reached. Try again in a minute', refused=False) from err
    try:
        data = response.json()
    except ValueError:
        data = {}
    if response.status_code >= 500:
        raise ServiceError(f'{service}: error {response.status_code}', refused=False)
    return response, data if isinstance(data, dict) else {}
