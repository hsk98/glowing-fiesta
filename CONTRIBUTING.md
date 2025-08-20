# Contributing to WhatsApp CRM

Thank you for your interest in contributing to the WhatsApp CRM project! This document provides guidelines and information for contributors.

## 🤝 How to Contribute

### Reporting Issues

1. **Search existing issues** first to avoid duplicates
2. **Use the issue template** when creating new issues
3. **Provide detailed information**:
   - Steps to reproduce the problem
   - Expected vs actual behavior
   - System information (OS, Node.js version, etc.)
   - Screenshots or logs if applicable

### Feature Requests

1. **Check the roadmap** to see if the feature is already planned
2. **Open a discussion** before implementing large features
3. **Describe the use case** and why the feature would be valuable
4. **Consider the impact** on existing functionality

### Pull Requests

1. **Fork the repository** and create a feature branch
2. **Follow the coding standards** (see below)
3. **Write tests** for new functionality
4. **Update documentation** if needed
5. **Keep changes focused** - one feature/fix per PR
6. **Write clear commit messages** using conventional commits

## 🏗️ Development Setup

### Prerequisites

- Node.js 18.0.0 or higher
- Docker and Docker Compose
- PostgreSQL 15+ (optional if using Docker)
- Redis 7+ (optional if using Docker)

### Local Development

```bash
# Clone your fork
git clone https://github.com/yourusername/whatsapp-bitrix-integration.git
cd whatsapp-bitrix-integration

# Install dependencies
npm install
cd backend && npm install
cd ../frontend && npm install
cd ..

# Copy environment files
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# Start development environment
docker-compose up -d  # Start databases
npm run dev           # Start backend and frontend
```

### Testing

```bash
# Run all tests
npm test

# Run backend tests
cd backend && npm test

# Run frontend tests
cd frontend && npm test

# Run integration tests
npm run test:integration

# Run test suite for production deployment
./scripts/run-all-tests.sh
```

## 📝 Coding Standards

### General Guidelines

- Write clean, readable, and maintainable code
- Follow the existing code style and patterns
- Use meaningful variable and function names
- Add comments for complex logic
- Keep functions small and focused

### JavaScript/TypeScript

- Use ESLint configuration provided in the project
- Use Prettier for code formatting
- Follow conventional naming:
  - `camelCase` for variables and functions
  - `PascalCase` for classes and components
  - `UPPER_SNAKE_CASE` for constants
- Use TypeScript types where applicable

### Database

- Use descriptive table and column names
- Follow PostgreSQL naming conventions
- Always use migrations for schema changes
- Include proper indexes and constraints

### API Design

- Follow RESTful principles
- Use consistent error response formats
- Include proper HTTP status codes
- Document all endpoints

## 🧪 Testing Guidelines

### Unit Tests

- Write tests for all business logic
- Aim for 80%+ code coverage
- Use descriptive test names
- Follow AAA pattern (Arrange, Act, Assert)

### Integration Tests

- Test API endpoints end-to-end
- Test database interactions
- Test external service integrations
- Use test containers for isolation

### Example Test Structure

```javascript
describe('MessageProcessor', () => {
  describe('processWhatsAppMessage', () => {
    it('should create lead in Bitrix24 for new contact', async () => {
      // Arrange
      const message = createTestMessage();
      const mockBitrix = jest.fn().mockResolvedValue({ id: 123 });
      
      // Act
      const result = await processor.processWhatsAppMessage(message);
      
      // Assert
      expect(result.leadId).toBe(123);
      expect(mockBitrix).toHaveBeenCalledWith(
        expect.objectContaining({
          name: message.contact.name,
          phone: message.contact.phone
        })
      );
    });
  });
});
```

## 📚 Documentation

### Code Documentation

- Use JSDoc for JavaScript functions
- Use TSDoc for TypeScript functions
- Document complex algorithms and business logic
- Include usage examples

### User Documentation

- Update README.md for new features
- Add configuration examples
- Update API documentation
- Include troubleshooting guides

### Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): description

[optional body]

[optional footer]
```

Types:
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes
- `refactor`: Code refactoring
- `test`: Adding or fixing tests
- `chore`: Build process or auxiliary tool changes

Examples:
```
feat(api): add webhook validation for Bitrix24
fix(database): resolve connection pool exhaustion
docs(readme): update deployment instructions
test(integration): add WhatsApp message flow tests
```

## 🔧 Project Structure

```
whatsapp-bitrix-integration/
├── backend/              # Node.js API server
│   ├── src/
│   │   ├── controllers/  # Request handlers
│   │   ├── services/     # Business logic
│   │   ├── models/       # Database models
│   │   ├── routes/       # API routes
│   │   └── middleware/   # Express middleware
│   └── tests/           # Backend tests
├── frontend/            # React application
│   ├── src/
│   │   ├── components/  # React components
│   │   ├── pages/       # Page components
│   │   ├── services/    # API clients
│   │   └── utils/       # Utility functions
│   └── tests/          # Frontend tests
├── database/           # Database schemas and migrations
├── docker/            # Docker configurations
├── docs/              # Documentation
├── scripts/           # Deployment and utility scripts
└── tests/            # End-to-end and integration tests
```

## 🚀 Deployment and CI/CD

### Branch Strategy

- `main` - Production ready code
- `develop` - Integration branch for features
- `feature/*` - Feature development branches
- `hotfix/*` - Critical bug fixes

### Pull Request Process

1. Create feature branch from `develop`
2. Make changes and add tests
3. Ensure all tests pass
4. Update documentation
5. Create PR to `develop` branch
6. Address review feedback
7. Squash merge after approval

### Deployment

- All deployments are automated via CI/CD
- Staging deployment on merge to `develop`
- Production deployment on release tags
- Railway deployment is available for quick testing

## 🐛 Bug Reports

When reporting bugs, include:

1. **Clear description** of the issue
2. **Steps to reproduce** the problem
3. **Expected behavior** vs actual behavior
4. **Environment information**:
   - OS and version
   - Node.js version
   - Browser (for frontend issues)
   - Docker version (if applicable)
5. **Error messages** and stack traces
6. **Screenshots** if relevant

## 💡 Feature Requests

For new features:

1. **Check existing issues** and discussions
2. **Describe the problem** the feature would solve
3. **Explain the proposed solution**
4. **Consider alternatives** and trade-offs
5. **Provide use cases** and examples

## 🎯 Priority Labels

We use labels to categorize and prioritize issues:

- `critical` - System breaking bugs
- `high` - Important features/fixes
- `medium` - Normal priority
- `low` - Nice to have
- `good first issue` - Good for new contributors
- `help wanted` - Community help needed

## 🏷️ Release Process

1. Create release branch from `develop`
2. Update version numbers
3. Update CHANGELOG.md
4. Create release PR to `main`
5. Tag release after merge
6. Deploy to production
7. Merge back to `develop`

## 📞 Getting Help

- **GitHub Discussions** - Ask questions and share ideas
- **Issue tracker** - Report bugs and request features
- **Documentation** - Check the docs/ directory
- **Discord/Slack** - Real-time community support (if available)

## 🏆 Recognition

Contributors will be:

- Listed in the CONTRIBUTORS.md file
- Mentioned in release notes for significant contributions
- Invited to team discussions for major features
- Considered for maintainer status based on contributions

## 📋 Code Review Checklist

Before requesting review:

- [ ] Code follows project style guidelines
- [ ] All tests pass locally
- [ ] New tests added for new functionality
- [ ] Documentation updated if needed
- [ ] No sensitive data committed
- [ ] Commit messages follow conventional format
- [ ] PR description explains changes clearly

## 🔒 Security

- **Never commit secrets** or credentials
- **Use environment variables** for configuration
- **Follow security best practices**
- **Report security issues** privately via email
- **Test for common vulnerabilities**

Thank you for contributing to WhatsApp CRM! 🎉