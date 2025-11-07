/**
 * PersonalFlow Developer Tools Extension
 *
 * Provides commands, snippets, and utilities for PersonalFlow CRM development
 */

const vscode = require('vscode');
const { exec } = require('child_process');
const path = require('path');

/**
 * Execute shell command and show output
 */
function executeCommand(command, title) {
  const terminal = vscode.window.createTerminal({
    name: title,
    cwd: vscode.workspace.workspaceFolders[0].uri.fsPath
  });

  terminal.show();
  terminal.sendText(command);
}

/**
 * Show quick pick and execute generator
 */
async function showGeneratorPick(generatorType) {
  const name = await vscode.window.showInputBox({
    prompt: `Enter ${generatorType} name`,
    placeHolder: `My${generatorType}`,
    validateInput: (value) => {
      if (!value) {
        return 'Name is required';
      }
      if (!/^[A-Z][a-zA-Z0-9]*$/.test(value)) {
        return 'Name must be PascalCase (e.g., MyService)';
      }
      return null;
    }
  });

  if (name) {
    const command = `npm run generate:${generatorType.toLowerCase()} ${name}`;
    executeCommand(command, `Generate ${generatorType}`);
  }
}

/**
 * Activate extension
 */
function activate(context) {
  console.log('PersonalFlow Developer Tools activated');

  // Command: Generate Service
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.generateService', async () => {
      await showGeneratorPick('Service');
    })
  );

  // Command: Generate Entity
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.generateEntity', async () => {
      await showGeneratorPick('Entity');
    })
  );

  // Command: Generate Handler
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.generateHandler', async () => {
      await showGeneratorPick('Handler');
    })
  );

  // Command: Generate Migration
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.generateMigration', async () => {
      const description = await vscode.window.showInputBox({
        prompt: 'Enter migration description',
        placeHolder: 'add-user-preferences-table',
        validateInput: (value) => {
          if (!value) {
            return 'Description is required';
          }
          if (!/^[a-z0-9-]+$/.test(value)) {
            return 'Use lowercase with hyphens (e.g., add-user-table)';
          }
          return null;
        }
      });

      if (description) {
        executeCommand(
          `npm run generate:migration ${description}`,
          'Generate Migration'
        );
      }
    })
  );

  // Command: Generate Test
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.generateTest', async () => {
      const fileType = await vscode.window.showQuickPick(
        ['service', 'component', 'util'],
        {
          placeHolder: 'Select file type to test'
        }
      );

      if (fileType) {
        const name = await vscode.window.showInputBox({
          prompt: `Enter ${fileType} name to test`,
          placeHolder: `My${fileType.charAt(0).toUpperCase() + fileType.slice(1)}`
        });

        if (name) {
          executeCommand(
            `npm run generate:test ${fileType} ${name}`,
            'Generate Test'
          );
        }
      }
    })
  );

  // Command: Run Database Seeder
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.runSeeder', async () => {
      const options = [
        { label: 'All Data', command: 'npm run seed' },
        { label: 'Contacts Only', command: 'npm run seed:contacts' },
        { label: 'Companies Only', command: 'npm run seed:companies' },
        { label: 'Relations Only', command: 'npm run seed:relations' },
        { label: 'Interactions Only', command: 'npm run seed:interactions' },
        { label: 'Clean & Reseed', command: 'npm run seed:clean' }
      ];

      const selected = await vscode.window.showQuickPick(options, {
        placeHolder: 'Select seeder to run'
      });

      if (selected) {
        executeCommand(selected.command, 'Database Seeder');
      }
    })
  );

  // Command: Start Dev Proxy
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.startProxy', async () => {
      const modes = [
        { label: 'Mock Mode', description: 'Use mock responses', command: 'npm run proxy' },
        { label: 'Record Mode', description: 'Record real API responses', command: 'npm run proxy:record' },
        { label: 'Replay Mode', description: 'Replay recorded responses', command: 'npm run proxy:replay' }
      ];

      const selected = await vscode.window.showQuickPick(modes, {
        placeHolder: 'Select proxy mode'
      });

      if (selected) {
        executeCommand(selected.command, 'Dev Proxy');

        // Show info message with proxy URL
        vscode.window.showInformationMessage(
          'Dev Proxy starting on http://localhost:3100',
          'Open Health Check'
        ).then(selection => {
          if (selection === 'Open Health Check') {
            vscode.env.openExternal(vscode.Uri.parse('http://localhost:3100/health'));
          }
        });
      }
    })
  );

  // Command: Open Documentation
  context.subscriptions.push(
    vscode.commands.registerCommand('personalflow.openDocs', async () => {
      const docs = [
        { label: 'CLAUDE.md', description: 'Knowledge Graph Architecture', file: 'CLAUDE.md' },
        { label: 'Vision', description: 'Product Vision', file: 'docs/00-vision/README.md' },
        { label: 'Epics', description: 'Epic Overview', file: 'docs/02-epics/00-overview.md' },
        { label: 'Service Architecture', description: 'Technical Specification', file: 'docs/04-specification/01-service-architecture.md' },
        { label: 'Data Architecture', description: 'Database Schema', file: 'docs/04-specification/02-data-architecture.md' },
        { label: 'Code Generation', description: 'CLI Tools Guide', file: 'docs/05-implementation/code-generation-cli.md' }
      ];

      const selected = await vscode.window.showQuickPick(docs, {
        placeHolder: 'Select documentation to open'
      });

      if (selected && vscode.workspace.workspaceFolders) {
        const docPath = path.join(
          vscode.workspace.workspaceFolders[0].uri.fsPath,
          selected.file
        );
        const docUri = vscode.Uri.file(docPath);
        await vscode.commands.executeCommand('markdown.showPreview', docUri);
      }
    })
  );

  // Status bar item for quick access
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBarItem.text = '$(rocket) PersonalFlow';
  statusBarItem.tooltip = 'PersonalFlow Developer Tools';
  statusBarItem.command = 'workbench.action.quickOpen';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);
}

/**
 * Deactivate extension
 */
function deactivate() {
  console.log('PersonalFlow Developer Tools deactivated');
}

module.exports = {
  activate,
  deactivate
};
