# PersonalFlow Developer Tools

VS Code extension providing commands, snippets, and utilities for PersonalFlow CRM development.

## Features

### 🎯 Commands

Access via Command Palette (`Cmd+Shift+P` or `Ctrl+Shift+P`):

- **PersonalFlow: Generate Service** - Create new Knowledge Graph service
- **PersonalFlow: Generate Entity** - Create entity with types, schemas, transformers
- **PersonalFlow: Generate IPC Handler** - Create IPC handler with validation
- **PersonalFlow: Generate Migration** - Create database migration
- **PersonalFlow: Generate Test** - Create Vitest test file
- **PersonalFlow: Run Database Seeder** - Seed development data
- **PersonalFlow: Start Dev Proxy** - Start API mocking proxy
- **PersonalFlow: Open Documentation** - Quick access to project docs

### 📝 TypeScript Snippets

| Prefix           | Description                                |
| ---------------- | ------------------------------------------ |
| `pf-service`     | Knowledge Graph service with observability |
| `pf-handler`     | IPC handler with Zod validation            |
| `pf-entity`      | Entity type (snake_case + camelCase)       |
| `pf-schema`      | Zod validation schema                      |
| `pf-transformer` | Entity transformer (backend ↔ frontend)   |
| `pf-test`        | Vitest test with in-memory database        |

### ⚛️ React Snippets

| Prefix            | Description                               |
| ----------------- | ----------------------------------------- |
| `pf-component`    | React component with TypeScript           |
| `pf-hook`         | Custom IPC hook with loading/error states |
| `pf-contact-card` | Contact card component                    |
| `pf-kg-query`     | Knowledge Graph query helper              |

## Installation

### Method 1: Local Development (Recommended)

1. Open this directory in VS Code
2. Press `F5` to launch Extension Development Host
3. Test the extension in the new window

### Method 2: Package and Install

```bash
cd .vscode-extension
npm install
npm run package
```

This creates `personalflow-dev-tools-0.1.0.vsix`. Install via:

```bash
code --install-extension personalflow-dev-tools-0.1.0.vsix
```

Or in VS Code: Extensions → `...` → Install from VSIX

## Usage Examples

### Generate a New Service

1. Open Command Palette (`Cmd+Shift+P`)
2. Type "PersonalFlow: Generate Service"
3. Enter service name (e.g., `NotificationService`)
4. Generated files appear in `src/services/kg/`

### Use Code Snippets

In a TypeScript file:

1. Type `pf-service` and press `Tab`
2. Fill in the placeholders
3. Service boilerplate with metrics, logging, error handling is generated

### Run Database Seeder

1. Open Command Palette
2. Type "PersonalFlow: Run Database Seeder"
3. Select seeder type (All, Contacts, Companies, etc.)
4. Watch terminal for progress

### Start Dev Proxy

1. Open Command Palette
2. Type "PersonalFlow: Start Dev Proxy"
3. Select mode (Mock, Record, Replay)
4. Proxy starts on http://localhost:3100

## Configuration

Settings available in VS Code preferences:

```json
{
  "personalflow.autoImport": true,
  "personalflow.snippetsEnabled": true,
  "personalflow.proxyPort": 3100
}
```

## Requirements

- VS Code 1.75.0 or higher
- PersonalFlow CRM project open in workspace
- Node.js and npm installed

## Development

### Project Structure

```
.vscode-extension/
├── package.json           # Extension manifest
├── extension.js          # Main extension logic
├── snippets/
│   ├── typescript.json   # TypeScript snippets
│   └── react.json        # React snippets
└── README.md            # This file
```

### Building

```bash
npm install
npm run package
```

### Publishing

```bash
npm run publish
```

## Troubleshooting

### Commands Not Showing

1. Reload VS Code window (`Cmd+R` or `Ctrl+R`)
2. Check PersonalFlow project is open
3. Verify extension is installed and enabled

### Snippets Not Working

1. Check `personalflow.snippetsEnabled` setting
2. Ensure file language is TypeScript or TypeScriptReact
3. Try reloading VS Code

### Terminal Commands Failing

1. Ensure you're in PersonalFlow project root
2. Check `package.json` scripts exist
3. Verify Node.js and npm are installed

## Contributing

This extension is part of PersonalFlow CRM. For issues or suggestions:

1. Test changes locally with `F5`
2. Update snippets in `snippets/` directory
3. Add new commands to `extension.js` and `package.json`
4. Update this README

## License

MIT - Part of PersonalFlow CRM
