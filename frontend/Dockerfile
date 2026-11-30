# syntax=docker/dockerfile:1

FROM node:22-alpine AS build

WORKDIR /app

# Install dependencies first (better layer cache), then build the app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# nginx running as a non-root user, listening on 8080
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
