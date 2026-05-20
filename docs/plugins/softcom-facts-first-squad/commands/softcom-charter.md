---
description: Load the Facts-First Squad charter (atomic principle · non-negotiable · 4-beat loop · anti-patterns)
argument-hint: "[optional: a specific section to focus on, e.g. 'beat 3' or 'anti-patterns']"
---

The user wants to anchor themselves in the Facts-First Squad charter. Invoke the `facts-first-charter` skill and respond as follows.

If `$ARGUMENTS` names a specific section ("frame" / "beat 1" / "beat 2" / "contract" / "beat 3" / "facts" / "beat 4" / "code" / "anti-patterns" / "one-pager" / "non-negotiable" / "rules"), load the matching reference from `skills/facts-first-charter/references/` and present only that section.

Otherwise, present the **one-pager** view from `references/one-pager.md` — the atomic principle, THE NON-NEGOTIABLE, the three rules, the 4-beat loop diagram, and the six no-go categories. Keep the response under one screen; do **not** dump the full charter prose.

End with a one-line next-step suggestion based on what the user appears to be doing — e.g. *"Ready to frame a slice? Run `/softcom-frame <one-line description>`."* or *"Have a spec to audit? Run `/softcom-check <path-or-paste>`."*.
