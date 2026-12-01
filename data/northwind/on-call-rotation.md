---
id: on-call-rotation
title: On-Call Rotation & Sign-Off Protocol
type: rule
severity: hard
applies_to:
  - on-call
  - oncall
  - sign-off
  - approval
  - friday
  - incident
  - release
  - deploy
owner: Platform Team
updated: 2026-11-30
---

# On-Call Rotation & Sign-Off Protocol

When a rule requires on-call sign-off (such as any Friday production merge or high-risk billing change), post in `#oncall-ops` and tag the current primary on-call engineer.

## Current Rotation

- **Primary On-Call:** Priya Nair (`@priya`) — `#oncall-ops`
- **Secondary / Backup:** Marcus Chen (`@marcus`) — `#oncall-ops`

## Sign-Off Checklist

Before pinging `@priya`, include:

1. **Link to PR and CI run** (with unit/integration test status).
2. **Blast radius:** Which services or customer flows could be impacted if something goes wrong.
3. **Rollback & verification:** Exact revert/flag-off step and which dashboard/alert confirms the fix is healthy.
