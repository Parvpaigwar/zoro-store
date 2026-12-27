"""Small functions every app uses: cleaning what the browser sends, dates and page counts."""
import re
import uuid
from datetime import timezone

EMAIL = re.compile(r'[^\s@]+@[^\s@]+\.[^\s@]{2,}')


def as_dict(value):
    if isinstance(value, dict):
        return value
    return {}


def clean_text(value, limit=200):
    """The text without spaces around it. '' when it is not text, or longer than limit."""
    if not isinstance(value, str):
        return ''
    value = value.strip()
    if len(value) > limit:
        return ''
    return value


def clean_email(value):
    """The email in small letters. '' when it is not valid."""
    email = clean_text(value, 254).lower()
    if EMAIL.fullmatch(email):
        return email
    return ''


def clean_uuid(value):
    """None when it is not a valid id."""
    try:
        return uuid.UUID(value)
    except (TypeError, ValueError, AttributeError):
        return None


def clean_page(value):
    """A page number from 1 to 10000."""
    digits = re.match(r'\d{1,6}', value or '')
    if not digits:
        return 1
    page = int(digits[0])
    return min(10000, max(1, page))


def count_pages(total, page_size):
    full_pages, left_over = divmod(total, page_size)
    if left_over:
        full_pages += 1
    return max(1, full_pages)


def format_date(value):
    """2026-12-27T08:30:00.000Z"""
    if not value:
        return value
    utc = value.astimezone(timezone.utc)
    return utc.isoformat(timespec='milliseconds').replace('+00:00', 'Z')
