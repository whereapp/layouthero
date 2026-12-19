# LayoutHero — optional self-host Docker image (AGPL-3.0-only)
# This image is optional. LayoutHero works fully offline/local-first without it.
#
# Build:
#   docker build -t layouthero/web -f docker/Dockerfile .
# Run:
#   docker run -p 8080:80 layouthero/web
# Or with compose:
#   docker compose -f docker/docker-compose.yml up

# --- Stage 1: build the web app ---
FROM node:22-alpine AS builder
WORKDIR /app
ENV PNPM_HOME=/root/.local/share/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate

# Install workspace dependencies (frozen lockfile for reproducibility)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Copy sources
COPY apps/web ./apps/web
COPY packages ./packages

# Install workspace dependencies: the install above only sees the root
# manifest, so workspace node_modules (tsc, vite, ...) are linked here.
RUN pnpm install --frozen-lockfile

# Build web app
WORKDIR /app/apps/web
RUN pnpm run build

# --- Stage 2: serve with nginx ---
FROM nginx:1.27-alpine
WORKDIR /usr/share/nginx/html

# Remove default nginx static content
RUN rm -rf /usr/share/nginx/html/*

# Copy built web app from builder
COPY --from=builder /app/apps/web/dist ./

# nginx config
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Healthcheck endpoint
# 127.0.0.1 (not localhost): busybox wget resolves localhost to ::1 first,
# and nginx listens on IPv4 only.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/healthz || exit 1

EXPOSE 80

# Create healthz file
RUN echo "ok" > /usr/share/nginx/html/healthz

CMD ["nginx", "-g", "daemon off;"]
