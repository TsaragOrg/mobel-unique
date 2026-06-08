# CR-SPEC-0005-SPEC-0009-SPEC-0010-SPEC-0013 Published Sofa Private Render Workflow

Target spec ids: SPEC-0005, SPEC-0009, SPEC-0010, SPEC-0013
Related spec ids: SPEC-0006, SPEC-0012
Status: accepted

## Reason For Change

The current admin implementation requires administrators to unpublish a sofa
before most render preparation actions can happen. That protects the public
catalog from incomplete render states, but it also makes routine corrections
too expensive: the public Shopify link becomes unavailable while the
administrator generates, compares, uploads, or selects a replacement render.

Accepted specs already require invalid edits to a published sofa to be rejected
without changing or unpublishing the current public state. They do not require
all private render preparation to stop while a sofa is published.

The specs should distinguish between:

- private render preparation, which can happen while the existing public state
  stays intact; and
- public render publication refresh, which must remain explicit, server-side,
  complete, and atomic.

## Proposed Change

### Domain Behavior

Update `SPEC-0005` so a published sofa can keep serving its existing public
render assets while the administrator prepares replacement private render
coverage.

Allowed while the sofa remains `published`:

- queueing a new render job for an existing render cell;
- refining an existing private candidate;
- uploading a manual private replacement render;
- selecting a private render candidate as the current private render;
- deleting an unselected private render candidate.

Still not allowed as a casual live edit:

- changing the frozen published slug;
- making draft, archived, or incomplete content visible;
- deleting or clearing the current public render asset without a replacement;
- adding, deleting, or changing public visual matrix coverage in a way that
  would make the current public read model incomplete;
- removing the only public fabric or otherwise making publication readiness
  fail unless the mutation is rejected or the previous public state remains
  unchanged.

The administrator must use an explicit public refresh action before the newly
selected private render becomes visible to visitors.

### Data Model And Storage

Update `SPEC-0009` to clarify that `sofa_render_cells.current_private_asset_id`
and `current_public_asset_id` may temporarily point at different logical render
generations for a published sofa:

- `current_private_asset_id` represents the admin-selected working render;
- `current_public_asset_id` represents the render currently served to visitors;
- selecting or manually replacing a private render on a published sofa must not
  clear `current_public_asset_id`;
- the public read model remains based on active public assets in
  `catalog-public-assets`;
- refreshing publication creates fresh public copies from the current private
  render coverage and swaps public render references only after validation
  succeeds;
- old public render copies may be deactivated and removed after the swap, but
  cleanup must not run before the new public references are durable.

### API Contracts

Update `SPEC-0010` so admin render APIs support a two-step published sofa flow:

1. private preparation endpoints may mutate private render state while the sofa
   stays published and the old public asset references remain usable;
2. the existing publish/publication action may be used on an already published
   sofa to refresh public render copies from current private coverage.

API rules:

- `POST /api/admin/fabric-render-jobs` may queue initial and refine render jobs
  for published sofas when the target render cell is otherwise eligible;
- `POST /api/admin/render-candidates/{candidate_id}/use` may select a
  candidate for a published sofa but must preserve the existing
  `current_public_asset_id`;
- `POST /api/admin/render-cells/{render_cell_id}/manual-render` may replace the
  current private render for a published sofa but must preserve the existing
  `current_public_asset_id`;
- `DELETE /api/admin/render-candidates/{candidate_id}` may delete unselected
  private candidates for published sofas, but must still reject deletion of the
  current private render candidate;
- `POST /api/admin/sofas/{sofa_id}/publish` may be called when the sofa is
  already published to refresh public render copies after readiness validation;
- failed validation must leave the existing public read model unchanged.

### Admin Frontend

Update `SPEC-0013` so the render coverage section supports published sofa
private render work without forcing unpublication:

- the render cell drawer must allow eligible generation, refinement, candidate
  selection, and manual private replacement while the sofa is published;
- the UI must communicate that these actions prepare private render coverage
  and do not automatically update the public site;
- the publication section must expose an explicit action for already published
  sofas to refresh public render assets from current private coverage;
- the unpublish action remains available as a separate lifecycle action and
  must not be required for routine render replacement;
- public refresh failures must show actionable admin errors and keep the current
  public site usable.

### Public Frontend

No public visitor route changes are required.

The public catalog and sofa detail pages continue to read only published,
visitor-safe public assets. They must not expose private candidates, private
manual renders, source photos, admin render readiness diagnostics, or the
private/public divergence while an administrator is preparing a replacement.

## Impact

- Specs: targeted clarifications for `SPEC-0005`, `SPEC-0009`, `SPEC-0010`,
  and `SPEC-0013`.
- Database: no new tables are required. Existing render cells can represent the
  temporary private/public divergence.
- API: existing admin render and publication operations need relaxed published
  sofa guards plus preservation of existing public asset references during
  private mutations.
- UI: the render coverage drawer and publication section need copy and controls
  that separate private preparation from public refresh.
- Storage: public refresh creates new public copies before cleaning up old
  public render assets.
- Worker: no worker behavior change. Workers still create private candidates
  only; publication remains server-side admin logic.
- Public UI: unchanged.
- Tests: add store and UI regression coverage proving published private render
  work does not unpublish or clear current public assets, and public refresh is
  explicit.

## Approval Note

Accepted after admin workflow review on 2026-06-05. Requiring unpublication for
routine render preview replacement is too disruptive for Shopify-linked sofas;
the safer boundary is to keep public assets stable until an explicit validated
public refresh succeeds.
