# One container: MongoDB + API + storefront + admin panel. Data lives on the volume mounted at /data.
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY admin/package.json admin/
RUN npm ci
COPY frontend frontend
COPY admin admin
RUN npm run build -w frontend && ADMIN_BASE=/admin/ npm run build -w admin

FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY admin/package.json admin/
RUN npm ci --omit=dev -w backend

FROM mongo:8.0
ENV NODE_ENV=production PORT=8080 UPLOAD_DIR=/data/uploads MONGO_URI=mongodb://127.0.0.1:27017/zoro-store
WORKDIR /app
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=deps /app/node_modules node_modules
COPY backend backend
COPY --from=build /app/frontend/dist frontend/dist
COPY --from=build /app/admin/dist admin/dist
COPY deploy/start.sh /start.sh
RUN chmod +x /start.sh
EXPOSE 8080
ENTRYPOINT ["/start.sh"]
