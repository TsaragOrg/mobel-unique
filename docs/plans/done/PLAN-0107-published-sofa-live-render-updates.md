# PLAN-0107 Published Sofa Live Render Updates

Plan: PLAN-0107
Spec: SPEC-0005
Change request: CR-SPEC-0005-SPEC-0009-SPEC-0010-SPEC-0013-published-sofa-private-render-workflow
Status: done
Owner area: web
Depends on: SPEC-0005, SPEC-0006, SPEC-0009, SPEC-0010, SPEC-0013
Affected packages:

- `apps/web`
- `docs/specs`
- `docs/plans`
- `docs/roadmap/web.md`

## Goal

Let administrators prepare and select replacement render previews for a
published sofa without unpublishing it, while keeping the current public render
assets available until an explicit validated public refresh applies the new
private render coverage.

## Architecture

The system already separates private render coverage from public render assets:

- `current_private_asset_id` points at the admin-selected working render;
- `current_public_asset_id` points at the public copy served from
  `catalog-public-assets`;
- `admin_publish_sofa` can create public copies from the current private
  coverage and repoint `current_public_asset_id`.

Use that model instead of introducing a separate draft revision system.

For published sofas, private render mutations must preserve the existing
`current_public_asset_id`. The current public catalog remains stable. When the
administrator wants the new private render coverage to go live, the publication
section calls the existing publish endpoint again. The store collects old
public render assets before the refresh, creates fresh public copies from the
current private coverage, swaps references through the publication RPC, then
cleans up old public copies after success.

## Scope

### Included

- Allow eligible `initial` and `refine` fabric render jobs for published sofas.
- Allow selecting a generated candidate as the current private render for a
  published sofa without clearing the current public render asset.
- Allow manual private render replacement for a published sofa without clearing
  the current public render asset.
- Allow deleting unselected private render candidates for a published sofa.
- Keep deletion blocked for the current private candidate.
- Add an explicit published-state action in the publication section to refresh
  public render assets from current private coverage.
- Reuse the existing publish endpoint/store operation for public refresh.
- Clean up old public render copies only after the refresh succeeds.
- Add explicit admin UI copy for the private/public render boundary and for
  refreshing public render assets from the current private coverage.
- Update specs and active plan tracking before implementation.

### Excluded

- Published slug editing.
- Live visual matrix column creation, deletion, or source-photo replacement for
  published sofas.
- Live sofa fabric assignment/removal for published sofas.
- A separate draft revision table or approval workflow.
- Scheduled publication.
- Public page behavior changes.
- Worker prompt/provider changes.
- Backfilling existing public assets.

## Implementation Notes

- In `validateInitialRenderJobInput`, allow sofa lifecycle `draft` or
  `published`, and continue rejecting `archived`.
- In `setManualRender`, preserve `current_public_asset_id` when the owning sofa
  is published; keep the current clearing behavior for draft sofas.
- In `useRenderCandidate`, preserve `current_public_asset_id` when the owning
  sofa is published; keep the current clearing behavior for draft sofas.
- In `deleteRenderCandidate`, allow published sofas only for non-current
  candidates; keep current candidate deletion blocked.
- In `publishSofa`, collect existing public render assets before creating new
  mappings when the sofa is already published, and remove/deactivate those old
  assets after the publication RPC succeeds.
- In `PublicationReadinessSection`, show an `Actualiser les rendus publics`
  action for already published sofas. It calls `publishSofa`, not
  `unpublishSofa`.
- Keep `Retirer la publication` as a separate destructive lifecycle action.
- Keep public visitor routes unchanged.

## Tasks

- [x] Create this workflow-compliant feature branch.
- [x] Add the change request that clarifies the private/public render boundary.
- [x] Add this active implementation plan and register it in
      `docs/plans/active/README.md`.
- [x] Add failing store tests in `apps/web/src/lib/admin-catalog.test.ts` and
      `apps/web/src/lib/admin-catalog-store-variants.test.ts`:
      - published sofas can queue an eligible render job;
      - selecting a candidate on a published sofa preserves
        `current_public_asset_id`;
      - manual render replacement on a published sofa preserves
        `current_public_asset_id`;
      - deleting an unselected candidate on a published sofa is allowed;
      - deleting the current private candidate remains blocked;
      - refreshing a published sofa through `publishSofa` has an old-public-copy
        cleanup guard.
- [x] Add failing admin page tests in
      `apps/web/src/app/admin/AdminCatalogPages.test.tsx`:
      - published render cells still expose generation/candidate/manual
        replacement controls;
      - the publication section exposes `Actualiser les rendus publics` for a
        published sofa and calls `publishSofa`;
      - unpublish remains separate from refresh.
- [x] Run the focused tests and confirm the new cases fail before
      implementation.
- [x] Implement the store guard changes in `apps/web/src/lib/admin-catalog.ts`.
- [x] Implement the admin UI/copy changes in
      `apps/web/src/app/admin/AdminCatalogPages.tsx` and related tests.
- [x] Re-run the focused admin catalog and admin page tests.
- [x] Run `pnpm spec:check`.
- [x] Run `pnpm --filter @mobel-unique/web typecheck`.
- [x] Update `docs/roadmap/web.md` after implementation passes.
- [x] Move this plan to `docs/plans/done` only after implementation and
      verification pass.

## Tests

Focused tests:

```bash
pnpm --filter @mobel-unique/web test -- src/lib/admin-catalog.test.ts -t "published sofa"
pnpm --filter @mobel-unique/web test -- src/app/admin/AdminCatalogPages.test.tsx -t "published"
```

Broader checks:

```bash
pnpm --filter @mobel-unique/web test -- src/lib/admin-catalog.test.ts src/app/admin/AdminCatalogPages.test.tsx
pnpm spec:check
pnpm --filter @mobel-unique/web typecheck
```

## Roadmap

Update after implementation:

- `docs/roadmap/web.md`

## Completion Notes

Implemented and verified. Published sofas can now keep their public render
assets stable while private render jobs, candidate selection, manual
replacement, and unselected candidate cleanup continue in admin. Published
sofas expose an explicit public render refresh action that reuses the publish
flow and cleans previous public copies after the refresh succeeds.
