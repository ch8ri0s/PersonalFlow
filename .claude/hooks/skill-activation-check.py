#!/usr/bin/env python3
"""
UserPromptSubmit Hook: Skill Activation Check

Analyzes user prompts for keywords and intent patterns to suggest relevant
skills, agents, or slash commands before Claude processes the message.

This hook injects formatted reminders into Claude's context to ensure the
right tools are activated for complex features like the project catalog.
"""

import json
import sys
import re
from typing import Dict, List, Optional

# Skill/Agent activation patterns
SKILL_PATTERNS = {
    "personalflow-frontend": {
        "keywords": [
            "component", "react", "ui", "layout", "grid", "table", "column",
            "modal", "form", "dialog", "shadcn", "tailwind", "ipc hook",
            "renderer", "sorting", "filtering", "pagination"
        ],
        "contexts": [
            "how does the layout system work",
            "ui component",
            "frontend implementation",
            "react component"
        ],
        "description": "PersonalFLOW frontend (React components, Electron renderer, shadcn/ui, Tailwind)",
        "priority": "high"
    },
    "personalflow-architect": {
        "keywords": [
            "entity", "relationship", "knowledge graph", "kg", "traverse",
            "entity service", "relation service", "graph", "network",
            "semantic search", "embeddings", "architecture", "service design",
            "solid", "facade", "repository pattern"
        ],
        "contexts": [
            "knowledge graph architecture",
            "entity relationships",
            "graph traversal",
            "semantic queries",
            "architectural decision"
        ],
        "description": "PersonalFLOW KG architecture (entities, relations, service design, SOLID patterns)",
        "priority": "high"
    },
    "database-optimizer": {
        "keywords": [
            "slow query", "performance", "index", "optimize", "n+1",
            "database", "sqlite", "query optimization", "pragma"
        ],
        "contexts": [
            "query performance",
            "database optimization",
            "slow database"
        ],
        "description": "Database performance optimization and query tuning",
        "priority": "high"
    },
    "test-engineer": {
        "keywords": [
            "test", "vitest", "unit test", "integration test", "coverage",
            "tdd", "test-driven", "spec", "failing test"
        ],
        "contexts": [
            "write tests",
            "test coverage",
            "failing tests",
            "test strategy"
        ],
        "description": "Test automation and quality assurance",
        "priority": "medium"
    },
    "ai-engineer": {
        "keywords": [
            "transformers", "ai", "llm", "embeddings", "vector",
            "semantic", "intelligence service", "ollama", "xenova"
        ],
        "contexts": [
            "ai integration",
            "semantic search",
            "embeddings",
            "llm features"
        ],
        "description": "Local-first AI with Transformers.js",
        "priority": "medium"
    },
    "frontend-engineer": {
        "keywords": [
            "react", "component", "ui", "interface", "modal",
            "form", "button", "styling", "framer motion", "animation"
        ],
        "contexts": [
            "ui component",
            "frontend implementation",
            "react component"
        ],
        "description": "Electron renderer and React UI development",
        "priority": "medium"
    },
    "backend-engineer": {
        "keywords": [
            "ipc", "handler", "main process", "electron main",
            "service", "workflow", "repository"
        ],
        "contexts": [
            "backend service",
            "ipc handler",
            "main process"
        ],
        "description": "Electron main process and backend services",
        "priority": "medium"
    }
}

# Slash command suggestions
SLASH_COMMAND_PATTERNS = {
    "/specify": ["feature spec", "specification", "requirements", "define feature"],
    "/plan": ["implementation plan", "design artifacts", "architecture design"],
    "/tasks": ["task list", "action items", "implementation steps"],
    "/implement": ["execute plan", "implement feature", "build feature"],
    "/feature": ["new feature branch", "start feature"],
    "/release": ["release branch", "version bump"],
    "/finish": ["merge branch", "complete feature"],
    "/flow-status": ["git status", "branch status", "git flow status"]
}


def calculate_keyword_match_score(prompt_lower: str, keywords: List[str]) -> int:
    """Calculate how many keywords match in the prompt."""
    return sum(1 for keyword in keywords if keyword in prompt_lower)


def calculate_context_match_score(prompt_lower: str, contexts: List[str]) -> int:
    """Calculate how many context phrases match in the prompt."""
    return sum(1 for context in contexts if context in prompt_lower)


def analyze_prompt(prompt: str) -> Dict:
    """
    Analyze user prompt for skill activation patterns.

    Returns:
        Dict with matched skills and suggested commands
    """
    prompt_lower = prompt.lower()

    # Find matching skills
    skill_matches = []
    for skill_name, pattern in SKILL_PATTERNS.items():
        keyword_score = calculate_keyword_match_score(prompt_lower, pattern["keywords"])
        context_score = calculate_context_match_score(prompt_lower, pattern["contexts"])

        total_score = keyword_score + (context_score * 2)  # Context matches weighted higher

        if total_score > 0:
            skill_matches.append({
                "skill": skill_name,
                "score": total_score,
                "description": pattern["description"],
                "priority": pattern["priority"]
            })

    # Sort by score descending, then by priority
    priority_order = {"high": 0, "medium": 1, "low": 2}
    skill_matches.sort(key=lambda x: (-x["score"], priority_order[x["priority"]]))

    # Find matching slash commands
    command_matches = []
    for command, keywords in SLASH_COMMAND_PATTERNS.items():
        if any(keyword in prompt_lower for keyword in keywords):
            command_matches.append(command)

    return {
        "skills": skill_matches[:3],  # Top 3 matches
        "commands": command_matches[:2]  # Top 2 command suggestions
    }


def generate_activation_reminder(analysis: Dict) -> Optional[str]:
    """Generate formatted activation reminder for Claude."""
    if not analysis["skills"] and not analysis["commands"]:
        return None

    lines = ["🎯 SKILL ACTIVATION CHECK"]
    lines.append("")

    # Add skill suggestions
    if analysis["skills"]:
        lines.append("Relevant Skills/Agents:")
        for match in analysis["skills"]:
            lines.append(f"  • {match['skill']} (score: {match['score']}) - {match['description']}")
        lines.append("")

    # Add command suggestions
    if analysis["commands"]:
        lines.append("Consider using:")
        for cmd in analysis["commands"]:
            lines.append(f"  • {cmd}")
        lines.append("")

    lines.append("Use the Task tool with appropriate subagent_type if the user's request matches these patterns.")

    return "\n".join(lines)


def main():
    """Main hook execution."""
    try:
        input_data = json.load(sys.stdin)
    except json.JSONDecodeError as e:
        print(f"Error: Invalid JSON input: {e}", file=sys.stderr)
        sys.exit(1)

    # Get user message
    user_message = input_data.get("user_message", "")

    if not user_message:
        sys.exit(0)

    # Analyze prompt
    analysis = analyze_prompt(user_message)

    # Generate reminder
    reminder = generate_activation_reminder(analysis)

    if reminder:
        output = {
            "hookSpecificOutput": {
                "hookEventName": "UserPromptSubmit",
                "injectedContext": reminder
            }
        }
        print(json.dumps(output))

    sys.exit(0)


if __name__ == "__main__":
    main()
