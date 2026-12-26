# One container: PostgreSQL + Django API + storefront + admin panel. Data lives on the volume mounted at /data.
FROM node:20-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY admin/package.json admin/
RUN npm ci
COPY frontend frontend
COPY admin admin
RUN npm run build -w frontend && ADMIN_BASE=/admin/ npm run build -w admin

FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-15 && rm -rf /var/lib/apt/lists/* /var/lib/postgresql/15/main \
    && useradd --system --home-dir /app zoro
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PRODUCTION=1 PORT=8080 UPLOAD_DIR=/data/uploads
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend .
COPY --from=web /app/frontend/dist /app/frontend/dist
COPY --from=web /app/admin/dist /app/admin/dist
RUN python -m whitenoise.compress -q /app/frontend/dist && python -m whitenoise.compress -q /app/admin/dist
COPY --chmod=755 deploy/start.sh /start.sh
EXPOSE 8080
ENTRYPOINT ["/start.sh"]
