// SPDX-License-Identifier: EUPL-1.2
/**
 * Every channel a typed client in ipc/clients.ts declares, for the coverage
 * guard.
 *
 * `createIPCClient<Ops>('ns', …)` returns a Proxy that invokes
 * `ns:<method>` for any method of `Ops`. The site scan only sees methods the
 * renderer calls, so a client (or a method) whose channel main no longer
 * registers stays invisible until someone calls it. This reads the declared
 * methods from the type checker instead: no call needed.
 */
import ts from 'typescript';
import { join } from 'path';

const REPO_ROOT = join(__dirname, '../../../..');
const CLIENTS_FILE = join(REPO_ROOT, 'src/renderer/src/ipc/clients.ts');

export interface DeclaredClientChannel {
  /** e.g. `contactClient.getById` */
  site: string;
  /** e.g. `contact:getById` */
  channel: string;
}

function loadProgram(): ts.Program {
  const configPath = join(REPO_ROOT, 'tsconfig.renderer.json');
  const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, REPO_ROOT);
  return ts.createProgram([CLIENTS_FILE], { ...options, noEmit: true });
}

export function declaredClientChannels(): DeclaredClientChannel[] {
  const program = loadProgram();
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(CLIENTS_FILE);
  if (!source) throw new Error(`cannot load ${CLIENTS_FILE}`);

  const out: DeclaredClientChannel[] = [];
  for (const stmt of source.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      const init = decl.initializer;
      if (
        !ts.isIdentifier(decl.name) ||
        !init ||
        !ts.isCallExpression(init) ||
        !ts.isIdentifier(init.expression) ||
        init.expression.text !== 'createIPCClient'
      ) {
        continue;
      }
      const [nsArg] = init.arguments;
      const [typeArg] = init.typeArguments ?? [];
      if (!nsArg || !ts.isStringLiteral(nsArg) || !typeArg) {
        throw new Error(
          `${decl.name.text}: createIPCClient needs a literal namespace and a type argument for the contract guard`
        );
      }
      const ops = checker.getTypeFromTypeNode(typeArg);
      for (const prop of checker.getPropertiesOfType(ops)) {
        out.push({
          site: `${decl.name.text}.${prop.name}`,
          channel: `${nsArg.text}:${prop.name}`,
        });
      }
    }
  }
  return out;
}
