# CR-SPEC-0013 Admin Dashboard Remove New Sofa Card

Spec: SPEC-0013
Status: draft
Layer: domain
Parent Spec: SPEC-0013
Depends On: SPEC-0001, SPEC-0003, SPEC-0005, SPEC-0010, SPEC-0011, SPEC-0013
Areas: web
Implementation Plans: PLAN-0104

## Traceability

`SPEC-0013 Admin Frontend Experience And Page Flows` currently requires the
admin dashboard to expose a quick action for creating a sofa. The implemented
admin interface also exposes sofa creation from the `/admin/sofas` list page.

This change request narrows the dashboard action set so the dashboard points
administrators to the main catalog areas instead of duplicating the sofa create
entry point.

It follows:

- `SPEC-0001 Repo Foundation`, which defines `apps/web` as the Next.js frontend;
- `SPEC-0003 Business Context - AI Sofa Visualization`, which requires a
  private back office for catalog preparation;
- `SPEC-0005 Admin Catalog and Fabric Management`, which requires
  administrators to be able to create sofa drafts;
- `SPEC-0010 API Contracts And Edge Functions`, which defines the first-party
  admin API facade;
- `SPEC-0011 Admin Authentication And Authorization`, which defines protected
  admin route access;
- `SPEC-0013 Admin Frontend Experience And Page Flows`, which owns the admin
  page map and dashboard behavior.

## Goal

Remove the duplicated `Nouveau canape` dashboard card while keeping sofa draft
creation available from the `Canapes` admin list page.

## Scope

This change request covers:

- the `/admin` dashboard action grid;
- dashboard copy and tests that directly refer to the removed action;
- the active implementation plan and web roadmap entry for this follow-up.

## Out Of Scope

This change request does not include:

- removing `/admin/sofas/new`;
- removing the `Nouveau canape` action from `/admin/sofas`;
- changing sofa creation form behavior;
- changing admin API endpoints;
- changing database, storage, worker, or environment behavior;
- redesigning the dashboard beyond removing the duplicated card.

## Users And Permissions

The user is the authenticated administrator described by `SPEC-0011` and
`SPEC-0013`.

Admin authorization boundaries do not change:

- `/admin` remains protected;
- `/admin/sofas` remains protected;
- `/admin/sofas/new` remains protected;
- dashboard removal must not expose public access to admin creation routes.

## User Flow

1. Admin signs in and lands on `/admin`.
2. Admin sees dashboard cards for the main work areas, including `Canapes`.
3. Admin opens `Canapes`.
4. Admin uses the `Nouveau canape` action on the `Canapes` list page when a new
   sofa draft is needed.

## Data Model

No data model changes.

## API

No API contract changes.

## Worker Jobs

No worker job changes.

## Environment Variables

No environment variable changes.

## Acceptance Criteria

- `/admin` no longer shows a `Nouveau canape` dashboard card.
- `/admin` still links to `Canapes`, `Simulations`, `Tissus`, and `Etiquettes`.
- `/admin/sofas` still shows the `Nouveau canape` action that links to
  `/admin/sofas/new`.
- `/admin/sofas/new` remains available and unchanged.
- Dashboard tests prove the removed card is absent and the remaining cards keep
  their expected links.
- Sofa list tests continue to prove the create action remains available from
  `Canapes`.

## Open Questions

- None.
