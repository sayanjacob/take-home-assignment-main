---
id: feature-flags-first
title: Ship Behavioral Changes Behind Feature Flags
type: rule
severity: soft
applies_to:
  - feature
  - flag
  - rollout
  - pr
  - release
  - deploy
  - frontend
  - backend
owner: Architecture Guild
updated: 2026-11-10
---

# Ship Behavioral Changes Behind Feature Flags

New features and non-trivial behavioral fixes should default to shipping behind a runtime feature flag (`flags.*`) rather than an all-or-nothing deployment.

## Why

- Decouples **code deploy** from **customer exposure**.
- Lets you test in production with internal Northwind accounts first, then ramp `5% -> 25% -> 100%`.
- Gives you an instant kill switch if metrics degrade—faster and safer than waiting for CI to build a revert commit.
