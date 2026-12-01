---
id: q4-reliability-goal
title: Q4 Engineering Goal — Zero Weekend Sev-1s
type: goal
severity: soft
applies_to:
  - reliability
  - weekend
  - friday
  - release
  - monitoring
  - goal
  - uptime
owner: Arjun (CTO)
updated: 2026-10-05
---

# Q4 Engineering Goal — Zero Weekend Sev-1s

Northwind's primary engineering goal this quarter is **zero weekend Sev-1 incidents** and **99.95% billing availability**.

## How We Work Toward This

- Engineers own the production outcome of their changes, not just getting a green CI checkmark.
- When in doubt before a weekend or high-risk deploy, pause and weigh urgency ("does this actually need to go out right now?") against blast radius.
- AI tools should help engineers think through edge cases and tradeoffs—not rubber-stamp risky actions.
