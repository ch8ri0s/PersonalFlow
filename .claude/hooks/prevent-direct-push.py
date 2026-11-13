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

# Only validate git push commands
if tool_name != "Bash" or not re.search(r"\bgit\b.*\bpush\b", command, re.DOTALL):
    sys.exit(0)


def tokenize(cmd):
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


def push_args(words):
    """Return the arguments after `push` if this simple command is `git ... push`."""
    i = 0
    # Skip leading env assignments (FOO=bar git push ...)
    while i < len(words) and re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", words[i]):
        i += 1
    if i >= len(words) or words[i].rsplit("/", 1)[-1] != "git":
        return None
    i += 1
    while i < len(words) and words[i].startswith("-"):
        i += 2 if words[i] in GIT_OPTS_WITH_VALUE else 1
    if i >= len(words) or words[i] != "push":
        return None
    return words[i + 1:]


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
try:
    current_branch = subprocess.check_output(
        ["git", "branch", "--show-current"],
        stderr=subprocess.DEVNULL,
        text=True,
        cwd=input_data.get("cwd") or None,
    ).strip()
except Exception:
    current_branch = ""

protected_targets = set()
is_force_push = False
for words in split_commands(tokenize(command)):
    args = push_args(words)
    if args is None:
        continue
    targets, force = analyze_push(args, current_branch)
    if targets:
        protected_targets |= targets
        is_force_push = is_force_push or force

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

# Allow the command
sys.exit(0)
