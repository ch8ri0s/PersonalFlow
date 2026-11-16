#!/usr/bin/env python3
import json
import os
import re
import shlex
import subprocess
import sys

# Protected branches: main (production) and dev (integration).
# Both require a PR and passing CI checks on GitHub; never push to them directly.
PROTECTED_BRANCHES = {"main", "dev"}

# Characters that make up shell operators in a compound Bash command line.
OPERATOR_CHARS = set(";&|()")
OPERATOR = re.compile(r"\|\||&&|;;|\|&|[;&|()]")

# git global options that consume the following token as their value.
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace"}

# Shells whose -c argument is itself a command line to inspect.
SHELLS = {"sh", "bash", "zsh", "dash", "ksh"}

# `git -c <key>=...` settings that can turn another subcommand into a push or
# change what a bare push sends. The guard cannot resolve these, so it asks.
SUSPECT_CONFIG = re.compile(r"^(alias\.|remote\.[^.=]+\.push|push\.)", re.IGNORECASE)

# git push options that consume the following token as their value.
PUSH_OPTS_WITH_VALUE = {"--repo", "--receive-pack", "--exec", "-o", "--push-option"}

# Words that can precede `cd` in a simple command without changing what it does.
CD_PREFIXES = {"{", "}", "!", "if", "then", "elif", "else", "do", "while", "until", "time",
               "builtin", "command"}

# A word whose value the shell computes at run time ($VAR, $(...), `...`).
DYNAMIC = re.compile(r"[$`]")

# Why an "ask" is returned when the directory of a bare push is unknown.
UNRESOLVED_DIR = (
    "could not tell which branch the push sends: the directory git runs in "
    "could not be resolved"
)

try:
    input_data = json.load(sys.stdin)
except json.JSONDecodeError as e:
    print(f"Error: Invalid JSON input: {e}", file=sys.stderr)
    sys.exit(1)

if not isinstance(input_data, dict):
    sys.exit(0)

tool_name = input_data.get("tool_name", "")
tool_input = input_data.get("tool_input", {})
command = tool_input.get("command", "") if isinstance(tool_input, dict) else ""

# Only inspect Bash commands that mention git at all. A configured alias can
# push without the word "push" appearing, so the filter cannot be narrower.
if tool_name != "Bash" or not isinstance(command, str) or not re.search(r"\bgit\b", command):
    sys.exit(0)


def tokenize(cmd):
    # shlex treats a newline as plain whitespace, which would glue two commands
    # into one; make it an explicit separator first.
    cmd = cmd.replace("\r", "").replace("\n", " ; ")
    try:
        lexer = shlex.shlex(cmd, posix=True, punctuation_chars=";&|()")
        lexer.whitespace_split = True
        return list(lexer)
    except ValueError:
        # Unbalanced quotes: fall back to a plain whitespace split.
        return cmd.split()


ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def base(word):
    return word.rsplit("/", 1)[-1]


def resolve_dir(cur, arg):
    """Return the absolute directory `arg` names relative to `cur`, or None
    when it cannot be known statically or does not exist."""
    if not arg or arg == "-" or DYNAMIC.search(arg):
        return None
    if arg.startswith("~"):
        arg = os.path.expanduser(arg)
        if arg.startswith("~"):
            return None
    if not os.path.isabs(arg):
        if cur is None:
            return None
        arg = os.path.join(cur, arg)
    # Logical resolution, as the shell's cd does by default.
    path = os.path.normpath(arg)
    return path if os.path.isdir(path) else None


def cd_target(cur, args):
    args = list(args)
    while args and re.fullmatch(r"-[LPe@]+", args[0]):
        args.pop(0)
    if args and args[0] == "--":
        args.pop(0)
    return resolve_dir(cur, args[0] if args else "~")


NOT_CD = object()


def change_dir(words, cur, pushed):
    """Return (new_dir, new_pushd_stack) if this simple command changes the
    shell's directory, else NOT_CD. new_dir is None when it cannot be known."""
    k = 0
    while k < len(words) and (words[k] in CD_PREFIXES or ASSIGNMENT.match(words[k])):
        k += 1
    if k >= len(words):
        return NOT_CD
    head, args = words[k], words[k + 1:]
    if head == "cd":
        return cd_target(cur, args), pushed
    if head == "pushd":
        if not args:
            # Swap the top two directories.
            return (pushed[-1], pushed[:-1] + [cur]) if pushed else (None, [])
        if re.fullmatch(r"[+-]\d+", args[0]):
            return None, []
        return cd_target(cur, args), pushed + [cur]
    if head == "popd":
        return (pushed[-1], pushed[:-1]) if pushed else (None, [])
    if head == "eval" and re.search(r"\b(cd|pushd|popd)\b", " ".join(args)):
        # eval runs in this shell, so a cd inside it sticks; don't guess where.
        return None, []
    return NOT_CD


def simple_commands(command_line, start):
    """Yield (words, cwd) for each simple command in order, where cwd is the
    directory it runs in (None when unknown). Tracks cd/pushd/popd from
    `start`; a cd inside ( ... ), a pipeline or a background job does not
    leak to the commands after it."""
    seq = []
    words = []
    for token in tokenize(command_line):
        if token and set(token) <= OPERATOR_CHARS:
            if words:
                seq.append(words)
                words = []
            seq.extend(OPERATOR.findall(token))
        else:
            words.append(token)
    if words:
        seq.append(words)

    cur, pushed, saved = start, [], []
    for n, item in enumerate(seq):
        if isinstance(item, str):
            if item == "(":
                saved.append((cur, pushed))
            elif item == ")" and saved:
                cur, pushed = saved.pop()
            continue
        before = seq[n - 1] if n else None
        after = seq[n + 1] if n + 1 < len(seq) else None
        isolated = before in ("|", "|&") or after in ("|", "|&", "&")
        yield item, cur
        changed = change_dir(item, cur, pushed)
        if changed is not NOT_CD and not isolated:
            cur, pushed = changed


def git_cmd(ctx, *args):
    here, opts = ctx
    return subprocess.run(
        ["git", *opts, *args], cwd=here, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, text=True, timeout=2,
    )


def alias_value(name, ctx):
    """Return the raw value of a configured git alias, or None."""
    try:
        return git_cmd(ctx, "config", "--get", f"alias.{name}").stdout.strip() or None
    except Exception:
        return None


_branch_cache = {}


def branch_of(ctx):
    """Return (known, branch) for the repository git would use in ctx.
    known is False when the directory cannot be resolved or is not a checkout.
    One git call per distinct context."""
    here, opts = ctx
    if here is None or any(DYNAMIC.search(o) for o in opts):
        return False, ""
    if ctx not in _branch_cache:
        try:
            result = git_cmd(ctx, "branch", "--show-current")
            _branch_cache[ctx] = (result.returncode == 0, result.stdout.strip())
        except Exception:
            _branch_cache[ctx] = (False, "")
    return _branch_cache[ctx]


# Environment assignments that redirect git to other config or another repo.
SUSPECT_ENV = re.compile(r"^(GIT_CONFIG[A-Z_]*|GIT_DIR|GIT_WORK_TREE)=")


def find_pushes(command_line, start, depth=0):
    """Yield ("push", args, ctx) for each `git push`, where ctx is
    (directory, git options) git runs with, or ("suspect", why, None) when a
    command could push in a way this guard cannot resolve."""
    if depth > 4:
        yield ("suspect", "deeply nested command", None)
        return
    for words, cwd in simple_commands(command_line, start):
        heads = [base(w) for w in words]
        # sh -c '<command line>' / eval '<command line>': inspect the payload,
        # starting from the directory in effect here.
        for k, head in enumerate(heads):
            if head == "eval":
                yield from find_pushes(" ".join(words[k + 1:]), cwd, depth + 1)
            elif head in SHELLS:
                rest = words[k + 1:]
                for j, w in enumerate(rest[:-1]):
                    if w.startswith("-") and not w.startswith("--") and "c" in w:
                        yield from find_pushes(rest[j + 1], cwd, depth + 1)
        # Find git wherever it sits in the simple command, so wrappers
        # (env, timeout 30, sudo -u x), shell keywords (then, do, {, !) and
        # anything else in front of it cannot hide it.
        if "git" not in heads:
            continue
        g = heads.index("git")
        if any(SUSPECT_ENV.match(w) for w in words[:g]):
            yield ("suspect", "GIT_CONFIG/GIT_DIR override", None)
        here, opts = cwd, []
        i = g + 1
        while i < len(words) and words[i].startswith("-"):
            opt = words[i]
            value = words[i + 1] if i + 1 < len(words) else None
            if opt.startswith("--config-env"):
                yield ("suspect", "git --config-env", None)
            if opt == "-c" and value is not None and SUSPECT_CONFIG.match(value):
                yield ("suspect", f"git -c {value.split('=', 1)[0]}", None)
            if opt == "-C" and value is not None and value != "":
                # Each -C is relative to the previous one.
                here = resolve_dir(here, value)
            elif opt in ("--git-dir", "--work-tree") and value is not None:
                opts.append(f"{opt}={os.path.expanduser(value)}")
            elif opt.startswith(("--git-dir=", "--work-tree=")):
                opts.append(opt)
            i += 2 if opt in GIT_OPTS_WITH_VALUE or opt == "--config-env" else 1
        if i >= len(words):
            continue
        ctx = (here, tuple(opts))
        lookup_ctx = ctx if here is not None else (start, tuple(opts))
        sub, rest = words[i], words[i + 1:]
        # Resolve aliases, following chains a few levels.
        for _ in range(4):
            if sub == "push":
                break
            value = alias_value(sub, lookup_ctx)
            if value is None:
                break
            if value.startswith("!"):
                # Shell alias: its body is a command line of its own.
                yield from find_pushes(value[1:] + " " + " ".join(rest), here, depth + 1)
                sub = None
                break
            try:
                expansion = shlex.split(value)
            except ValueError:
                yield ("suspect", f"alias {sub}", None)
                sub = None
                break
            while expansion and expansion[0].startswith("-"):
                expansion = expansion[2:] if expansion[0] in GIT_OPTS_WITH_VALUE else expansion[1:]
            if not expansion:
                sub = None
                break
            sub, rest = expansion[0], expansion[1:] + rest
        if sub == "push":
            yield ("push", rest, ctx)


def normalize_ref(ref):
    ref = ref.lstrip("+")
    for prefix in ("refs/heads/", "heads/"):
        if ref.startswith(prefix):
            return ref[len(prefix):]
    return ref


def analyze_push(args, branch):
    """Return (protected_targets, is_force, unresolved) for one `git push`.
    branch() gives (known, name) for the directory git runs in; it is only
    called when the push depends on the current branch, and unresolved is
    True when it did and the branch could not be known."""
    positionals = []
    is_force = False
    push_all = False
    unresolved = False
    i = 0
    while i < len(args):
        arg = args[i]
        if arg == "--":
            positionals.extend(args[i + 1:])
            break
        if arg.startswith("--"):
            name = arg.split("=", 1)[0]
            if name in ("--force", "--force-with-lease", "--force-if-includes"):
                is_force = True
            elif name in ("--all", "--mirror", "--branches"):
                push_all = True
            if name in PUSH_OPTS_WITH_VALUE and "=" not in arg:
                i += 1
        elif arg.startswith("-") and len(arg) > 1:
            if "f" in arg[1:]:
                is_force = True
            if arg in PUSH_OPTS_WITH_VALUE:
                i += 1
        else:
            positionals.append(arg)
        i += 1

    def current():
        nonlocal unresolved
        known, name = branch()
        if not known:
            unresolved = True
        return name

    refspecs = positionals[1:]  # positionals[0] is the remote
    targets = set()
    if not refspecs:
        # Bare `git push` / `git push origin` pushes the current branch
        # (or every branch with --all / --mirror).
        if push_all:
            targets |= PROTECTED_BRANCHES
        else:
            targets.add(current())
    for spec in refspecs:
        if spec.startswith("+"):
            is_force = True
        dst = spec.split(":", 1)[1] if ":" in spec else spec
        dst = normalize_ref(dst)
        if dst in ("HEAD", "@") or dst == "":
            # `git push origin HEAD` targets the current branch.
            # (an empty dst only arises from `src:` which git rejects anyway)
            dst = current()
        targets.add(dst)
    return targets & PROTECTED_BRANCHES, is_force, unresolved


# The session's working directory; the starting point for any cd in the command.
session_cwd = input_data.get("cwd")
if isinstance(session_cwd, str) and session_cwd:
    start_dir = resolve_dir(None, session_cwd)
else:
    try:
        start_dir = os.getcwd()
    except Exception:
        start_dir = None

protected_targets = set()
is_force_push = False
suspects = []
deny_ctx = None
try:
    for kind, payload, ctx in find_pushes(command, start_dir):
        if kind == "suspect":
            suspects.append(payload)
            continue
        targets, force, unresolved = analyze_push(payload, lambda: branch_of(ctx))
        if unresolved:
            suspects.append(UNRESOLVED_DIR)
        if targets:
            protected_targets |= targets
            is_force_push = is_force_push or force
            deny_ctx = deny_ctx or ctx
except Exception:
    # A parser bug must never block every Bash call, so most commands fail
    # open. One that names both git and push is the case this guard exists
    # for: ask the human rather than wave it through.
    if re.search(r"\bpush\b", command):
        suspects.append("command the guard could not parse")
    else:
        sys.exit(0)

current_branch = "unknown"
if deny_ctx is not None:
    try:
        known, name = branch_of(deny_ctx)
        if known:
            current_branch = name or "(detached HEAD)"
    except Exception:
        pass

# Block any push (including force push) to main/dev
if protected_targets:
    target_list = ", ".join(sorted(protected_targets))
    if is_force_push:
        reason = f"""🚨 FORCE PUSH to main/dev is STRICTLY FORBIDDEN!

Force pushing to protected branches can destroy commit history for the entire team.

Protected branches:
  - main (production)
  - dev (integration)

Push target: {target_list}
Current branch: {current_branch}

💡 Use feature/release/hotfix branches instead."""
    else:
        reason = f"""❌ Direct push to main/dev is not allowed!

Both branches are protected on GitHub: a pull request is required and the
required CI checks must pass.

Protected branches:
  - main (production)
  - dev (integration)

Git Flow workflow:
  1. Create a feature branch:
     /feature <name>

  2. Make your changes and commit

  3. Push the branch and open a pull request into dev:
     /finish

  4. A human reviews and merges the PR once checks pass
     (never merge your own PR, never use gh pr merge --admin)

For releases:
  /release <version> → /finish (PR into main) → tag → back-merge PR into dev

For hotfixes:
  /hotfix <name> → /finish (PR into main) → tag → back-merge PR into dev

Push target: {target_list}
Current branch: {current_branch}

💡 Use feature/release/hotfix branches instead of pushing directly to main/dev."""

    output = {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": reason
        }
    }
    print(json.dumps(output))
    sys.exit(0)

if suspects:
    # Not provably a push to a protected branch, but the config override can
    # hide one. Hand the decision to the human instead of guessing.
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "ask",
            "permissionDecisionReason": (
                "The push guard cannot tell where this git command pushes ("
                + ", ".join(sorted(set(suspects)))
                + "). "
                "main and dev must only change through a pull request."
            ),
        }
    }))
    sys.exit(0)

# Allow the command
sys.exit(0)
