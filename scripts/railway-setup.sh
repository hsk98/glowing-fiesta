#!/bin/bash

# Railway Deployment Setup Script
# WhatsApp-Bitrix24 Integration System

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}🚂 WhatsApp CRM Railway Setup${NC}"
echo "==============================="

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

print_header() {
    echo -e "${BLUE}[SETUP]${NC} $1"
}

# Check if Railway CLI is installed
check_railway_cli() {
    print_header "Checking Railway CLI installation..."
    
    if ! command -v railway &> /dev/null; then
        print_warning "Railway CLI not found. Installing..."
        
        # Install Railway CLI
        if command -v npm &> /dev/null; then
            npm install -g @railway/cli
        elif command -v yarn &> /dev/null; then
            yarn global add @railway/cli
        else
            print_error "Neither npm nor yarn found. Please install Node.js first."
            print_error "Visit: https://nodejs.org/"
            exit 1
        fi
    fi
    
    print_status "Railway CLI is available"
    railway --version
}

# Login to Railway
login_railway() {
    print_header "Logging into Railway..."
    
    if railway whoami &> /dev/null; then
        print_status "Already logged in to Railway"
        railway whoami
    else
        print_status "Please log in to Railway..."
        railway login
    fi
}

# Create Railway project
create_project() {
    print_header "Creating Railway project..."
    
    read -p "Enter project name (default: whatsapp-crm): " project_name
    project_name=${project_name:-whatsapp-crm}
    
    # Initialize Railway project
    if [ ! -f ".railway/project.json" ]; then
        railway init "$project_name"
        print_status "Railway project '$project_name' created"
    else
        print_status "Railway project already exists"
    fi
}

# Set up database services
setup_databases() {
    print_header "Setting up database services..."
    
    print_status "Adding PostgreSQL database..."
    railway add postgresql
    
    print_status "Adding Redis cache..."
    railway add redis
    
    print_status "Database services added successfully"
}

# Generate and set environment variables
setup_environment() {
    print_header "Setting up environment variables..."
    
    # Generate secrets
    print_status "Generating secure secrets..."
    JWT_SECRET=$(openssl rand -base64 64)
    ENCRYPTION_KEY=$(openssl rand -base64 32)
    SESSION_SECRET=$(openssl rand -base64 32)
    
    # Set Railway environment variables
    railway variables set NODE_ENV=production
    railway variables set JWT_SECRET="$JWT_SECRET"
    railway variables set ENCRYPTION_KEY="$ENCRYPTION_KEY"
    railway variables set SESSION_SECRET="$SESSION_SECRET"
    
    # Set default configuration
    railway variables set ENABLE_MONITORING=true
    railway variables set ENABLE_BACKUPS=true
    railway variables set ENABLE_ALERTS=true
    railway variables set LOG_LEVEL=info
    railway variables set RATE_LIMIT_WINDOW_MS=900000
    railway variables set RATE_LIMIT_MAX_REQUESTS=100
    
    print_status "Basic environment variables set"
    print_warning "You still need to set the following variables manually:"
    echo "  - EVOLUTION_API_KEY"
    echo "  - BITRIX24_WEBHOOK_URL" 
    echo "  - SENTRY_DSN (optional but recommended)"
    echo "  - SLACK_WEBHOOK_URL (optional)"
    echo "  - SMTP_* variables (for email alerts)"
    echo "  - AWS_* variables (for S3 backups)"
    echo ""
    echo "Run: railway variables set KEY=value"
}

# Create Railway-specific package.json scripts
update_package_json() {
    print_header "Updating package.json for Railway..."
    
    if [ -f "package.json" ]; then
        # Create backup
        cp package.json package.json.backup
        
        # Update scripts for Railway deployment
        cat package.json | jq '.scripts.start = "node server.js"' > package.json.tmp
        cat package.json.tmp | jq '.scripts."railway:deploy" = "npm run build && npm start"' > package.json
        rm package.json.tmp
        
        print_status "package.json updated for Railway"
    else
        print_warning "package.json not found. Make sure you're in the project root directory."
    fi
}

# Create Railway-specific server.js if it doesn't exist
create_server() {
    if [ ! -f "server.js" ]; then
        print_header "Creating Railway-compatible server.js..."
        
        cat > server.js << 'EOF'
const express = require('express');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin: process.env.CORS_ORIGIN || true,
  credentials: process.env.CORS_CREDENTIALS === 'true'
}));

app.use(express.json({ limit: process.env.MAX_FILE_SIZE || '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check endpoint (required for Railway)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
    version: process.env.npm_package_version || '1.0.0'
  });
});

// API routes
app.use('/api', require('./routes/api'));

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'build')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'build', 'index.html'));
  });
}

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({
    error: process.env.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : error.message
  });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

module.exports = app;
EOF
        
        print_status "Railway-compatible server.js created"
    fi
}

# Create railway-specific backup script
create_railway_backup_script() {
    print_header "Creating Railway-compatible backup script..."
    
    mkdir -p scripts/railway
    
    cat > scripts/railway/backup.js << 'EOF'
const { execSync } = require('child_process');
const AWS = require('aws-sdk');

// Configure AWS S3
const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION || 'us-east-1'
});

async function backupDatabase() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not found');
    return;
  }
  
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = `database-backup-${timestamp}.sql`;
    
    // Create database backup
    console.log('Creating database backup...');
    execSync(`pg_dump ${process.env.DATABASE_URL} > /tmp/${backupFile}`, { stdio: 'inherit' });
    
    // Upload to S3 if configured
    if (process.env.S3_BUCKET && process.env.AWS_ACCESS_KEY_ID) {
      console.log('Uploading backup to S3...');
      const fs = require('fs');
      const fileContent = fs.readFileSync(`/tmp/${backupFile}`);
      
      await s3.upload({
        Bucket: process.env.S3_BUCKET,
        Key: `railway-backups/${backupFile}`,
        Body: fileContent,
        ContentType: 'application/sql'
      }).promise();
      
      console.log('Backup uploaded to S3 successfully');
    }
    
    console.log(`Database backup completed: ${backupFile}`);
  } catch (error) {
    console.error('Backup failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  backupDatabase();
}

module.exports = { backupDatabase };
EOF
    
    print_status "Railway backup script created"
}

# Deploy to Railway
deploy_to_railway() {
    print_header "Deploying to Railway..."
    
    # Build and deploy
    railway deploy
    
    print_status "Deployment initiated. Check Railway dashboard for progress."
    
    # Get deployment URL
    railway status
}

# Show post-deployment steps
show_post_deployment() {
    print_header "🎉 Railway Setup Complete!"
    
    echo ""
    echo "Next Steps:"
    echo "==========="
    echo ""
    echo "1. Set remaining environment variables:"
    echo "   railway variables set EVOLUTION_API_KEY=your_key"
    echo "   railway variables set BITRIX24_WEBHOOK_URL=your_webhook"
    echo "   railway variables set SENTRY_DSN=your_dsn"
    echo ""
    echo "2. Configure your custom domain (if needed):"
    echo "   railway domain add your-domain.com"
    echo ""
    echo "3. Set up monitoring and alerts:"
    echo "   railway variables set SLACK_WEBHOOK_URL=your_webhook"
    echo "   railway variables set ALERT_EMAIL_TO=admin@yourdomain.com"
    echo ""
    echo "4. Configure S3 backups:"
    echo "   railway variables set S3_BUCKET=your-backup-bucket"
    echo "   railway variables set AWS_ACCESS_KEY_ID=your_key"
    echo "   railway variables set AWS_SECRET_ACCESS_KEY=your_secret"
    echo ""
    echo "5. Test your deployment:"
    echo "   curl https://your-app.railway.app/health"
    echo ""
    echo "Railway Dashboard: https://railway.app/dashboard"
    echo "Documentation: https://docs.railway.app/"
    echo ""
    print_status "Setup completed successfully! 🚀"
}

# Main execution
main() {
    print_status "Starting Railway deployment setup..."
    
    check_railway_cli
    login_railway
    create_project
    setup_databases
    setup_environment
    update_package_json
    create_server
    create_railway_backup_script
    
    echo ""
    print_warning "Ready to deploy? This will upload your code to Railway."
    read -p "Continue with deployment? (y/N): " confirm
    
    if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
        deploy_to_railway
    else
        print_status "Skipping deployment. Run 'railway deploy' when ready."
    fi
    
    show_post_deployment
}

# Handle script interruption
trap 'print_error "Setup interrupted"' INT TERM

# Run main function
main "$@"