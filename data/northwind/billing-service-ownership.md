---
id: billing-service-ownership
title: Billing Service Change Guardrails
type: decision
severity: hard
applies_to:
  - billing
  - payment
  - invoice
  - stripe
  - checkout
  - fix
  - deploy
  - release
owner: Core Payments
updated: 2026-11-18
---

# Billing Service Change Guardrails

Following our recent weekend billing outage, the billing service is classified as **Tier-0 revenue-critical**.

## Agreed Guardrails

- Any fix touching `billing`, `invoices`, or `webhooks` must be verified against synthetic test invoices in staging before production rollout.
- Confirm idempotency keys and webhook retry behavior will not double-charge or drop failed renewals.
- Never deploy billing fixes right before a low-staffing window (Friday afternoon / weekends) without an engineer actively watching dashboards for 30 minutes post-deploy and on-call approval.
