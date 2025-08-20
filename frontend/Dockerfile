# Multi-stage Dockerfile for React Frontend
# Optimized for development with hot reload

# Base image with Node.js
FROM node:18-alpine AS base
LABEL maintainer="WhatsApp CRM Team"
LABEL description="WhatsApp-Bitrix24 Integration Frontend"

# Install system dependencies
RUN apk add --no-cache \
    dumb-init \
    curl \
    bash \
    git \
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

# Create necessary directories
RUN mkdir -p dist public/assets

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3001 || exit 1

# Start the development server with hot reload
CMD ["dumb-init", "npm", "run", "dev"]

# Build stage
FROM base AS build
ENV NODE_ENV=production

# Install all dependencies for building
RUN npm ci --include=dev

# Copy source code
COPY --chown=nodeuser:nodejs . .

# Build the application
RUN npm run build

# Production stage with Nginx
FROM nginx:alpine AS production
LABEL maintainer="WhatsApp CRM Team"
LABEL description="WhatsApp-Bitrix24 Integration Frontend (Production)"

# Install curl for health checks
RUN apk add --no-cache curl

# Copy built assets from build stage
COPY --from=build /app/dist /usr/share/nginx/html

# Copy nginx configuration
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Copy custom nginx configuration if it exists
COPY docker/nginx/ /etc/nginx/ 2>/dev/null || echo "No custom nginx config found"

# Create non-root user for nginx
RUN addgroup -g 101 -S nginx-users && \
    adduser -S nginx-user -u 101 -G nginx-users

# Set permissions
RUN chown -R nginx-user:nginx-users /usr/share/nginx/html && \
    chown -R nginx-user:nginx-users /var/cache/nginx && \
    chown -R nginx-user:nginx-users /var/log/nginx && \
    chown -R nginx-user:nginx-users /etc/nginx/conf.d && \
    touch /var/run/nginx.pid && \
    chown -R nginx-user:nginx-users /var/run/nginx.pid

# Switch to non-root user
USER nginx-user

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3001 || exit 1

# Start nginx
CMD ["nginx", "-g", "daemon off;"]

# Testing stage
FROM development AS test
ENV NODE_ENV=test

# Copy test files
COPY --chown=nodeuser:nodejs cypress/ ./cypress/
COPY --chown=nodeuser:nodejs cypress.config.js ./
COPY --chown=nodeuser:nodejs vitest.config.js ./

# Install Cypress dependencies
RUN apk add --no-cache \
    xvfb \
    gtk+3.0-dev \
    libgtk-3-dev \
    libnotify-dev \
    libgconf-2-4 \
    libnss3 \
    libxss1 \
    libasound2

# Run tests
CMD ["npm", "run", "test"]