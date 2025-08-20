#!/bin/bash

# SSL Certificate Setup Script for WhatsApp-Bitrix24 Integration
# This script sets up Let's Encrypt SSL certificates for production

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
DOMAIN_NAME=${DOMAIN_NAME:-"your-domain.com"}
SSL_EMAIL=${SSL_EMAIL:-"admin@your-domain.com"}
NGINX_CONF_DIR="./nginx"
CERTBOT_DIR="./certbot"

echo -e "${GREEN}🔐 SSL Certificate Setup for WhatsApp CRM${NC}"
echo "================================================"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if domain name is set
if [ "$DOMAIN_NAME" = "your-domain.com" ]; then
    print_error "Please set DOMAIN_NAME environment variable or update the script"
    exit 1
fi

# Check if email is set
if [ "$SSL_EMAIL" = "admin@your-domain.com" ]; then
    print_error "Please set SSL_EMAIL environment variable or update the script"
    exit 1
fi

# Create necessary directories
print_status "Creating SSL directories..."
mkdir -p "$CERTBOT_DIR/conf"
mkdir -p "$CERTBOT_DIR/www"
mkdir -p "$CERTBOT_DIR/logs"
mkdir -p "$NGINX_CONF_DIR/ssl"

# Generate Diffie-Hellman parameters if they don't exist
if [ ! -f "$NGINX_CONF_DIR/ssl/dhparam.pem" ]; then
    print_status "Generating Diffie-Hellman parameters (this may take a while)..."
    openssl dhparam -out "$NGINX_CONF_DIR/ssl/dhparam.pem" 2048
    print_status "Diffie-Hellman parameters generated"
else
    print_status "Diffie-Hellman parameters already exist"
fi

# Create initial nginx configuration for certificate challenge
print_status "Creating initial nginx configuration..."
cat > "$NGINX_CONF_DIR/nginx.initial.conf" << EOF
events {
    worker_connections 1024;
}

http {
    server {
        listen 80;
        server_name $DOMAIN_NAME www.$DOMAIN_NAME api.$DOMAIN_NAME evolution.$DOMAIN_NAME;
        
        location /.well-known/acme-challenge/ {
            root /var/www/certbot;
        }
        
        location / {
            return 301 https://\$server_name\$request_uri;
        }
    }
}
EOF

# Function to check if certificate exists
check_certificate() {
    local domain=$1
    if [ -f "$CERTBOT_DIR/conf/live/$domain/fullchain.pem" ]; then
        return 0
    else
        return 1
    fi
}

# Function to get certificate
get_certificate() {
    local domain=$1
    local email=$2
    
    print_status "Obtaining SSL certificate for $domain..."
    
    # Use docker to run certbot
    docker run --rm \
        -v "$PWD/$CERTBOT_DIR/conf:/etc/letsencrypt" \
        -v "$PWD/$CERTBOT_DIR/www:/var/www/certbot" \
        -v "$PWD/$CERTBOT_DIR/logs:/var/log/letsencrypt" \
        certbot/certbot:v2.7.4 \
        certonly \
        --webroot \
        --webroot-path=/var/www/certbot \
        --email "$email" \
        --agree-tos \
        --no-eff-email \
        --force-renewal \
        -d "$domain" \
        -d "www.$domain" \
        -d "api.$domain" \
        -d "evolution.$domain"
}

# Function to renew certificate
renew_certificate() {
    print_status "Renewing SSL certificates..."
    
    docker run --rm \
        -v "$PWD/$CERTBOT_DIR/conf:/etc/letsencrypt" \
        -v "$PWD/$CERTBOT_DIR/www:/var/www/certbot" \
        -v "$PWD/$CERTBOT_DIR/logs:/var/log/letsencrypt" \
        certbot/certbot:v2.7.4 \
        renew \
        --webroot \
        --webroot-path=/var/www/certbot
}

# Function to test certificate renewal
test_renewal() {
    print_status "Testing certificate renewal..."
    
    docker run --rm \
        -v "$PWD/$CERTBOT_DIR/conf:/etc/letsencrypt" \
        -v "$PWD/$CERTBOT_DIR/www:/var/www/certbot" \
        -v "$PWD/$CERTBOT_DIR/logs:/var/log/letsencrypt" \
        certbot/certbot:v2.7.4 \
        renew \
        --dry-run \
        --webroot \
        --webroot-path=/var/www/certbot
}

# Main SSL setup process
print_status "Starting SSL certificate setup process..."

# Check if we're in renewal mode
if [ "$1" = "renew" ]; then
    renew_certificate
    print_status "Certificate renewal completed"
    exit 0
fi

# Check if we're in test mode
if [ "$1" = "test" ]; then
    test_renewal
    print_status "Certificate renewal test completed"
    exit 0
fi

# Start with basic nginx to handle ACME challenge
print_status "Starting nginx with basic configuration for ACME challenge..."

# Create a temporary docker-compose for initial setup
cat > docker-compose.ssl-setup.yml << EOF
version: '3.8'
services:
  nginx-ssl-setup:
    image: nginx:1.25-alpine
    container_name: nginx-ssl-setup
    ports:
      - "80:80"
    volumes:
      - ./nginx/nginx.initial.conf:/etc/nginx/nginx.conf:ro
      - ./certbot/www:/var/www/certbot:ro
    networks:
      - ssl-setup

networks:
  ssl-setup:
    driver: bridge
EOF

# Start nginx for ACME challenge
docker-compose -f docker-compose.ssl-setup.yml up -d

# Wait for nginx to be ready
sleep 5

# Get SSL certificate
get_certificate "$DOMAIN_NAME" "$SSL_EMAIL"

# Stop the temporary nginx
docker-compose -f docker-compose.ssl-setup.yml down

# Clean up temporary file
rm docker-compose.ssl-setup.yml

# Verify certificate was created
if check_certificate "$DOMAIN_NAME"; then
    print_status "SSL certificate successfully obtained for $DOMAIN_NAME"
else
    print_error "Failed to obtain SSL certificate"
    exit 1
fi

# Create SSL renewal script
print_status "Creating SSL renewal script..."
cat > scripts/ssl-renew.sh << 'EOF'
#!/bin/bash
# SSL Certificate Renewal Script

# Set script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

# Source environment variables
if [ -f .env.production ]; then
    source .env.production
fi

# Renew certificates
docker run --rm \
    -v "$PWD/certbot/conf:/etc/letsencrypt" \
    -v "$PWD/certbot/www:/var/www/certbot" \
    -v "$PWD/certbot/logs:/var/log/letsencrypt" \
    certbot/certbot:v2.7.4 \
    renew \
    --webroot \
    --webroot-path=/var/www/certbot

# Reload nginx if renewal was successful
if [ $? -eq 0 ]; then
    echo "Certificate renewed successfully. Reloading nginx..."
    docker exec whatsapp-nginx nginx -s reload
    
    # Send notification (optional)
    if [ -n "$SLACK_WEBHOOK_URL" ]; then
        curl -X POST -H 'Content-type: application/json' \
            --data '{"text":"✅ SSL certificates renewed successfully for WhatsApp CRM"}' \
            "$SLACK_WEBHOOK_URL"
    fi
else
    echo "Certificate renewal failed!"
    
    # Send alert (optional)
    if [ -n "$SLACK_WEBHOOK_URL" ]; then
        curl -X POST -H 'Content-type: application/json' \
            --data '{"text":"❌ SSL certificate renewal failed for WhatsApp CRM"}' \
            "$SLACK_WEBHOOK_URL"
    fi
    
    exit 1
fi
EOF

chmod +x scripts/ssl-renew.sh

# Create cron job for automatic renewal
print_status "Setting up automatic certificate renewal..."
cat > scripts/ssl-cron.sh << 'EOF'
#!/bin/bash
# Add SSL renewal to crontab
# Run twice daily at 12:00 and 24:00

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Add cron job if it doesn't exist
(crontab -l 2>/dev/null; echo "0 12,0 * * * $SCRIPT_DIR/ssl-renew.sh >> /var/log/ssl-renewal.log 2>&1") | crontab -

echo "SSL renewal cron job added"
EOF

chmod +x scripts/ssl-cron.sh

# Update nginx configuration with SSL
print_status "Updating nginx configuration with SSL settings..."
sed -i.bak "s/your-domain.com/$DOMAIN_NAME/g" "$NGINX_CONF_DIR/nginx.conf"

# Set correct permissions
print_status "Setting correct permissions..."
chmod -R 755 "$CERTBOT_DIR"
chmod -R 755 "$NGINX_CONF_DIR/ssl"

# Create SSL verification script
print_status "Creating SSL verification script..."
cat > scripts/ssl-verify.sh << EOF
#!/bin/bash
# SSL Certificate Verification Script

DOMAIN_NAME="$DOMAIN_NAME"

echo "🔍 Verifying SSL certificate for \$DOMAIN_NAME..."

# Check certificate expiration
EXPIRY=\$(echo | openssl s_client -servername \$DOMAIN_NAME -connect \$DOMAIN_NAME:443 2>/dev/null | openssl x509 -noout -dates | grep notAfter | cut -d= -f2)

if [ -n "\$EXPIRY" ]; then
    echo "✅ Certificate expires: \$EXPIRY"
    
    # Check if certificate expires in next 30 days
    EXPIRY_EPOCH=\$(date -d "\$EXPIRY" +%s)
    CURRENT_EPOCH=\$(date +%s)
    DAYS_UNTIL_EXPIRY=\$(( (\$EXPIRY_EPOCH - \$CURRENT_EPOCH) / 86400 ))
    
    echo "📅 Days until expiry: \$DAYS_UNTIL_EXPIRY"
    
    if [ \$DAYS_UNTIL_EXPIRY -lt 30 ]; then
        echo "⚠️  Certificate expires in less than 30 days!"
    else
        echo "✅ Certificate is valid for more than 30 days"
    fi
else
    echo "❌ Could not retrieve certificate information"
    exit 1
fi

# Test SSL Labs rating (optional)
echo "🔗 For detailed SSL analysis, visit: https://www.ssllabs.com/ssltest/analyze.html?d=\$DOMAIN_NAME"
EOF

chmod +x scripts/ssl-verify.sh

print_status "SSL setup completed successfully!"
echo ""
echo "📋 Next steps:"
echo "1. Update your .env.production file with the correct DOMAIN_NAME"
echo "2. Run 'docker-compose -f docker-compose.prod.yml up -d' to start with SSL"
echo "3. Verify SSL is working: ./scripts/ssl-verify.sh"
echo "4. Set up automatic renewal: ./scripts/ssl-cron.sh"
echo ""
echo "🔧 Management commands:"
echo "- Renew certificates: ./scripts/ssl-renew.sh"
echo "- Test renewal: $0 test"
echo "- Force renewal: $0 renew"
echo ""
print_status "SSL certificate setup completed! 🎉"