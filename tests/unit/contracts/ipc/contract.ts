// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC contract case model and checker.
 *
 * A case calls the REAL renderer-facing function (a typed client from
 * `src/renderer/src/ipc/clients.ts`, or the `window.kg` function a call site
 * uses) with arguments shaped like the call site's, then checks what the
 * REAL preload handed to `ipcRenderer.invoke`:
 *
 *  1. channel — the invoked channel is the one the case names, and main
 *     registered a handler for it;
 *  2. sentinel tracing — every string leaf of the arguments reaches the
 *     payload. Catches a preload reading `params.fooBar` when the client sent
 *     `foo_bar` (PR #1169: two-record merge, `merge:get-history` filter);
 *  3. schema — the payload passes the handler's real Zod schema, AND the
 *     schema stripped no key the payload carried. Zod objects drop unknown
 *     keys silently, so a camelCase key against a snake_case schema with
 *     optional fields "passes" while losing the value;
 *  4. factory verdict — the real factory wrapper does not answer
 *     VALIDATION_ERROR / FORBIDDEN (whitelist) for the payload;
 *  5. envelope — the wrapper's answer is a ServiceResult (`success` boolean)
 *     and the renderer function surfaces it without throwing.
 */
import type { Mock } from 'vitest';
import type { ZodType } from 'zod';
import { invokeLog, mainHandlers } from './electronMock';
import type { RegisteredChannel } from './harness';

export interface ContractCase {
  /** Channel the call must reach. */
  channel: string;
  /** Short label when one channel has several cases. */
  label?: string;
  /**
   * Renderer entry the case drives, e.g. `mergeDirectClient.execute` or
   * `kg.chat.extract` for a call site that uses `window.kg` directly. The
   * coverage guard matches this against the static renderer call-site scan.
   */
  site: string;
  /**
   * Further sites the same call covers — a thin wrapper and the `window.kg`
   * function it forwards to (`chatClient.extract` → `kg.chat.extract`).
   */
  alsoSites?: string[];
  /** Call site(s) whose argument shape the case copies (`path:line`). */
  source?: string;
  /** Drives the real renderer-facing function. */
  call: () => Promise<unknown>;
  /** Arguments whose traceable leaves (see stringLeaves) must reach the payload. */
  args?: unknown[];
  /**
   * String leaves (or `key:<name>` for boolean keys) that legitimately do not
   * reach the payload, and why.
   */
  untraced?: Record<string, string>;
  /** Payload keys the schema strips on purpose, and why (`a.b` paths). */
  allowStripped?: Record<string, string>;
  /**
   * A real, unfixed mismatch: the case is kept failing (`it.fails`) with
   * this explanation and listed in the PR as a product bug.
   */
  knownMismatch?: string;
  /**
   * Required with knownMismatch: a substring of the problem that reproduces
   * it. If it stops appearing, the it.fails case reports as passing — so an
   * unrelated harness breakage can't keep a known mismatch "failing".
   */
  reproduces?: string;
  /**
   * The exact VALIDATION_ERROR message a handler gives when the payload's
   * ids are absent from stub storage ("Unknown view"). Only that message is
   * tolerated; any other VALIDATION_ERROR still fails the case.
   */
  businessRefusal?: string;
  /**
   * Response-shape check. `serviceReturns` makes one stub service method
   * (dotted path from the services root) answer once with the real service
   * shape, so the handler's real envelope reaches the renderer client.
   * `rendererReads` then mirrors the call site's read of the client result
   * and returns a problem per value the call site would not find.
   */
  serviceReturns?: { path: string; value: unknown };
  rendererReads?: (rendererResult: unknown) => string[];
}

export interface CaseOutcome {
  channel: string;
  payload: unknown;
  response: unknown;
  rendererResult: unknown;
  problems: string[];
}

/**
 * Collect traceable leaves (keys excluded): strings, plus non-integer numbers
 * (thresholds such as 0.6 are distinctive; small integers collide with
 * defaults like `limit: 50`). Numbers are stringified for comparison.
 */
export function stringLeaves(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'number' && !Number.isInteger(value)) {
    out.push(String(value));
  } else if (Array.isArray(value)) value.forEach((v) => stringLeaves(v, out));
  else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => stringLeaves(v, out));
  }
  return out;
}

/**
 * Keys whose value is a boolean. Booleans can't be traced by value (`true`
 * is everywhere), so a dropped flag is caught by its key name instead.
 */
export function booleanKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => booleanKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'boolean') out.push(key);
      else booleanKeys(v, out);
    }
  }
  return out;
}

function allKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      out.add(key);
      allKeys(v, out);
    }
  }
  return out;
}

const snake = (key: string) =>
  key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Keys present (value !== undefined) in `sent` but absent in `parsed`. */
export function strippedKeys(
  sent: unknown,
  parsed: unknown,
  path = ''
): string[] {
  if (Array.isArray(sent) && Array.isArray(parsed)) {
    return sent.flatMap((v, i) => strippedKeys(v, parsed[i], `${path}[${i}]`));
  }
  if (
    !sent ||
    typeof sent !== 'object' ||
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(sent)
  ) {
    return [];
  }
  const out: string[] = [];
  for (const [key, value] of Object.entries(sent)) {
    if (value === undefined) continue;
    const child = path ? `${path}.${key}` : key;
    if (!(key in (parsed as Record<string, unknown>))) out.push(child);
    else
      out.push(
        ...strippedKeys(value, (parsed as Record<string, unknown>)[key], child)
      );
  }
  return out;
}

function validate(schema: ZodType, payload: unknown, kase: ContractCase) {
  const problems: string[] = [];
  // The factory normalises a missing payload to {} before validating.
  const normalised = payload ?? {};
  const parsed = schema.safeParse(normalised);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    problems.push(`schema rejects payload — ${issues}`);
    return problems;
  }
  const stripped = strippedKeys(normalised, parsed.data).filter(
    // Allowlist keys name array elements as `[]` (`mappings[].confidence`).
    (k) => !kase.allowStripped?.[k.replace(/\[\d+\]/g, '[]')]
  );
  if (stripped.length > 0) {
    problems.push(
      `schema silently strips payload keys (value never reaches the handler): ${stripped.join(', ')}`
    );
  }
  return problems;
}

/** Run one case against a booted registry. */
export async function runCase(
  kase: ContractCase,
  registry: Map<string, RegisteredChannel>,
  services?: unknown
): Promise<CaseOutcome> {
  const problems: string[] = [];
  const start = invokeLog.length;
  const serviceStub = kase.serviceReturns
    ? (kase.serviceReturns.path
        .split('.')
        .reduce<any>((node, key) => node?.[key], services) as Mock | undefined)
    : undefined;
  const callsBefore = serviceStub?.mock.calls.length ?? 0;
  if (kase.serviceReturns) {
    if (!serviceStub)
      problems.push(`no stub service at '${kase.serviceReturns.path}'`);
    else serviceStub.mockResolvedValueOnce(kase.serviceReturns.value);
  }
  let rendererResult: unknown;
  try {
    rendererResult = await kase.call();
  } catch (error) {
    problems.push(
      `renderer call threw: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const invokes = invokeLog.slice(start);
  const hit = invokes.find((i) => i.channel === kase.channel);
  if (!hit) {
    problems.push(
      `expected invoke on '${kase.channel}', saw [${invokes.map((i) => i.channel).join(', ') || 'nothing'}]`
    );
    return {
      channel: kase.channel,
      payload: undefined,
      response: undefined,
      rendererResult,
      problems,
    };
  }
  const payload = hit.args[0];
  if (hit.args.length > 1) {
    problems.push(
      `preload passed ${hit.args.length} invoke arguments; factory handlers read only the first`
    );
  }

  // 1. channel registered
  const registered = registry.get(kase.channel);
  if (!registered || !mainHandlers.has(kase.channel)) {
    problems.push(
      `channel '${kase.channel}' has no registered ipcMain handler`
    );
  }

  // 2. sentinel tracing
  const reached = new Set(stringLeaves(payload));
  for (const leaf of stringLeaves(kase.args ?? [])) {
    if (!reached.has(leaf) && !kase.untraced?.[leaf]) {
      problems.push(`argument value '${leaf}' never reaches the IPC payload`);
    }
  }

  const payloadKeys = new Set([...allKeys(payload)].map(snake));
  for (const key of booleanKeys(kase.args ?? [])) {
    if (!payloadKeys.has(snake(key)) && !kase.untraced?.[`key:${key}`]) {
      problems.push(`boolean argument '${key}' never reaches the IPC payload`);
    }
  }

  // 3. schema + stripped keys
  if (registered?.schema) {
    problems.push(...validate(registered.schema, payload, kase));
  }

  // 4 + 5. factory verdict and envelope, from the wrapper's real answer
  let response: unknown;
  if (mainHandlers.has(kase.channel)) {
    try {
      response = await hit.response;
    } catch (error) {
      problems.push(
        `main wrapper threw: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    // FORBIDDEN (user whitelist) and VALIDATION_ERROR are contract signals.
    // The one exception is a case-declared business refusal: a handler that
    // looks the payload's ids up in (stub) storage and answers "Unknown view"
    // — the payload passed the schema, the data just doesn't exist here.
    const { code, error: message } =
      (response as { code?: string; error?: string } | undefined) ?? {};
    const declaredRefusal =
      code === 'VALIDATION_ERROR' &&
      kase.businessRefusal !== undefined &&
      String(message) === kase.businessRefusal;
    const wrapperRejected =
      (code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') && !declaredRefusal;
    if (wrapperRejected) {
      problems.push(
        `factory answered ${code}: ${(response as { error?: string }).error}`
      );
    }
    if (
      registered?.schema &&
      (!response ||
        typeof response !== 'object' ||
        typeof (response as { success?: unknown }).success !== 'boolean')
    ) {
      problems.push('main answered without a ServiceResult envelope');
    }
  }
  if (serviceStub && serviceStub.mock.calls.length === callsBefore) {
    problems.push(
      `handler never called '${kase.serviceReturns!.path}', so its shape was not checked`
    );
  }
  if (kase.rendererReads) problems.push(...kase.rendererReads(rendererResult));
  return { channel: kase.channel, payload, response, rendererResult, problems };
}

type CaseSpec = Omit<ContractCase, 'call' | 'args'>;

/**
 * A case driving a typed client method. Passing the method itself (clients
 * are Proxies, so a detached method works) lets TypeScript check the
 * arguments against the client's Operations interface — the same type the
 * call site compiles against.
 */
export function viaClient<F extends (...args: any[]) => Promise<unknown>>(
  spec: CaseSpec,
  method: F,
  ...args: Parameters<F>
): ContractCase {
  return { ...spec, args, call: () => method(...args) };
}

/** A case driving a `window.kg` function by path, e.g. `chat.extract`. */
export function viaKg(
  spec: CaseSpec,
  path: string,
  ...args: unknown[]
): ContractCase {
  return {
    ...spec,
    // `kg.invoke(channel, payload)`: the channel is not payload.
    args: path === 'invoke' || path === 'query' ? args.slice(1) : args,
    call: () => {
      const parts = path.split('.');
      let owner: any = (globalThis as any).window.kg;
      for (const part of parts.slice(0, -1)) owner = owner[part];
      return owner[parts[parts.length - 1]](...args);
    },
  };
}
