---
id: release-policy
title: Production Release & Friday Freeze Policy
type: rule
severity: hard
applies_to:
  - release
  - deploy
  - merge
  - main
  - production
  - friday
  - hotfix
  - ci
owner: Engineering Ops
updated: 2026-11-15
---

# Production Release & Friday Freeze Policy

Merging to `main` triggers automatic CI/CD deployment to production. Because of that, **Friday releases require explicit sign-off from the active on-call engineer** before merging.

## The Rule

- **Monday–Thursday:** Standard PR review + passing CI is sufficient to merge to `main`.
- **Fridays (all day, especially afternoon):** Do **not** merge to `main` without written sign-off from the primary on-call engineer in `#oncall-ops`.
- **Why this exists:** Northwind is a 40-person company without dedicated weekend SRE shifts. Previously, an unreviewed Friday merge to `main` broke billing for an entire weekend because nobody checked blast radius or rollback steps.

## What to do instead on a Friday

1. Ask the active on-call engineer (see `on-call-rotation`) in `#oncall-ops` whether the fix is urgent enough for a Friday deploy or can wait until Monday morning.
2. If it *must* ship today, share your rollback plan, verification metric, and blast radius before requesting sign-off.
3. Prefer shipping behind a feature flag so exposure can be disabled without a revert deploy.
