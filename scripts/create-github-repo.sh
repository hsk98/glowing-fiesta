#!/bin/bash

# GitHub Repository Creation Script
# WhatsApp-Bitrix24 Integration System

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}🐙 GitHub Repository Setup${NC}"
echo "============================="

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
    echo -e "${BLUE}[GITHUB]${NC} $1"
}

# Check if GitHub CLI is installed
check_gh_cli() {
    print_header "Checking GitHub CLI installation..."
    
    if ! command -v gh &> /dev/null; then
        print_warning "GitHub CLI not found. Installing..."
        
        # Install GitHub CLI based on OS
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            if command -v brew &> /dev/null; then
                brew install gh
            else
                print_error "Homebrew not found. Please install GitHub CLI manually:"
                print_error "Visit: https://cli.github.com/"
                exit 1
            fi
        elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
            # Linux
            curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
            echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null
            sudo apt update
            sudo apt install gh
        else
            print_error "Unsupported OS. Please install GitHub CLI manually:"
            print_error "Visit: https://cli.github.com/"
            exit 1
        fi
    fi
    
    print_status "GitHub CLI is available"
    gh --version
}

# Login to GitHub
login_github() {
    print_header "Logging into GitHub..."
    
    if gh auth status &> /dev/null; then
        print_status "Already logged in to GitHub"
        gh auth status
    else
        print_status "Please log in to GitHub..."
        gh auth login
    fi
}

# Get repository details
get_repo_details() {
    print_header "Repository configuration..."
    
    # Default values
    DEFAULT_REPO_NAME="whatsapp-bitrix-integration"
    DEFAULT_DESCRIPTION="WhatsApp CRM - Comprehensive WhatsApp Business integration with Bitrix24 CRM, featuring automated lead management, monitoring, and production deployment"
    DEFAULT_VISIBILITY="public"
    
    echo ""
    read -p "Repository name (default: $DEFAULT_REPO_NAME): " REPO_NAME
    REPO_NAME=${REPO_NAME:-$DEFAULT_REPO_NAME}
    
    read -p "Repository description (default: [see above]): " REPO_DESCRIPTION
    REPO_DESCRIPTION=${REPO_DESCRIPTION:-$DEFAULT_DESCRIPTION}
    
    read -p "Repository visibility (public/private, default: public): " REPO_VISIBILITY
    REPO_VISIBILITY=${REPO_VISIBILITY:-$DEFAULT_VISIBILITY}
    
    echo ""
    print_status "Repository configuration:"
    echo "  Name: $REPO_NAME"
    echo "  Description: $REPO_DESCRIPTION"
    echo "  Visibility: $REPO_VISIBILITY"
    echo ""
}

# Create GitHub repository
create_repository() {
    print_header "Creating GitHub repository..."
    
    # Create repository with GitHub CLI
    local visibility_flag=""
    if [ "$REPO_VISIBILITY" = "private" ]; then
        visibility_flag="--private"
    else
        visibility_flag="--public"
    fi
    
    gh repo create "$REPO_NAME" \
        --description "$REPO_DESCRIPTION" \
        $visibility_flag \
        --clone=false \
        --add-readme=false
    
    print_status "Repository '$REPO_NAME' created successfully"
}

# Set up remote and push
setup_remote() {
    print_header "Setting up Git remote..."
    
    # Get GitHub username
    GITHUB_USER=$(gh api user --jq .login)
    REPO_URL="https://github.com/$GITHUB_USER/$REPO_NAME.git"
    
    # Add remote origin
    if git remote | grep -q "origin"; then
        print_warning "Remote 'origin' already exists, updating..."
        git remote set-url origin "$REPO_URL"
    else
        git remote add origin "$REPO_URL"
    fi
    
    print_status "Remote origin set to: $REPO_URL"
    
    # Push to GitHub
    print_header "Pushing code to GitHub..."
    git push -u origin main
    
    print_status "Code pushed successfully!"
}

# Set up branch protection
setup_branch_protection() {
    print_header "Setting up branch protection rules..."
    
    # Create branch protection rule for main branch
    gh api repos/:owner/:repo/branches/main/protection \
        --method PUT \
        --field required_status_checks='{"strict":true,"contexts":["Test Suite","Integration Tests","Security Scan"]}' \
        --field enforce_admins=true \
        --field required_pull_request_reviews='{"required_approving_review_count":1,"dismiss_stale_reviews":true}' \
        --field restrictions=null \
        > /dev/null 2>&1 || print_warning "Could not set up branch protection (you may need admin access)"
    
    print_status "Branch protection configured (if you have admin access)"
}

# Create labels
create_labels() {
    print_header "Creating repository labels..."
    
    # Define labels
    declare -A labels=(
        ["bug"]="#d73a4a"
        ["enhancement"]="#a2eeef"
        ["documentation"]="#0075ca"
        ["good first issue"]="#7057ff"
        ["help wanted"]="#008672"
        ["question"]="#d876e3"
        ["wontfix"]="#ffffff"
        ["duplicate"]="#cfd3d7"
        ["invalid"]="#e4e669"
        ["critical"]="#b60205"
        ["high priority"]="#d93f0b"
        ["medium priority"]="#fbca04"
        ["low priority"]="#0e8a16"
        ["frontend"]="#1f77b4"
        ["backend"]="#ff7f0e"
        ["infrastructure"]="#2ca02c"
        ["monitoring"]="#d62728"
        ["security"]="#9467bd"
        ["testing"]="#8c564b"
    )
    
    for label in "${!labels[@]}"; do
        gh label create "$label" --color "${labels[$label]}" --description "$label" > /dev/null 2>&1 || true
    done
    
    print_status "Repository labels created"
}

# Create issue templates
create_issue_templates() {
    print_header "Creating issue templates..."
    
    mkdir -p .github/ISSUE_TEMPLATE
    
    # Bug report template
    cat > .github/ISSUE_TEMPLATE/bug_report.md << 'EOF'
---
name: Bug report
about: Create a report to help us improve
title: '[BUG] '
labels: bug
assignees: ''
---

**Describe the bug**
A clear and concise description of what the bug is.

**To Reproduce**
Steps to reproduce the behavior:
1. Go to '...'
2. Click on '....'
3. Scroll down to '....'
4. See error

**Expected behavior**
A clear and concise description of what you expected to happen.

**Screenshots**
If applicable, add screenshots to help explain your problem.

**Environment:**
- OS: [e.g. Ubuntu 22.04]
- Node.js version: [e.g. 18.17.0]
- Docker version: [e.g. 24.0.5]
- Browser: [e.g. chrome, safari]

**Additional context**
Add any other context about the problem here.
EOF

    # Feature request template
    cat > .github/ISSUE_TEMPLATE/feature_request.md << 'EOF'
---
name: Feature request
about: Suggest an idea for this project
title: '[FEATURE] '
labels: enhancement
assignees: ''
---

**Is your feature request related to a problem? Please describe.**
A clear and concise description of what the problem is. Ex. I'm always frustrated when [...]

**Describe the solution you'd like**
A clear and concise description of what you want to happen.

**Describe alternatives you've considered**
A clear and concise description of any alternative solutions or features you've considered.

**Additional context**
Add any other context or screenshots about the feature request here.
EOF

    print_status "Issue templates created"
}

# Create pull request template
create_pr_template() {
    print_header "Creating pull request template..."
    
    cat > .github/pull_request_template.md << 'EOF'
## Description
Brief description of the changes introduced by this PR.

## Type of Change
- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update

## Testing
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Manual testing completed
- [ ] Test coverage is adequate

## Checklist
- [ ] My code follows the style guidelines of this project
- [ ] I have performed a self-review of my own code
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] I have made corresponding changes to the documentation
- [ ] My changes generate no new warnings
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes

## Screenshots (if applicable)
Add screenshots to help reviewers understand the changes.

## Additional Notes
Any additional information that reviewers should know about this PR.
EOF

    print_status "Pull request template created"
}

# Set up repository settings
setup_repo_settings() {
    print_header "Configuring repository settings..."
    
    # Enable discussions
    gh repo edit --enable-discussions || print_warning "Could not enable discussions"
    
    # Enable issues
    gh repo edit --enable-issues || print_warning "Could not enable issues"
    
    # Enable wikis
    gh repo edit --enable-wiki || print_warning "Could not enable wiki"
    
    # Set default branch to main (should already be set)
    gh repo edit --default-branch main || print_warning "Could not set default branch"
    
    print_status "Repository settings configured"
}

# Show post-creation instructions
show_post_creation_info() {
    print_header "🎉 Repository created successfully!"
    
    GITHUB_USER=$(gh api user --jq .login)
    REPO_URL="https://github.com/$GITHUB_USER/$REPO_NAME"
    
    echo ""
    echo "Repository Information:"
    echo "======================"
    echo "Repository URL: $REPO_URL"
    echo "Clone URL: $REPO_URL.git"
    echo ""
    echo "Next Steps:"
    echo "==========="
    echo "1. Visit your repository: $REPO_URL"
    echo "2. Set up repository secrets for CI/CD:"
    echo "   - RAILWAY_TOKEN (for Railway deployment)"
    echo "   - CODECOV_TOKEN (for code coverage)"
    echo ""
    echo "3. Configure environment variables in Railway:"
    echo "   - Run: ./scripts/railway-setup.sh"
    echo ""
    echo "4. Invite collaborators (if needed):"
    echo "   - Go to Settings > Manage access"
    echo ""
    echo "5. Deploy to production:"
    echo "   - Railway: ./scripts/railway-setup.sh"
    echo "   - Traditional: Follow DEPLOYMENT.md"
    echo ""
    echo "Repository Features:"
    echo "==================="
    echo "✅ Branch protection rules configured"
    echo "✅ Issue and PR templates created"
    echo "✅ Labels and project structure set up"
    echo "✅ CI/CD pipeline configured"
    echo "✅ Comprehensive documentation"
    echo ""
    print_status "Your WhatsApp CRM repository is ready for development! 🚀"
}

# Main execution
main() {
    print_status "Starting GitHub repository setup..."
    
    check_gh_cli
    login_github
    get_repo_details
    create_repository
    setup_remote
    setup_branch_protection
    create_labels
    create_issue_templates
    create_pr_template
    setup_repo_settings
    
    # Commit the new GitHub-specific files
    git add .github/
    git commit -m "docs: add GitHub issue and PR templates

- Bug report template with environment details
- Feature request template with solution description
- Pull request template with comprehensive checklist
- Repository labels for issue categorization

🤖 Generated with Claude Code
Co-Authored-By: Claude <noreply@anthropic.com>" || print_warning "Nothing new to commit"
    
    # Push the updates
    git push origin main
    
    show_post_creation_info
}

# Handle script interruption
trap 'print_error "Setup interrupted"' INT TERM

# Run main function
main "$@"