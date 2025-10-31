# PersonalFlow VS Code Extension - Development Guide

## Quick Start

### Testing Locally

1. **Open Extension in VS Code:**

   ```bash
   cd .vscode-extension
   code .
   ```

2. **Launch Extension Development Host:**
   - Press `F5` in VS Code
   - Or: Debug → Start Debugging
   - New VS Code window opens with extension loaded

3. **Test Commands:**
   - In the new window, open PersonalFlow project
   - Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows/Linux)
   - Type "PersonalFlow" to see available commands

### Building for Distribution

```bash
# Install dependencies
npm install

# Package extension
npm run package
```

This creates `personalflow-dev-tools-0.1.0.vsix`

### Installing Locally

```bash
code --install-extension personalflow-dev-tools-0.1.0.vsix
```

Or in VS Code:

1. Extensions view (`Cmd+Shift+X`)
2. Click `...` menu
3. Select "Install from VSIX..."
4. Choose the `.vsix` file

## Extension Architecture

### Files Overview

```
.vscode-extension/
├── package.json          # Extension manifest (commands, config, metadata)
├── extension.js         # Main extension logic (command handlers)
├── snippets/
│   ├── typescript.json  # TypeScript code snippets
│   └── react.json       # React/JSX snippets
├── README.md           # User documentation
├── DEVELOPMENT.md      # This file
└── .vscodeignore       # Files to exclude from package
```

### Adding New Commands

1. **Define in `package.json`:**

```json
{
  "contributes": {
    "commands": [
      {
        "command": "personalflow.myNewCommand",
        "title": "PersonalFlow: My New Command"
      }
    ]
  }
}
```

2. **Implement in `extension.js`:**

```javascript
function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.myNewCommand', async () => {
      // Command implementation
      const input = await vscode.window.showInputBox({
        prompt: 'Enter something',
      });

      if (input) {
        executeCommand(`npm run my-command ${input}`, 'My Command');
      }
    })
  );
}
```

### Adding New Snippets

**TypeScript snippets (`snippets/typescript.json`):**

```json
{
  "My Snippet": {
    "prefix": "pf-mysnippet",
    "body": ["// Line 1", "${1:placeholder}", "${0:final cursor position}"],
    "description": "Description shown in autocomplete"
  }
}
```

**React snippets (`snippets/react.json`):**

```json
{
  "My React Snippet": {
    "prefix": "pf-react-snippet",
    "body": [
      "import { FC } from 'react';",
      "",
      "export const ${1:ComponentName}: FC = () => {",
      "  return <div>${0}</div>;",
      "};"
    ],
    "description": "React component snippet"
  }
}
```

### Snippet Variables

VS Code snippet syntax:

- `${1:placeholder}` - First tab stop with placeholder text
- `${2:another}` - Second tab stop
- `${0}` - Final cursor position
- `${1:name}` and `${1/(.*)/${1:/capitalize}/}` - Transform text

## Testing

### Manual Testing Checklist

- [ ] All commands appear in Command Palette
- [ ] Input validation works correctly
- [ ] Terminal commands execute in correct directory
- [ ] Snippets trigger on correct prefixes
- [ ] Snippet tab stops work correctly
- [ ] Status bar item appears and functions
- [ ] Extension activates without errors

### Test Each Command

1. **Generate Service:**
   - Validates PascalCase input
   - Creates files in correct location
   - Opens terminal with command

2. **Generate Entity:**
   - Same as service

3. **Generate Handler:**
   - Same as service

4. **Generate Migration:**
   - Validates kebab-case input
   - Generates timestamped filename

5. **Generate Test:**
   - Shows file type picker
   - Accepts test target name

6. **Run Database Seeder:**
   - Shows seeder options
   - Executes correct npm script

7. **Start Dev Proxy:**
   - Shows mode picker
   - Starts proxy in terminal
   - Shows info notification with URL

8. **Open Documentation:**
   - Shows doc picker
   - Opens markdown preview

### Test Snippets

In a `.ts` file:

1. Type `pf-service` → Press `Tab`
2. Fill placeholders → Press `Tab` to next
3. Verify generated code compiles

In a `.tsx` file:

1. Type `pf-component` → Press `Tab`
2. Verify React component structure

## Common Issues

### Extension Not Loading

**Symptom:** Commands don't appear in Command Palette

**Solutions:**

1. Check `package.json` syntax is valid JSON
2. Verify `main` field points to `extension.js`
3. Check console for activation errors (Help → Toggle Developer Tools)
4. Reload window (`Cmd+R` or `Ctrl+R`)

### Commands Execute in Wrong Directory

**Symptom:** npm commands fail with "command not found"

**Solutions:**

1. Ensure PersonalFlow project is opened as workspace folder
2. Check `cwd` is set correctly in terminal creation:
   ```javascript
   cwd: vscode.workspace.workspaceFolders[0].uri.fsPath;
   ```

### Snippets Not Triggering

**Symptom:** Typing prefix doesn't show snippet

**Solutions:**

1. Verify file language mode (bottom right in VS Code)
2. Check snippet is in correct file (`typescript.json` vs `react.json`)
3. Verify `contributes.snippets` in `package.json`
4. Check snippet prefix doesn't conflict with existing snippets

## Publishing

### Prerequisites

```bash
npm install -g @vscode/vsce
```

### Package

```bash
vsce package
```

Creates `personalflow-dev-tools-0.1.0.vsix`

### Publish to Marketplace (Future)

1. Create publisher account at https://marketplace.visualstudio.com/
2. Get Personal Access Token
3. Login: `vsce login <publisher>`
4. Publish: `vsce publish`

### Version Bumping

```bash
# Patch (0.1.0 → 0.1.1)
vsce publish patch

# Minor (0.1.0 → 0.2.0)
vsce publish minor

# Major (0.1.0 → 1.0.0)
vsce publish major
```

## Best Practices

### Command Design

1. **Input Validation:** Always validate user input
2. **Error Handling:** Catch and display errors clearly
3. **Feedback:** Show progress, success, or error messages
4. **Cancellation:** Allow users to cancel operations

### Snippet Design

1. **Consistent Prefixes:** Use `pf-` prefix for all PersonalFlow snippets
2. **Logical Tab Stops:** Order tab stops by typical editing flow
3. **Sensible Defaults:** Provide good placeholder text
4. **Complete Examples:** Include imports, types, error handling

### Performance

1. **Lazy Activation:** Extension only activates when needed
2. **Async Commands:** Use async/await for I/O operations
3. **Terminal Reuse:** Create terminals once, reuse when possible

## Resources

- [VS Code Extension API](https://code.visualstudio.com/api)
- [Extension Guidelines](https://code.visualstudio.com/api/references/extension-guidelines)
- [Snippet Syntax](https://code.visualstudio.com/docs/editor/userdefinedsnippets)
- [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
