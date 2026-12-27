"""Reads the JSON a request carries, for request.data."""
import json

from rest_framework.parsers import JSONParser

from .errors import ApiError
from .helpers import as_dict


class SafeJSONParser(JSONParser):
    """Always gives a dictionary, and refuses text PostgreSQL can't store."""

    media_type = '*/*'  # also when the caller forgot the Content-Type header

    def parse(self, stream, media_type=None, parser_context=None):
        body = parser_context['request'].body  # this way Django's size limit applies
        try:
            data = json.loads(body, parse_constant=lambda _: None)
            plain = json.dumps(data, ensure_ascii=False)
            plain.encode()  # refuses broken unicode
        except (ValueError, RecursionError):
            raise ApiError(400, 'Invalid request') from None
        if '\\u0000' in plain:
            raise ApiError(400, 'Invalid request')
        return as_dict(data)
