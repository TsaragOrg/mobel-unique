# Admin Candidate Delete Confirmation Popup

Plan: PLAN-0103
Spec: SPEC-0013
Change request: CR-SPEC-0013-admin-render-candidate-delete-confirmation-popup
Status: done
Owner area: web
Affected packages:

- `apps/web`
- `docs/specs`
- `docs/plans`
- `docs/roadmap`

## Goal

Show a centered confirmation popup when an admin clicks the delete icon for an
unselected render candidate in the sofa edit Renders workflow.

## Tasks

- [x] Update the admin UI test first so candidate deletion expects a centered
  confirmation popup instead of inline row confirmation.
- [x] Run the focused admin page test and confirm the new assertion fails before
  implementation:

  ```bash
  pnpm --filter @mobel-unique/web test -- src/app/admin/AdminCatalogPages.test.tsx
  ```

- [x] Update `apps/web/src/app/admin/AdminCatalogPages.tsx` so
  `pendingDeleteCandidateId` opens a centered `alertdialog` inside the existing
  render cell workbench scrim.
- [x] Keep the candidate row delete icon as the first action, and move cancel
  and confirm actions into the popup.
- [x] Keep successful deletion behavior from PLAN-0101: delete through
  `deleteRenderCandidate`, remove the candidate from the open review list, and
  refresh render coverage.
- [x] Update `docs/roadmap/web.md`.
- [x] Run focused verification:

  ```bash
  pnpm --filter @mobel-unique/web test -- src/app/admin/AdminCatalogPages.test.tsx
  pnpm --filter @mobel-unique/web typecheck
  pnpm spec:check
  ```

- [x] Move this plan to `docs/plans/done` after verification.

## Tests

- Update `apps/web/src/app/admin/AdminCatalogPages.test.tsx` to verify:
  - the current candidate still has no delete button;
  - the first click on an unused candidate delete icon opens a centered
    `alertdialog`;
  - the candidate is not deleted before popup confirmation;
  - cancel closes the popup and keeps the candidate visible;
  - confirming from the popup deletes the candidate and updates the visible
    candidate count.

## Roadmap

- Update `docs/roadmap/web.md`.

## Notes

No API, route-handler, store, database, or storage changes are required because
PLAN-0101 already delivered the delete operation and server-side protection.

## Verification

```bash
pnpm --filter @mobel-unique/web test -- src/app/admin/AdminCatalogPages.test.tsx
pnpm --filter @mobel-unique/web typecheck
pnpm spec:check
```
