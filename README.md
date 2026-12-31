# PersonalFLOW

[![License: EUPL-1.2](https://img.shields.io/badge/license-EUPL--1.2-blue.svg)](LICENSE)

A private contact graph for Mac and Windows. Import your contacts, merge
duplicates and see how people and organisations connect, all on your machine.

PersonalFLOW is free and open source, and in active development: keep a backup of
your contacts.

Website: [personalflow.ai/crm](https://www.personalflow.ai/crm)

## Features

- **Bring your contacts**: sync Apple Contacts on a Mac, or import a CSV or
  vCard file on Mac and Windows. File imports show a preview first.
- **Graph view**: explore how people and organisations are connected.
- **Duplicate detection**: find the same person entered twice, even with
  different spellings, and merge the records, with undo.
- **Works with your AI assistant**: a built-in local
  [MCP](https://modelcontextprotocol.io) server lets Claude Desktop, Cursor and
  other assistants query your contacts. It is off until you turn it on.
- **Local AI**: ask questions about your contacts with a model running on your
  own computer through [Ollama](https://ollama.com).
- **English and French** interface.

## Privacy

- Your contacts are stored in a database on your computer. There is no
  PersonalFLOW account and no PersonalFLOW server holding your data.
- The database is encrypted with AES-256.
- If you connect an AI assistant, whatever it looks up becomes part of its
  conversation and is handled under that provider's terms.

To report a security problem, follow [SECURITY.md](SECURITY.md).

## Download

Get the installer from the
[latest release](https://github.com/ch8ri0s/PersonalFlow/releases/latest):

- **macOS** (Apple Silicon): the `.dmg` file
- **Windows** (x64): the `.exe` installer

## Connect an AI assistant (MCP)

The assistant talks to a server on your machine, which reads the local
database. **Access is off by default.** Turn it on in **Settings →
Integrations → AI Agent Access**, where you also choose what assistants may do.

That screen shows a ready-to-paste `mcp.json` snippet for your install. Copy it
rather than writing one by hand, because it differs between the two cases:

- **Installed app**: runs the app's own binary, so Node.js is not needed.
- **Source checkout**: runs `node` on `dist-mcp/mcp/server.js`. Build it first
  with `npm run build:mcp`.

## Command Line (`pflow`)

A CLI over the same local database, useful for scripting and for agents that
prefer a shell to MCP.

```bash
npm run build:cli && npm link   # from a source checkout

pflow status                    # database + service health
pflow search        --data '{"query":"acme"}'
pflow create-contact --data '{"first_name":"Ada","last_name":"Lovelace"}'
pflow add-note      --data '{"contact_id":"…","content":"met at conf"}'
pflow network       --data '{"contact_id":"…"}'
```

Every command accepts input as `--data '<json>'`, on stdin, or as flags, and
returns JSON on stdout so results pipe cleanly into other tools.

## Development

You need Git and Node.js 22 (see `.nvmrc`), on macOS or Windows.

```bash
git clone https://github.com/ch8ri0s/PersonalFlow.git
cd PersonalFlow
npm ci
npm run dev                # start the app with hot reload
```

Common commands:

```bash
npm test                   # unit and integration tests (Vitest)
npm run test:e2e           # end-to-end tests (Playwright)
npm run typecheck
npm run lint
npm run build:mac          # build the macOS installer
npm run build:win          # build the Windows installer
```

`package.json` lists every script and the version of each dependency.

### How it is built

PersonalFLOW is an Electron app with a React and TypeScript interface and a
SQLite database. Everything is stored as a knowledge graph of entities,
relations and observations.

```
src/
├── electron/       # main process and IPC handlers
├── renderer/       # React interface
├── services/kg/    # knowledge graph services
├── repositories/   # database access
├── database/       # migrations
├── mcp/            # MCP server
└── plugins/        # contact sources
```

Start with the [development guide](docs/development-guide.md) and the
[documentation index](docs/index.md).

### Native modules

The encrypted SQLite driver (`better-sqlite3-multiple-ciphers`) ships prebuilt
Node-API binaries that load under both Node.js and Electron, so nothing is
rebuilt after `npm ci`, before tests, or before `npm run dev`. `npm start` and
`npm run dev` first run `scripts/verify-native-modules.cjs`, which checks that
the driver loads on this machine.

### Database migrations

```bash
npm run migration:create <name>   # create a file in src/database/migrations/
npm run migration:pending         # list pending migrations
npm run migration:up              # run them
npm run migration:down            # revert the last one
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the
development setup, the checks to run and the branch model (pull requests go to
`dev`). Every commit must be signed off (`git commit -s`) under the
[Developer Certificate of Origin](https://developercertificate.org/).

This project follows a [Code of Conduct](CODE_OF_CONDUCT.md). Report security
problems privately, as described in [SECURITY.md](SECURITY.md).

## Support

Report bugs and ask questions in
[GitHub Issues](https://github.com/ch8ri0s/PersonalFlow/issues).

## License

Copyright (c) 2024-2026 PersonalFLOW

Licensed under the [European Union Public Licence v. 1.2](LICENSE) (EUPL-1.2).
