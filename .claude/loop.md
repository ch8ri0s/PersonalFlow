# .claude/loop.md

# Check the `release/next` PR.

Check the open PR.
If CI is red: pull the failing job log, diagnose, push the smallest fix that
makes it pass, and resolve any review threads you addressed.
If CI is green and quiet: say so in one line and do nothing else.
Never touch files unrelated to the failing job. Never force-push.
