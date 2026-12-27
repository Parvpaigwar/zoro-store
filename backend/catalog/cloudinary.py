"""Photos and videos on Cloudinary. Without its keys, uploads stay on this server's own disk."""
import hashlib
import time

from django.conf import settings

from core.helpers import as_dict
from core.services import ServiceError, send

FOLDER = 'zoro-store'  # keeps this shop's files apart when the account has other projects
VIDEO_ENDINGS = ('.mp4', '.mov', '.webm')


def enabled():
    return bool(settings.CLOUDINARY_CLOUD_NAME and settings.CLOUDINARY_API_KEY and settings.CLOUDINARY_API_SECRET)


def signed_fields(**extra):
    """Upload fields with a signature. The secret itself never leaves the server."""
    fields = {'allowed_formats': 'jpg,png,webp,mp4,mov,webm', 'timestamp': str(int(time.time()))}
    fields.update(extra)

    # Cloudinary's rule: join the fields in alphabetical order, add the secret, then SHA-1
    joined = '&'.join(f'{name}={fields[name]}' for name in sorted(fields))
    message = joined + settings.CLOUDINARY_API_SECRET
    signature = hashlib.sha1(message.encode()).hexdigest()

    fields['api_key'] = settings.CLOUDINARY_API_KEY
    fields['signature'] = signature
    return fields


def upload(path, public_id):
    """Uploads a file from disk and returns its links."""
    kind = 'video' if path.suffix in VIDEO_ENDINGS else 'image'
    url = f'https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/{kind}/upload'
    fields = signed_fields(public_id=f'{FOLDER}/{public_id}', overwrite='true')
    with path.open('rb') as file:
        response, data = send('Cloudinary', 'POST', url, 120, data=fields, files={'file': file})
    if not response.ok:
        reason = as_dict(data.get('error')).get('message') or response.status_code
        raise ServiceError(f'Cloudinary: {reason}')
    return make_links(kind, data['version'], data['public_id'])


def make_links(kind, version, public_id):
    """Links that let Cloudinary send each visitor a small file in a format their browser supports."""
    base = f'https://res.cloudinary.com/{settings.CLOUDINARY_CLOUD_NAME}/{kind}/upload'
    name = f'v{version}/{public_id}'
    if kind == 'image':
        return {'src': f'{base}/f_auto,q_auto,c_limit,w_1600/{name}'}
    return {
        'src': f'{base}/q_auto,c_limit,w_720/{name}.mp4',
        'poster': f'{base}/so_0,f_auto,q_auto,c_limit,w_720/{name}.jpg',
    }
