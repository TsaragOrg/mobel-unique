# PLAN-0104 Admin Dashboard Remove New Sofa Card

Plan: PLAN-0104
Spec: SPEC-0013
Status: done
Owner area: web
Affected packages:

- `apps/web`
- `docs/specs`
- `docs/plans`
- `docs/roadmap/web.md`

## Objective

Remove the duplicated `Nouveau canape` card from the protected admin dashboard
while keeping sofa draft creation available from the `Canapes` list page.

## Scope

- Add a change request for `SPEC-0013` because the accepted spec currently
  describes dashboard quick actions that include sofa creation.
- Update the dashboard test first so the dashboard must not expose a direct
  `Nouveau canape` card.
- Remove the dashboard card and unused dashboard-only copy/icon path.
- Keep the `/admin/sofas` create action and `/admin/sofas/new` route intact.
- Update the web roadmap and close this plan when implementation is verified.

## Out Of Scope

- Removing or changing `/admin/sofas/new`.
- Removing the `Nouveau canape` link from `/admin/sofas`.
- Changing create-sofa form behavior.
- Adding API, database, storage, worker, or environment changes.
- Redesigning the dashboard layout beyond removing the duplicated card.

## Tasks

- [x] Add `CR-SPEC-0013-admin-dashboard-remove-new-sofa-card`.
- [x] Add this active implementation plan and register it in
      `docs/plans/active/README.md`.
- [x] Update `apps/web/src/app/admin/AdminDashboard.test.tsx` first so it
      expects no `Nouveau canape` dashboard link and four dashboard action
      icons.
- [x] Run the dashboard test and confirm it fails because the card still exists.
- [x] Remove the `Nouveau canape` dashboard card from
      `apps/web/src/app/admin/AdminDashboard.tsx`.
- [x] Remove unused dashboard `newSofa` copy from
      `apps/web/src/app/admin/admin-copy.ts` and update its copy test.
- [x] Run the focused admin dashboard/copy/catalog tests.
- [x] Confirm the `/admin/sofas` test still proves its `Nouveau canape` link to
      `/admin/sofas/new`.
- [x] Run the web typecheck.
- [x] Move this plan to `docs/plans/done` and update
      `docs/plans/active/README.md`.
- [x] Update `docs/roadmap/web.md`.

## Tests

- `pnpm --filter @mobel-unique/web test -- src/app/admin/AdminDashboard.test.tsx src/app/admin/admin-copy.test.ts`
- `pnpm --filter @mobel-unique/web test -- src/app/admin/AdminCatalogPages.test.tsx -t "loads sofas through the first-party admin facade abstraction"`
- `pnpm --filter @mobel-unique/web test -- src/app/admin/AdminDashboard.test.tsx src/app/admin/admin-copy.test.ts src/app/admin/AdminCatalogPages.test.tsx`
- `pnpm --filter @mobel-unique/web typecheck`

## Roadmap

Updated:

- `docs/roadmap/web.md`

## Completion Notes

- The protected admin dashboard now exposes the main admin work areas without a
  duplicated direct sofa creation card.
- Sofa creation remains available from `/admin/sofas` through its existing
  `Nouveau canape` action and from the unchanged `/admin/sofas/new` route.
- No API, data model, storage, worker, or environment behavior changed.
