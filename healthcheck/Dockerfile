# Health Check Service Dockerfile
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Install dependencies for health checks
RUN apk add --no-cache \
    curl \
    postgresql-client \
    redis \
    bash \
    jq

# Copy package files
COPY package*.json ./

# Install Node.js dependencies
RUN npm ci --only=production && npm cache clean --force

# Copy application files
COPY . .

# Create non-root user
RUN addgroup -g 1001 -S healthcheck && \
    adduser -S healthcheck -u 1001 -G healthcheck

# Set permissions
RUN chown -R healthcheck:healthcheck /app
USER healthcheck

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3001/health || exit 1

# Expose port
EXPOSE 3001

# Start the health check service
CMD ["node", "index.js"]