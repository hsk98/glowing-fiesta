# Setting Up GitHub Actions

Due to token permissions, the GitHub Actions workflow needs to be added manually through the GitHub web interface.

## Steps to Add CI/CD Pipeline

1. **Go to your repository**: https://github.com/hsk98/glowing-fiesta

2. **Create the workflow directory**:
   - Navigate to your repository
   - Click "Create new file"
   - Type: `.github/workflows/ci.yml`

3. **Copy the workflow content**:
   ```yaml
   name: CI/CD Pipeline

   on:
     push:
       branches: [ main, develop ]
     pull_request:
       branches: [ main, develop ]

   env:
     NODE_VERSION: '18'
     POSTGRES_DB: whatsapp_crm_test
     POSTGRES_USER: test_user
     POSTGRES_PASSWORD: test_password
     REDIS_PASSWORD: test_redis_password

   jobs:
     test:
       name: Test Suite
       runs-on: ubuntu-latest
       
       services:
         postgres:
           image: postgres:15
           env:
             POSTGRES_DB: ${{ env.POSTGRES_DB }}
             POSTGRES_USER: ${{ env.POSTGRES_USER }}
             POSTGRES_PASSWORD: ${{ env.POSTGRES_PASSWORD }}
           options: >-
             --health-cmd pg_isready
             --health-interval 10s
             --health-timeout 5s
             --health-retries 5
           ports:
             - 5432:5432
         
         redis:
           image: redis:7
           env:
             REDIS_PASSWORD: ${{ env.REDIS_PASSWORD }}
           options: >-
             --health-cmd "redis-cli ping"
             --health-interval 10s
             --health-timeout 5s
             --health-retries 5
           ports:
             - 6379:6379

       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Setup Node.js
         uses: actions/setup-node@v4
         with:
           node-version: ${{ env.NODE_VERSION }}
           cache: 'npm'

       - name: Install dependencies
         run: |
           npm ci
           cd backend && npm ci
           cd ../frontend && npm ci

       - name: Run linting
         run: |
           npm run lint
           cd backend && npm run lint
           cd ../frontend && npm run lint

       - name: Run backend tests
         env:
           DATABASE_URL: postgresql://${{ env.POSTGRES_USER }}:${{ env.POSTGRES_PASSWORD }}@localhost:5432/${{ env.POSTGRES_DB }}
           REDIS_URL: redis://localhost:6379
           NODE_ENV: test
           JWT_SECRET: test_jwt_secret_for_github_actions
         run: |
           cd backend
           npm test -- --coverage
           
       - name: Run frontend tests
         run: |
           cd frontend
           npm test -- --coverage --watchAll=false

       - name: Upload backend coverage
         uses: codecov/codecov-action@v3
         with:
           files: ./backend/coverage/lcov.info
           flags: backend

       - name: Upload frontend coverage
         uses: codecov/codecov-action@v3
         with:
           files: ./frontend/coverage/lcov.info
           flags: frontend

     integration-test:
       name: Integration Tests
       runs-on: ubuntu-latest
       needs: test
       
       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Setup Node.js
         uses: actions/setup-node@v4
         with:
           node-version: ${{ env.NODE_VERSION }}
           cache: 'npm'

       - name: Install dependencies
         run: npm ci

       - name: Run integration tests
         run: |
           chmod +x scripts/run-all-tests.sh
           ./scripts/run-all-tests.sh

     security-scan:
       name: Security Scan
       runs-on: ubuntu-latest
       
       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Run security audit
         run: |
           npm audit --audit-level moderate
           cd backend && npm audit --audit-level moderate
           cd ../frontend && npm audit --audit-level moderate

       - name: Run CodeQL Analysis
         uses: github/codeql-action/init@v3
         with:
           languages: javascript

       - name: Perform CodeQL Analysis
         uses: github/codeql-action/analyze@v3

     docker-build:
       name: Docker Build Test
       runs-on: ubuntu-latest
       needs: [test, integration-test]
       
       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Set up Docker Buildx
         uses: docker/setup-buildx-action@v3

       - name: Build backend Docker image
         uses: docker/build-push-action@v5
         with:
           context: ./backend
           push: false
           tags: whatsapp-crm-backend:test
           cache-from: type=gha
           cache-to: type=gha,mode=max

       - name: Build frontend Docker image
         uses: docker/build-push-action@v5
         with:
           context: ./frontend
           push: false
           tags: whatsapp-crm-frontend:test
           cache-from: type=gha
           cache-to: type=gha,mode=max

       - name: Test Docker Compose setup
         run: |
           cp .env.production.example .env.test
           docker-compose -f docker-compose.prod.yml --env-file .env.test config

     deploy-staging:
       name: Deploy to Staging
       runs-on: ubuntu-latest
       needs: [test, integration-test, security-scan, docker-build]
       if: github.ref == 'refs/heads/develop'
       environment: staging
       
       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Deploy to Railway Staging
         env:
           RAILWAY_TOKEN: ${{ secrets.RAILWAY_STAGING_TOKEN }}
         run: |
           npm install -g @railway/cli
           railway deploy --service staging

     deploy-production:
       name: Deploy to Production
       runs-on: ubuntu-latest
       needs: [test, integration-test, security-scan, docker-build]
       if: github.ref == 'refs/heads/main'
       environment: production
       
       steps:
       - name: Checkout code
         uses: actions/checkout@v4

       - name: Deploy to Railway Production
         env:
           RAILWAY_TOKEN: ${{ secrets.RAILWAY_PRODUCTION_TOKEN }}
         run: |
           npm install -g @railway/cli
           railway deploy --service production

       - name: Create Release
         uses: actions/create-release@v1
         env:
           GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
         with:
           tag_name: v${{ github.run_number }}
           release_name: Release v${{ github.run_number }}
           body: |
             ## Changes in this Release
             
             - Automated release from main branch
             - Commit: ${{ github.sha }}
             - Build: ${{ github.run_number }}
             
             ## Deployment
             
             - ✅ All tests passed
             - ✅ Security scan completed
             - ✅ Deployed to production
             
           draft: false
           prerelease: false
   ```

4. **Commit the workflow**:
   - Add a commit message: "ci: add GitHub Actions CI/CD pipeline"
   - Click "Commit new file"

## Next Steps

After adding the workflow:

1. **Set up Repository Secrets** (Settings > Secrets and variables > Actions):
   - `RAILWAY_TOKEN` - For Railway deployment
   - `CODECOV_TOKEN` - For code coverage (optional)

2. **Enable Branch Protection** (Settings > Branches):
   - Protect the `main` branch
   - Require status checks to pass
   - Require branches to be up to date

3. **Test the Pipeline**:
   - Make a small change and push
   - Watch the Actions tab for the pipeline execution

The CI/CD pipeline will automatically:
- Run tests on every push/PR
- Perform security scans
- Build Docker images
- Deploy to staging/production (when configured)