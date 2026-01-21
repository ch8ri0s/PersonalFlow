#!/usr/bin/env python3
"""
Stop Event Hook: Error Handling Self-Check

Analyzes files edited during the conversation and provides gentle reminders
about error handling patterns, repository usage, and best practices.

This hook runs AFTER Claude finishes responding and is non-blocking - it just
keeps Claude aware of PersonalFlow's error handling standards without being annoying.
"""

import json
import sys
import os
import re
from typing import Dict, List, Set, Optional
from pathlib import Path


# Risky patterns to check for
RISKY_PATTERNS = {
    "async_without_try": {
        "pattern": r'async\s+(?:function\s+\w+|[\w]+\s*\([^)]*\)\s*(?::\s*Promise<[^>]+>)?\s*{)',
        "check": r'try\s*{',
        "description": "Async function without try-catch block",
        "severity": "high",
        "reminder": "Did you add error handling for async operations?"
    },
    "database_query": {
        "pattern": r'(?:this\.db\.prepare|db\.prepare|entityRepo\.|relationRepo\.)',
        "check": None,  # Always remind for database operations
        "description": "Database operation detected",
        "severity": "high",
        "reminder": "Are database operations using the repository pattern? Is there error handling?"
    },
    "ipc_handler": {
        "pattern": r'ipcMain\.handle\(',
        "check": r'try\s*{',
        "description": "IPC handler without error handling",
        "severity": "high",
        "reminder": "Did you wrap the IPC handler in try-catch and return structured error responses?"
    },
    "service_method": {
        "pattern": r'(?:async\s+)?(?:create|update|delete|get|find)\w*\s*\([^)]*\)\s*(?::\s*Promise<[^>]+>)?\s*{',
        "check": r'(?:throw new \w+Error|try\s*{)',
        "description": "Service method without typed errors",
        "severity": "medium",
        "reminder": "Are you throwing typed errors (EntityNotFoundError, ValidationError, etc.)?"
    },
    "fetch_or_api": {
        "pattern": r'(?:await\s+)?(?:fetch\(|axios\.|api\.)',
        "check": r'(?:try\s*{|\.catch\()',
        "description": "Network request without error handling",
        "severity": "medium",
        "reminder": "Did you handle network errors and timeouts?"
    },
    "json_parse": {
        "pattern": r'JSON\.parse\(',
        "check": r'try\s*{',
        "description": "JSON.parse without try-catch",
        "severity": "low",
        "reminder": "JSON.parse can throw - did you add error handling?"
    }
}

# Repository pattern checks
REPOSITORY_PATTERNS = {
    "direct_db_access": {
        "pattern": r'(?:db\.prepare|database\.prepare)(?!.*(?:Repository|Repo))',
        "description": "Direct database access instead of repository",
        "severity": "high",
        "reminder": "Use EntityRepository or RelationRepository instead of direct database access"
    },
    "missing_repo_import": {
        "pattern": r'(?:entityRepo\.|relationRepo\.)',
        "check": r'import.*(?:EntityRepository|RelationRepository)',
        "description": "Repository usage without import",
        "severity": "medium",
        "reminder": "Did you import the repository class?"
    }
}

# Error handling best practices
ERROR_HANDLING_PATTERNS = {
    "generic_catch": {
        "pattern": r'catch\s*\(\s*(?:error|e|err)\s*\)\s*{(?!\s*(?:if|switch|console\.error|logger\.))',
        "description": "Generic catch block without error inspection",
        "severity": "low",
        "reminder": "Consider inspecting error types (instanceof) for better error handling"
    },
    "missing_error_log": {
        "pattern": r'catch\s*\(\s*(?:error|e|err)\s*\)',
        "check": r'(?:console\.error|logger\.error)',
        "description": "Catch block without logging",
        "severity": "medium",
        "reminder": "Did you log the error with context before rethrowing?"
    },
    "toast_without_check": {
        "pattern": r'toast\.error\(',
        "check": r'if\s*\(\s*error',
        "description": "Error toast without error check",
        "severity": "low",
        "reminder": "Did you check for error existence before showing toast?"
    }
}


def read_file_safe(file_path: str) -> Optional[str]:
    """Safely read file contents."""
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            return f.read()
    except Exception as e:
        return None


def check_pattern(content: str, pattern_config: Dict) -> bool:
    """Check if a risky pattern exists without its safety check."""
    pattern = pattern_config.get("pattern")
    check = pattern_config.get("check")

    if not pattern:
        return False

    # Check if risky pattern exists
    if not re.search(pattern, content):
        return False

    # If no safety check required, always flag
    if check is None:
        return True

    # Check if safety pattern is present
    return not re.search(check, content)


def analyze_file(file_path: str, project_dir: str) -> Dict:
    """Analyze a single file for risky patterns."""
    content = read_file_safe(file_path)
    if not content:
        return {"issues": [], "reminders": set()}

    issues = []
    reminders = set()

    # Check risky patterns
    for name, config in RISKY_PATTERNS.items():
        if check_pattern(content, config):
            issues.append({
                "type": name,
                "description": config["description"],
                "severity": config["severity"],
                "file": os.path.relpath(file_path, project_dir)
            })
            reminders.add(config["reminder"])

    # Check repository patterns
    for name, config in REPOSITORY_PATTERNS.items():
        if check_pattern(content, config):
            issues.append({
                "type": name,
                "description": config["description"],
                "severity": config["severity"],
                "file": os.path.relpath(file_path, project_dir)
            })
            reminders.add(config["reminder"])

    # Check error handling patterns
    for name, config in ERROR_HANDLING_PATTERNS.items():
        if check_pattern(content, config):
            issues.append({
                "type": name,
                "description": config["description"],
                "severity": config["severity"],
                "file": os.path.relpath(file_path, project_dir)
            })
            reminders.add(config["reminder"])

    return {"issues": issues, "reminders": reminders}


def get_edited_files(input_data: Dict) -> List[str]:
    """Extract list of edited files from hook input."""
    # Check for file operations in tool history
    edited_files = set()

    # Get files from various sources
    if "edited_files" in input_data:
        edited_files.update(input_data["edited_files"])

    if "tool_history" in input_data:
        for tool_call in input_data["tool_history"]:
            tool_name = tool_call.get("tool_name", "")
            tool_input = tool_call.get("tool_input", {})

            # Edit tool
            if tool_name in ["Edit", "MultiEdit"]:
                if "file_path" in tool_input:
                    edited_files.add(tool_input["file_path"])

            # Write tool
            elif tool_name == "Write":
                if "file_path" in tool_input:
                    edited_files.add(tool_input["file_path"])

    return list(edited_files)


def generate_reminder(analysis_results: List[Dict]) -> Optional[str]:
    """Generate a gentle, non-blocking reminder message."""
    if not analysis_results:
        return None

    # Collect all unique reminders
    all_reminders = set()
    high_severity_count = 0
    files_analyzed = set()

    for result in analysis_results:
        all_reminders.update(result["reminders"])
        files_analyzed.add(result["file"])
        high_severity_count += sum(1 for issue in result["issues"] if issue["severity"] == "high")

    if not all_reminders:
        return None

    # Build reminder message
    lines = ["🛡️ ERROR HANDLING SELF-CHECK"]
    lines.append("")

    if high_severity_count > 0:
        lines.append(f"⚠️  Found {high_severity_count} high-priority pattern(s) in {len(files_analyzed)} file(s)")
        lines.append("")

    lines.append("Quick reminders:")
    for reminder in sorted(all_reminders):
        lines.append(f"  • {reminder}")

    lines.append("")
    lines.append("PersonalFlow Error Handling Standards:")
    lines.append("  • Service layer: Throw typed errors (EntityNotFoundError, ValidationError)")
    lines.append("  • IPC handlers: Catch errors, return { data, error } structure")
    lines.append("  • Frontend: Check error in IPC response, show user-friendly toast")
    lines.append("  • Database: Use EntityRepository/RelationRepository, handle DatabaseError")
    lines.append("  • Logging: Log errors with full context before rethrowing")
    lines.append("")
    lines.append("See CLAUDE.md:160-308 for complete error handling patterns")

    return "\n".join(lines)


def main():
    """Main hook execution."""
    try:
        input_data = json.load(sys.stdin)
    except json.JSONDecodeError as e:
        print(f"Error: Invalid JSON input: {e}", file=sys.stderr)
        sys.exit(1)

    # Get project directory
    project_dir = os.environ.get("CLAUDE_PROJECT_DIR", os.getcwd())

    # Get edited files
    edited_files = get_edited_files(input_data)

    if not edited_files:
        sys.exit(0)

    # Filter to TypeScript/JavaScript files
    code_files = [
        f for f in edited_files
        if f.endswith(('.ts', '.tsx', '.js', '.jsx'))
        and not f.endswith('.test.ts')
        and not f.endswith('.test.tsx')
        and '/node_modules/' not in f
        and '/.claude/' not in f
    ]

    if not code_files:
        sys.exit(0)

    # Analyze each file
    analysis_results = []
    for file_path in code_files:
        full_path = file_path if os.path.isabs(file_path) else os.path.join(project_dir, file_path)
        result = analyze_file(full_path, project_dir)
        if result["issues"]:
            result["file"] = file_path
            analysis_results.append(result)

    # Generate reminder
    reminder = generate_reminder(analysis_results)

    if reminder:
        output = {
            "hookSpecificOutput": {
                "hookEventName": "Stop",
                "displayToUser": reminder
            }
        }
        print(json.dumps(output))

    sys.exit(0)


if __name__ == "__main__":
    main()
