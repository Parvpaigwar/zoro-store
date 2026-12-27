"""Calls other companies' APIs: Razorpay, Shiprocket and Cloudinary."""
import requests

from .helpers import as_dict


class ServiceError(Exception):
    """refused is True when the service clearly said no, False when we can't know what happened."""

    def __init__(self, message, refused=True):
        super().__init__(message)
        self.refused = refused


def send(service, method, url, timeout, **options):
    """Returns (response, the JSON in it)."""
    try:
        response = requests.request(method, url, timeout=timeout, **options)
    except requests.RequestException as error:
        raise ServiceError(f'{service} could not be reached. Try again in a minute', refused=False) from error

    if response.status_code >= 500:
        raise ServiceError(f'{service}: error {response.status_code}', refused=False)

    try:
        data = response.json()
    except ValueError:
        data = {}
    return response, as_dict(data)
