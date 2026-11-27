# ==============================================================================
# CivicFlow Backend Multi-Stage Production Dockerfile
# Portable container build - runs on Render, Fly.io, Railway, AWS ECS, or Kubernetes.
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build & Compile TypeScript
# ------------------------------------------------------------------------------
FROM node:22-alpine AS builder

WORKDIR /app

# Install openssl for Prisma engines on Alpine Linux
RUN apk add --no-cache openssl

# Install build dependencies
COPY package.json package-lock.json ./
COPY prisma ./prisma/

RUN npm ci

# Copy source code and build config
COPY tsconfig.json ./
COPY src ./src/

# Generate Prisma Client and compile TypeScript
RUN npx prisma generate
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Minimal Production Runtime
# ------------------------------------------------------------------------------
FROM node:22-alpine AS runner

WORKDIR /app

# Install runtime openssl for Prisma query engine
RUN apk add --no-cache openssl

ENV NODE_ENV=production
ENV PORT=4000

# Install production dependencies only
COPY package.json package-lock.json ./
COPY prisma ./prisma/

RUN npm ci --omit=dev && npm cache clean --force

# Copy compiled JavaScript output and generated Prisma client from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
# Prisma CLI + migration engine, so the container can apply migrations on start
# (Render's free plan has no pre-deploy command, and Docker builds cannot see the database URL).
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma/engines ./node_modules/@prisma/engines

# Create non-root user and set permissions for security
USER node

# Expose service port (Render and standard cloud hosts bind to process.env.PORT)
EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:${PORT:-4000}/health || exit 1

# Apply pending migrations, then start. If migrating fails the container exits and Render keeps the previous version live.
# shortcut: runs on every start (free-tier cold starts add a few seconds), move to a pre-deploy command on a paid plan.
# A database with tables but no Prisma migration history must be baselined first (`prisma migrate resolve --applied ...`);
# production and local dev already have full history.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && exec node dist/server.js"]
