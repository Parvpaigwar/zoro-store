"""Photos and videos on Cloudinary. Without its keys, uploads stay on this server's own disk."""
import hashlib
import time

from django.conf import settings

from .services import ServiceError, send

FOLDER = 'zoro-store'  # keeps this shop's files apart when the account has other projects


def enabled():
    return bool(settings.CLOUDINARY_CLOUD_NAME and settings.CLOUDINARY_API_KEY and settings.CLOUDINARY_API_SECRET)


def signed(**params):
    """Upload fields with a signature. The secret itself never leaves the server."""
    params = {'allowed_formats': 'jpg,png,webp,mp4,mov,webm', 'timestamp': str(int(time.time())), **params}
    joined = '&'.join(f'{k}={params[k]}' for k in sorted(params))
    signature = hashlib.sha1((joined + settings.CLOUDINARY_API_SECRET).encode()).hexdigest()
    return {**params, 'api_key': settings.CLOUDINARY_API_KEY, 'signature': signature}


def upload(path, public_id):
    """Uploads a file from disk and returns its links."""
    kind = 'video' if path.suffix in ('.mp4', '.mov', '.webm') else 'image'
    with path.open('rb') as f:
        response, data = send(
            'Cloudinary', 'POST', f'https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/{kind}/upload', 120,
            data=signed(public_id=f'{FOLDER}/{public_id}', overwrite='true'), files={'file': f},
        )
    if not response.ok:
        raise ServiceError(f"Cloudinary: {(data.get('error') or {}).get('message') or response.status_code}")
    return links(kind, data['version'], data['public_id'])


def links(kind, version, public_id):
    """Links that let Cloudinary send each visitor a small file in a format their browser supports."""
    base, name = f'https://res.cloudinary.com/{settings.CLOUDINARY_CLOUD_NAME}/{kind}/upload', f'v{version}/{public_id}'
    if kind == 'image':
        return {'src': f'{base}/f_auto,q_auto,c_limit,w_1600/{name}'}
    return {'src': f'{base}/q_auto,c_limit,w_720/{name}.mp4', 'poster': f'{base}/so_0,f_auto,q_auto,c_limit,w_720/{name}.jpg'}
