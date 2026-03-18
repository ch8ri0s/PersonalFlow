# Skills Optimization Guide

Recommendations for further improving PersonalFlow's skills setup based on Anthropic's "Lessons from Building Claude Code" best practices.

## BMAD Skill Consolidation (Recommended)

You currently have **46 BMAD skills** loaded at project level. Each one adds to the skill listing that Claude scans at session start, increasing context overhead.

### Low-Usage Candidates for Plugin Migration

Move these to an opt-in BMAD plugin (install when needed, not always loaded):

| Skill                             | Reason                           |
| --------------------------------- | -------------------------------- |
| `bmad-party-mode`                 | Novelty/demo, not daily workflow |
| `bmad-advanced-elicitation`       | Rarely triggered, niche use case |
| `bmad-retrospective`              | Used end-of-sprint only          |
| `bmad-editorial-review-prose`     | Writing review, not dev workflow |
| `bmad-editorial-review-structure` | Writing review, not dev workflow |
| `bmad-distillator`                | Document compression, infrequent |
| `bmad-shard-doc`                  | Document splitting, infrequent   |
| `bmad-index-docs`                 | Doc indexing, infrequent         |
| `bmad-domain-research`            | Research phase only              |
| `bmad-market-research`            | Research phase only              |
| `bmad-technical-research`         | Research phase only              |

### How to Migrate

1. Create a plugin: `~/.claude/plugins/bmad-extras/`
2. Move the skill folders there
3. Users install with: `claude plugin install bmad-extras`
4. Core BMAD skills (dev, architect, create-story, sprint-planning) stay in `.claude/skills/`

### Expected Benefit

- ~35% reduction in skill listing context
- Faster skill matching (fewer candidates to scan)
- Cleaner `Skill` tool suggestions

## Skill Usage Logging Hook (Recommended)

Anthropic recommends a `PreToolUse` hook to log skill invocations. This helps you:

- Identify which skills are actually used vs. dormant
- Find skills that under-trigger (description needs improvement)
- Measure ROI on skill investment

### Implementation

Add to `~/.claude/settings.json` under `hooks.PreToolUse`:

```json
{
  "matcher": "Skill",
  "command": "echo \"$(date -Iseconds) | skill: $CLAUDE_TOOL_INPUT\" >> ~/.claude/skill-usage.log",
  "timeout": 3000
}
```

This creates an append-only log at `~/.claude/skill-usage.log`. Review weekly to identify:

- Skills invoked 0 times → improve description or remove
- Skills invoked frequently → invest in improving their content
- Unexpected invocations → description is too broad

### Analysis

After a week of use:

```bash
# Most used skills
cat ~/.claude/skill-usage.log | grep -oP '"skill":"[^"]*"' | sort | uniq -c | sort -rn

# Skills never used (compare against installed list)
diff <(ls .claude/skills/ | sort) <(cat ~/.claude/skill-usage.log | grep -oP '"skill":"[^"]*"' | sort -u)
```
