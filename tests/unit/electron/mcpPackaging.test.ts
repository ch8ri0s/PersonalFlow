// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP packaging + launch-config guard (issue #737).
 *
 * The MCP server shipped as a headline user-facing surface while not being
 * included in the packaged app at all: `build:mcp` was never invoked by the
 * packaging scripts, `dist-mcp` was absent from electron-builder's `files`,
 * and Settings handed users a config pointing at a path that would not exist.
 * Three sources disagreed about that path, and none matched reality.
 *
 * None of that is visible to typecheck, lint, or any runtime test — it only
 * surfaces when someone installs a build and tries to attach an agent. These
 * assertions are the cheapest place to catch it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);

// `app` is read at call time, so each test can set isPackaged/appPath.
const mockApp = vi.hoisted(() => ({
  isPackaged: false,
  getAppPath: vi.fn(() => '/repo'),
}));
vi.mock('electron', () => ({ app: mockApp }));

import {
  MCP_SERVER_KEY,
  buildClaudeCodeSnippet,
  buildCodexSnippet,
  buildMcpClientConfigJson,
  hostArgs,
  profileArgs,
  resolveMcpLaunchConfig,
  resolveMcpServerPath,
  shellQuote,
} from '../../../src/electron/mcp/mcpLaunchConfig';

import { paths } from '../../../src/config/applicationPaths';
import { resolveLedgerEndpoint } from '../../../src/electron/main/agentLedger/endpointPath';

const builderConfig = require_('../../../electron-builder.config.cjs');
const packageJson = require_('../../../package.json');

const MCP_GLOB = 'dist-mcp/**/*';

describe('MCP packaging', () => {
  afterEach(() => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
  });

  it('includes dist-mcp in the packaged files', () => {
    expect(builderConfig.files).toContain(MCP_GLOB);
  });

  it('unpacks dist-mcp from the asar archive', () => {
    // An external MCP client spawns this file as its own process, and a
    // process outside Electron cannot read inside app.asar.
    expect(builderConfig.asarUnpack).toContain(MCP_GLOB);
  });

  it('builds the MCP server in every script that packages the app', () => {
    const packagingScripts = Object.entries(
      packageJson.scripts as Record<string, string>
    ).filter(([, command]) => command.includes('run-electron-builder'));

    // Guard the guard: if the packaging scripts are ever renamed, an empty
    // list would make the assertion below pass vacuously.
    expect(packagingScripts.length).toBeGreaterThanOrEqual(4);

    const missing = packagingScripts
      .filter(([, command]) => !command.includes('build:mcp'))
      .map(([name]) => name);

    expect(
      missing,
      missing.length === 0
        ? ''
        : `These scripts package the app without building the MCP server first: ${missing.join(', ')}`
    ).toEqual([]);
  });

  it('bundles the stdio proxy after tsc in build:mcp (Story 70.5)', () => {
    const steps = (packageJson.scripts['build:mcp'] as string)
      .split('&&')
      .map((step) => step.trim());
    expect(steps[0]).toBe('tsc -p tsconfig.mcp.json');
    expect(steps[1]).toBe('node scripts/build-mcp-proxy.cjs');
  });

  it('start:mcp launches the explicit headless entry, not the proxy (Story 70.5, D1)', () => {
    const realFs = require_('node:fs');
    const nodePath = require_('node:path');
    const script: string = realFs.readFileSync(
      nodePath.join(__dirname, '../../../scripts/start-mcp-server.cjs'),
      'utf8'
    );
    expect(packageJson.scripts['start:mcp']).toBe(
      'node scripts/start-mcp-server.cjs'
    );
    expect(script).toContain(
      "path.join(root, 'dist-mcp', 'mcp', 'headlessServer.js')"
    );
    expect(script).not.toContain("'server.js'");
  });

  it('pins the 2.x MCP server SDK exactly, as a build-only dependency (Story 70.5)', () => {
    // esbuild inlines it into dist-mcp/mcp/server.js, so the packaged app
    // never loads it from node_modules and electron-builder need not ship it.
    expect(packageJson.devDependencies['@modelcontextprotocol/server']).toBe(
      '2.4.0'
    );
    expect(packageJson.dependencies['@modelcontextprotocol/server']).toBe(
      undefined
    );
  });

  it('stamps type and the package version into dist-mcp/package.json', () => {
    // The packaged server cannot read the root package.json (it stays inside
    // app.asar), so `dist-mcp/package.json` is its only version source
    // (src/mcp/serverInfo.ts). Run the script's stamp step in a temp dir.
    const { execSync } = require_('node:child_process');
    const realFs = require_('node:fs');
    const os = require_('node:os');
    const nodePath = require_('node:path');

    const buildMcp: string = packageJson.scripts['build:mcp'];
    const stamp = buildMcp.split('&&').at(-1)!.trim();
    expect(stamp).toMatch(/^node -e /);

    const dir = realFs.mkdtempSync(nodePath.join(os.tmpdir(), 'pf-mcp-stamp-'));
    try {
      realFs.writeFileSync(
        nodePath.join(dir, 'package.json'),
        JSON.stringify({ name: 'personalflow', version: packageJson.version })
      );
      realFs.mkdirSync(nodePath.join(dir, 'dist-mcp'));
      execSync(stamp, { cwd: dir, stdio: 'pipe' });

      const written = JSON.parse(
        realFs.readFileSync(
          nodePath.join(dir, 'dist-mcp', 'package.json'),
          'utf8'
        )
      );
      expect(written).toEqual({
        type: 'commonjs',
        version: packageJson.version,
      });
    } finally {
      realFs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flips production Electron fuses via electron-builder (not a hand afterPack)', () => {
    // NODE_ENV=test is not "development", so production fuses are exported.
    // Unsigned (Dev) packs clear electronFuses in electron-builder.config.cjs.
    expect(builderConfig.electronFuses).toEqual({
      runAsNode: true,
      enableNodeCliInspectArguments: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
    });
  });

  it('keeps RunAsNode enabled while packaged MCP launch uses ELECTRON_RUN_AS_NODE', () => {
    // Coupling guard: PR #844 turned the fuse off on the premise that AD-14
    // utilityProcess replaced ELECTRON_RUN_AS_NODE. Packaged MCP still launches
    // process.execPath with that env (see resolveMcpLaunchConfig). With the
    // fuse off, Electron ignores the variable and the GUI app starts instead
    // of the stdio server.
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );

    const config = resolveMcpLaunchConfig();
    expect(config.env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(builderConfig.electronFuses.runAsNode).toBe(true);
  });
});

describe('resolveMcpServerPath', () => {
  beforeEach(() => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('points into the source checkout in development', () => {
    expect(resolveMcpServerPath()).toBe('/repo/dist-mcp/mcp/server.js');
  });

  it('redirects into app.asar.unpacked when packaged', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );

    expect(resolveMcpServerPath()).toBe(
      '/Applications/App.app/Resources/app.asar.unpacked/dist-mcp/mcp/server.js'
    );
  });

  it('never hands out a path inside the asar archive when packaged', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );

    // The whole point: /…/app.asar/… is unreadable to an external process.
    expect(resolveMcpServerPath()).not.toMatch(/app\.asar\//);
  });
});

describe('resolveMcpLaunchConfig', () => {
  beforeEach(() => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
  });

  it('uses plain node in development, with no env at all', () => {
    const config = resolveMcpLaunchConfig();

    expect(config.command).toBe('node');
    expect(config.packaged).toBe(false);
    expect(config.env).toEqual({});
  });

  it('runs the app binary as Node when packaged, and carries no database env (Story 70.5)', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );

    const config = resolveMcpLaunchConfig();

    // End users have no system Node.js; the proxy runs on the app binary.
    expect(config.command).toBe(process.execPath);
    expect(config.env).toEqual({ ELECTRON_RUN_AS_NODE: '1' });
    expect(config.packaged).toBe(true);
  });

  it('passes the agent ledger descriptor path as a launch argument, never env (Story 70.1)', () => {
    const config = resolveMcpLaunchConfig();

    expect(config.args).toEqual([
      config.serverPath,
      '--descriptor',
      paths.agentLedgerDescriptorPath,
    ]);
    expect(JSON.stringify(config.env)).not.toContain('descriptor');
  });

  it('points the proxy at the descriptor the ledger writes', () => {
    const ledger = resolveLedgerEndpoint({ userDataPath: paths.userDataPath });
    const { args } = resolveMcpLaunchConfig();
    expect(args[args.indexOf('--descriptor') + 1]).toBe(ledger.descriptorPath);
  });

  it('adds --host and --profile for a named assistant', () => {
    const config = resolveMcpLaunchConfig({
      host: 'codex-cli',
      profile: 'slim',
    });
    expect(config.args.slice(1)).toEqual([
      '--descriptor',
      paths.agentLedgerDescriptorPath,
      '--host',
      'codex-cli',
      '--profile',
      'slim',
    ]);
    expect(hostArgs('cursor')).toEqual(['--host', 'cursor']);
    expect(profileArgs('full')).toEqual(['--profile', 'full']);
  });
});

describe('buildMcpClientConfigJson', () => {
  beforeEach(() => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
  });

  it('emits a config whose command, args and env match the resolver, without --host (D4)', () => {
    const parsed = JSON.parse(buildMcpClientConfigJson());
    const resolved = resolveMcpLaunchConfig();
    const server = parsed.mcpServers[MCP_SERVER_KEY];

    expect(server.command).toBe(resolved.command);
    expect(server.args).toEqual(resolved.args);
    expect(server.env).toEqual(resolved.env);
    expect(server.args).not.toContain('--host');
  });

  it('is valid JSON a user can paste unedited', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );

    const parsed = JSON.parse(buildMcpClientConfigJson());
    const server = parsed.mcpServers[MCP_SERVER_KEY];

    expect(server.args[0]).toContain('app.asar.unpacked');
    expect(server.env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(server.env.PERSONALFLOW_DB_PATH).toBeUndefined();
    // No placeholder text left for the user to fill in.
    expect(JSON.stringify(parsed)).not.toContain('<');
  });
});

describe('named-assistant snippets (Story 70.5, D4)', () => {
  beforeEach(() => {
    mockApp.isPackaged = false;
    mockApp.getAppPath.mockReturnValue('/repo');
  });

  it('Claude Code: a claude mcp add command with --host, --profile and --descriptor', () => {
    const snippet = buildClaudeCodeSnippet();
    expect(snippet).toMatch(
      /^claude mcp add --scope user personalflow -- node /
    );
    expect(snippet).toContain('/repo/dist-mcp/mcp/server.js');
    expect(snippet).toContain(
      `--descriptor ${shellQuote(paths.agentLedgerDescriptorPath)}`
    );
    expect(snippet).toContain('--host claude-code --profile full');
    expect(snippet).not.toContain('PERSONALFLOW_');
  });

  it('Claude Code, packaged: passes ELECTRON_RUN_AS_NODE and quotes paths with spaces', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/My App.app/Contents/Resources/app.asar'
    );
    const snippet = buildClaudeCodeSnippet();
    expect(snippet).toContain('-e ELECTRON_RUN_AS_NODE=1 personalflow --');
    expect(snippet).toContain(
      "'/Applications/My App.app/Contents/Resources/app.asar.unpacked/dist-mcp/mcp/server.js'"
    );
  });

  it('Codex: a config.toml table with --host codex-cli, --profile and --descriptor', () => {
    const lines = buildCodexSnippet().split('\n');
    expect(lines[0]).toBe('[mcp_servers.personalflow]');
    expect(lines[1]).toBe('command = "node"');
    expect(lines[2]).toBe(
      `args = [${[
        '/repo/dist-mcp/mcp/server.js',
        '--descriptor',
        paths.agentLedgerDescriptorPath,
        '--host',
        'codex-cli',
        '--profile',
        'full',
      ]
        .map((arg) => JSON.stringify(arg))
        .join(', ')}]`
    );
    expect(lines).toHaveLength(3);
  });

  it('Codex, packaged: an env table with ELECTRON_RUN_AS_NODE only', () => {
    mockApp.isPackaged = true;
    mockApp.getAppPath.mockReturnValue(
      '/Applications/App.app/Resources/app.asar'
    );
    expect(buildCodexSnippet().split('\n')[3]).toBe(
      'env = { ELECTRON_RUN_AS_NODE = "1" }'
    );
  });

  it('shellQuote escapes single quotes', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(shellQuote('plain/path-1.js')).toBe('plain/path-1.js');
  });
});
