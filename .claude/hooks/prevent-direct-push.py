#!/usr/bin/env python3
import json
import re
import shlex
import subprocess
import sys

# Protected branches: main (production) and dev (integration).
# Both require a PR and passing CI checks on GitHub; never push to them directly.
PROTECTED_BRANCHES = {"main", "dev"}

# Shell operators that separate commands in a compound Bash command line.
SHELL_SEPARATORS = {"&&", "||", ";", "|", "&", "\n", "(", ")"}

# git global options that consume the following token as their value.
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace"}

# Commands that run another command; the real command follows them.
WRAPPERS = {"env", "command", "builtin", "exec", "time", "nohup", "sudo", "nice", "xargs"}

# Shells whose -c argument is itself a command line to inspect.
SHELLS = {"sh", "bash", "zsh", "dash", "ksh"}

# `git -c <key>=...` settings that can turn another subcommand into a push or
# change what a bare push sends. The guard cannot resolve these, so it asks.
SUSPECT_CONFIG = re.compile(r"^(alias\.|remote\.[^.=]+\.push|push\.)", re.IGNORECASE)

# git push options that consume the following token as their value.
PUSH_OPTS_WITH_VALUE = {"--repo", "--receive-pack", "--exec", "-o", "--push-option"}

try:
    input_data = json.load(sys.stdin)
except json.JSONDecodeError as e:
    print(f"Error: Invalid JSON input: {e}", file=sys.stderr)
    sys.exit(1)

tool_name = input_data.get("tool_name", "")
tool_input = input_data.get("tool_input", {})
command = tool_input.get("command", "")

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


def split_commands(tokens):
    current = []
    for token in tokens:
        if token in SHELL_SEPARATORS or set(token) <= set(";&|()"):
            if current:
                yield current
            current = []
        else:
            current.append(token)
    if current:
        yield current


ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def base(word):
    return word.rsplit("/", 1)[-1]


def alias_expansion(name, cwd):
    """Return the words a configured git alias expands to, or None."""
    try:
        value = subprocess.check_output(
            ["git", "config", "--get", f"alias.{name}"],
            stderr=subprocess.DEVNULL, text=True, cwd=cwd, timeout=2,
        ).strip()
    except Exception:
        return None
    if not value or value.startswith("!"):
        return None
    try:
        return shlex.split(value)
    except ValueError:
        return None


def find_pushes(command_line, cwd, depth=0):
    """Yield ("push", args) for each `git push`, or ("suspect", why) when a
    command could push in a way this guard cannot resolve."""
    if depth > 3:
        return
    for words in split_commands(tokenize(command_line)):
        i = 0
        # Skip env assignments and wrapper commands (env FOO=1 nohup git push ...)
        while i < len(words) and (
            ASSIGNMENT.match(words[i])
            or base(words[i]) in WRAPPERS
            or (i > 0 and base(words[i - 1]) in WRAPPERS and words[i].startswith("-"))
        ):
            i += 1
        if i >= len(words):
            continue
        head = base(words[i])
        if head in SHELLS or head == "eval":
            # sh -c '<command line>' / eval '<command line>': inspect the payload.
            rest = words[i + 1:]
            if head == "eval":
                payloads = [" ".join(rest)] if rest else []
            else:
                payloads = [rest[k + 1] for k, w in enumerate(rest[:-1])
                            if w.startswith("-") and not w.startswith("--") and "c" in w]
            for payload in payloads:
                yield from find_pushes(payload, cwd, depth + 1)
            continue
        if head != "git":
            continue
        i += 1
        while i < len(words) and words[i].startswith("-"):
            if words[i] == "-c" and i + 1 < len(words) and SUSPECT_CONFIG.match(words[i + 1]):
                yield ("suspect", f"git -c {words[i + 1].split('=', 1)[0]}")
            i += 2 if words[i] in GIT_OPTS_WITH_VALUE else 1
        if i >= len(words):
            continue
        if words[i] == "push":
            yield ("push", words[i + 1:])
            continue
        expansion = alias_expansion(words[i], cwd)
        if expansion and expansion[0] == "push":
            yield ("push", expansion[1:] + words[i + 1:])


def normalize_ref(ref):
    ref = ref.lstrip("+")
    for prefix in ("refs/heads/", "heads/"):
        if ref.startswith(prefix):
            return ref[len(prefix):]
    return ref


def analyze_push(args, current_branch):
    """Return (protected_targets, is_force) for one `git push` invocation."""
    positionals = []
    is_force = False
    push_all = False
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

    refspecs = positionals[1:]  # positionals[0] is the remote
    targets = set()
    if not refspecs:
        # Bare `git push` / `git push origin` pushes the current branch
        # (or every branch with --all / --mirror).
        if push_all:
            targets |= PROTECTED_BRANCHES
        elif current_branch:
            targets.add(current_branch)
    for spec in refspecs:
        if spec.startswith("+"):
            is_force = True
        dst = spec.split(":", 1)[1] if ":" in spec else spec
        dst = normalize_ref(dst)
        if dst in ("HEAD", "@") or dst == "":
            # `git push origin HEAD` targets the current branch.
            # (an empty dst only arises from `src:` which git rejects anyway)
            dst = current_branch
        targets.add(dst)
    return targets & PROTECTED_BRANCHES, is_force


# Get current branch (in the session's working directory when provided)
session_cwd = input_data.get("cwd") or None
try:
    current_branch = subprocess.check_output(
        ["git", "branch", "--show-current"],
        stderr=subprocess.DEVNULL,
        text=True,
        cwd=session_cwd,
        timeout=2,
    ).strip()
except Exception:
    current_branch = ""

protected_targets = set()
is_force_push = False
suspects = []
try:
    for kind, payload in find_pushes(command, session_cwd):
        if kind == "suspect":
            suspects.append(payload)
            continue
        targets, force = analyze_push(payload, current_branch)
        if targets:
            protected_targets |= targets
            is_force_push = is_force_push or force
except Exception:
    # Fail open: a parser bug must never block every Bash call.
    sys.exit(0)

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
                "This git command overrides alias or push configuration ("
                + ", ".join(sorted(set(suspects)))
                + "), so the push guard cannot tell where it pushes. "
                "main and dev must only change through a pull request."
            ),
        }
    }))
    sys.exit(0)

# Allow the command
sys.exit(0)
