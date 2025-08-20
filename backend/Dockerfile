# Multi-stage Dockerfile for Node.js Backend
# Optimized for development with layer caching

# Base image with Node.js
FROM node:18-alpine AS base
LABEL maintainer="WhatsApp CRM Team"
LABEL description="WhatsApp-Bitrix24 Integration Backend API"

# Install system dependencies
RUN apk add --no-cache \
    dumb-init \
    curl \
    bash \
    git \
    python3 \
    make \
    g++ \
    && rm -rf /var/cache/apk/*

# Create app directory and user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodeuser -u 1001
WORKDIR /app

# Copy package files for dependency installation
COPY package*.json ./
COPY yarn.lock* ./

# Set ownership
RUN chown -R nodeuser:nodejs /app
USER nodeuser

# Development stage
FROM base AS development
ENV NODE_ENV=development

# Install all dependencies (including devDependencies)
RUN npm ci --include=dev

# Copy source code
COPY --chown=nodeuser:nodejs . .

# Create uploads directory
RUN mkdir -p uploads logs temp

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/health || exit 1

# Start the development server with hot reload
CMD ["dumb-init", "npm", "run", "dev"]

# Production dependencies stage
FROM base AS deps-production
ENV NODE_ENV=production

# Install only production dependencies
RUN npm ci --omit=dev && npm cache clean --force

# Production build stage
FROM base AS build
ENV NODE_ENV=production

# Install all dependencies for building
RUN npm ci --include=dev

# Copy source code
COPY --chown=nodeuser:nodejs . .

# Build the application (if you have a build step)
RUN npm run build 2>/dev/null || echo "No build script found, skipping..."

# Production stage
FROM base AS production
ENV NODE_ENV=production

# Copy production dependencies
COPY --from=deps-production --chown=nodeuser:nodejs /app/node_modules ./node_modules

# Copy built application
COPY --from=build --chown=nodeuser:nodejs /app/dist ./dist 2>/dev/null || echo "No dist directory found"
COPY --from=build --chown=nodeuser:nodejs /app/src ./src
COPY --from=build --chown=nodeuser:nodejs /app/package*.json ./

# Create necessary directories
RUN mkdir -p uploads logs temp

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/health || exit 1

# Start the production server
CMD ["dumb-init", "npm", "start"]

# Testing stage
FROM development AS test
ENV NODE_ENV=test

# Copy test files
COPY --chown=nodeuser:nodejs tests/ ./tests/
COPY --chown=nodeuser:nodejs jest.config.js ./
COPY --chown=nodeuser:nodejs .eslintrc.js ./

# Run tests
CMD ["npm", "test"]