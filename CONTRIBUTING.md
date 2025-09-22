# Contributing to PersonalFlow CRM

First off, thank you for considering contributing to PersonalFlow CRM! It's people like you that make PersonalFlow such a great tool for the community.

## Code of Conduct

By participating in this project, you are expected to uphold our Code of Conduct:

- **Be respectful**: Treat everyone with respect. No harassment, discrimination, or inappropriate behavior.
- **Be collaborative**: Work together towards common goals. Share knowledge and help others.
- **Be patient**: Remember that everyone was a beginner once. Help others learn.
- **Be constructive**: Provide helpful feedback and accept criticism gracefully.

## How Can I Contribute?

### Reporting Bugs

Before creating bug reports, please check existing issues to avoid duplicates. When you create a bug report, include:

- **Clear title and description**
- **Steps to reproduce**
- **Expected vs actual behavior**
- **Screenshots if applicable**
- **System information** (OS, version, etc.)

Use the bug report template:

```markdown
**Describe the bug**
A clear description of what the bug is.

**To Reproduce**
1. Go to '...'
2. Click on '...'
3. See error

**Expected behavior**
What you expected to happen.

**Screenshots**
If applicable, add screenshots.

**Environment:**
- OS: [e.g. macOS 14.0]
- PersonalFlow version: [e.g. 1.2.0]
- Node version: [e.g. 18.17.0]
```

### Suggesting Enhancements

Enhancement suggestions are welcome! Please:

- **Check existing issues** first
- **Provide clear use cases**
- **Explain why** this enhancement would be useful
- **Consider the scope** - does it fit PersonalFlow's philosophy?

### Your First Code Contribution

Unsure where to begin? Look for these tags in our issues:

- `good first issue` - Simple issues perfect for beginners
- `help wanted` - Issues where we need community help
- `documentation` - Help improve our docs

### Pull Requests

1. **Fork the repo** and create your branch from `main`
2. **Follow our coding standards** (see below)
3. **Write tests** for new functionality
4. **Update documentation** as needed
5. **Ensure tests pass** locally
6. **Submit PR** with clear description

## Development Setup

### Prerequisites

```bash
# Required
Node.js 18.17.0 or higher
npm 9.6.7 or higher

# Optional but recommended
git 2.39.0 or higher
VS Code with recommended extensions
```

### Local Development

```bash
# Clone your fork
git clone https://github.com/YOUR-USERNAME/PersonalFlow.git
cd PersonalFlow

# Install dependencies
npm install

# Create environment file
cp .env.example .env.development.local

# Run development server
npm run dev

# Run tests
npm test

# Type checking
npm run typecheck

# Linting
npm run lint
```

### Project Structure

```
PersonalFlow/
├── src/
│   ├── main/           # Electron main process
│   ├── renderer/        # React frontend
│   ├── services/        # Business logic
│   ├── database/        # SQLite and migrations
│   └── types/           # TypeScript definitions
├── tests/               # Test suites
├── docs/                # Documentation
└── scripts/             # Build and utility scripts
```

## Coding Standards

### TypeScript

```typescript
// Good: Clear, typed, documented
/**
 * Creates a new contact with validation
 * @param data - Contact data to create
 * @returns ServiceResult with created contact or error
 */
export async function createContact(
  data: ContactInput
): Promise<ServiceResult<Contact>> {
  // Validate input
  const validation = validateContactInput(data);
  if (!validation.success) {
    return ServiceResultBuilder.error(validation.error);
  }

  // Create contact
  try {
    const contact = await contactService.create(data);
    return ServiceResultBuilder.success(contact);
  } catch (error) {
    logger.error('Failed to create contact', { error });
    return ServiceResultBuilder.error(error);
  }
}
```

### React Components

```tsx
// Good: Functional, typed, documented
interface ContactCardProps {
  contact: Contact;
  onEdit?: (contact: Contact) => void;
  className?: string;
}

/**
 * Displays a contact card with basic information
 */
export const ContactCard: React.FC<ContactCardProps> = ({
  contact,
  onEdit,
  className
}) => {
  const handleEdit = useCallback(() => {
    onEdit?.(contact);
  }, [contact, onEdit]);

  return (
    <div className={cn('contact-card', className)}>
      {/* Component content */}
    </div>
  );
};
```

### Service Pattern

All services should follow our established pattern:

```typescript
// Good: Extends BaseService, uses ServiceResult
export class MyService extends BaseService {
  protected async initializeService(): Promise<void> {
    // Service initialization
  }

  async performOperation(
    data: InputType
  ): Promise<ServiceResult<OutputType>> {
    try {
      // Business logic
      const result = await this.doWork(data);
      return ServiceResultBuilder.success(result);
    } catch (error) {
      return ServiceResultBuilder.error(error);
    }
  }
}
```

### Testing

```typescript
// Good: Comprehensive, clear, isolated
describe('ContactService', () => {
  let service: ContactService;
  let mockDb: MockDatabase;

  beforeEach(() => {
    mockDb = createMockDatabase();
    service = new ContactService(mockDb);
  });

  it('should create contact with valid data', async () => {
    const data = createValidContactData();
    const result = await service.create(data);

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject(data);
  });
});
```

## Commit Messages

Follow conventional commits:

```
type(scope): description

[optional body]

[optional footer]
```

Types:
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation
- `style`: Formatting
- `refactor`: Code restructuring
- `test`: Tests
- `chore`: Maintenance

Examples:
```
feat(contacts): add bulk import functionality
fix(auth): resolve session timeout issue
docs(api): update authentication examples
```

## Documentation

- **Code comments**: Explain "why", not "what"
- **JSDoc**: Document all public APIs
- **README**: Keep updated with changes
- **User docs**: Update when adding features

## Testing Requirements

### Unit Tests
- All services must have tests
- Minimum 80% coverage for new code
- Test edge cases and error conditions

### Integration Tests
- Test service interactions
- Test database operations
- Test IPC communication

### E2E Tests
- Test critical user flows
- Test cross-platform compatibility

## Review Process

1. **Automated checks** run on all PRs
2. **Code review** by maintainers
3. **Testing** in development environment
4. **Documentation review** if applicable
5. **Merge** when approved

## Recognition

Contributors are recognized in:
- [CONTRIBUTORS.md](./CONTRIBUTORS.md) file
- Release notes
- Project README
- Annual contributor spotlight

## Community

### Discord
Join our Discord for:
- Quick questions
- Design discussions
- Community help
- Feature planning

### GitHub Discussions
Use for:
- Feature requests
- Architecture decisions
- Long-form discussions

## Questions?

Feel free to:
- Open an issue with the `question` label
- Ask in Discord
- Email maintainers (see README)

## Financial Contributions

While we don't accept direct financial contributions, you can support the project by:
- Purchasing Professional or Enterprise licenses
- Sponsoring specific features
- Contributing development time

## License

By contributing, you agree that your contributions will be licensed under the MIT License for the Community Edition components.

---

Thank you for contributing to PersonalFlow CRM! 🎉

*Last updated: 2024-01-22*