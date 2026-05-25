# CR-SPEC-0006 SPEC-0007 SPEC-0009 SPEC-0010 SPEC-0013 Admin AI Prompt Settings

Target spec ids: SPEC-0006, SPEC-0007, SPEC-0009, SPEC-0010, SPEC-0013
Related draft specs: SPEC-0022
Status: accepted

## Reason For Change

The current fabric render and in-home simulation prompt contracts are mostly
hard-coded in worker source files. That was the right MVP posture because the
prompts protected provider behavior, image geometry, output shape, and
traceability while the pipeline was still being validated.

The business now needs the administrator to tune AI prompt text from the admin
settings area without a code deployment. This applies to both catalog sofa
image generation and public in-home simulation. The administrator also needs a
clear list of variables that may be used in each prompt so prompt edits can
include dynamic job context without guessing token names or breaking worker
contracts.

Several accepted specs currently prevent this:

- `SPEC-0006` states that the fabric render `v007` base prompt is fixed and is
  not editable by administrators or operators in the MVP.
- `SPEC-0007` states that the TypeScript constants in the in-home worker code
  are the source of truth for live prompt strings.
- `SPEC-0009` does not define prompt definition or prompt version tables.
- `SPEC-0010` does not define admin prompt settings API contracts.
- `SPEC-0013` does not expose an admin settings page or AI prompt management
  workflow.

The accepted specs need an explicit change request before implementation can
move prompt source of truth from source-code constants to versioned database
configuration.

## Proposed Change

Create `SPEC-0022 Admin AI Prompt Settings` to define a versioned,
administrator-managed prompt settings feature.

Update the affected accepted specs after `SPEC-0022` is approved so that:

- fabric render base prompts and in-home simulation prompts can be represented
  as managed prompt definitions with immutable versions;
- each prompt definition declares its allowed variables, required variables,
  example values, and output contract notes;
- the admin settings UI can list prompt definitions, edit prompt bodies, insert
  allowed variables, preview a rendered prompt with sample values, save a new
  immutable version, and reset to the seeded default version;
- saving a prompt creates a new prompt version instead of mutating the existing
  active version in place;
- worker jobs and checkpoints persist the prompt version selected for that
  attempt so queued or in-progress work is not affected by later prompt edits;
- existing `prompt_version` traceability is preserved or extended with a
  durable prompt-version identifier;
- fabric render job idempotency includes the prompt version actually selected
  for the job, so changing a prompt can create a new equivalent render attempt
  when the administrator asks for one;
- in-home simulation checkpoints select prompt versions at the time the
  checkpoint is enqueued or the public action commits, not lazily after a later
  admin edit;
- strict provider output contracts, JSON response formats, provider keys,
  service-role credentials, worker-only route names, and private storage paths
  remain server-side only and are not editable through the prompt settings UI;
- DEV and PROD prompt settings remain isolated with no cross-environment
  sharing of prompt versions, provider keys, URLs, or storage data.

The first prompt definitions should include, at minimum:

- fabric render initial generation;
- fabric render refine wrapper;
- in-home room validation;
- in-home room cleaning;
- in-home corner-dot placement for `back_wall`;
- in-home corner-dot placement for `corner`;
- in-home sofa placement for `back_wall`;
- in-home sofa placement for `corner`;
- in-home placement measurement.

Implementation may mark some prompt definitions as advanced if their output
contract is fragile, but the data model and API should be generic enough to
support every prompt definition above.

## Impact

- Specs: `SPEC-0006`, `SPEC-0007`, `SPEC-0009`, `SPEC-0010`, and `SPEC-0013`
  must be updated only after `SPEC-0022` is accepted.
- Data model: add prompt definition and immutable prompt version storage, plus
  prompt-version references on fabric render jobs/candidates and in-home
  simulation worker attempts or checkpoints.
- API: add admin-only prompt settings endpoints behind the existing first-party
  Next.js admin facade.
- Web: add `/admin/settings` and include AI prompt management in the protected
  admin shell navigation.
- Workers: load the selected prompt version from server-side data and render it
  with validated variables before calling the provider.
- Shared code: implementation may put the prompt template parser/renderer and
  variable validation helpers in `packages/shared` if both `apps/web` and
  Supabase Edge Functions need the same behavior.
- Tests: add database, API, prompt rendering, worker request, and admin UI tests
  before implementation.
- Roadmaps: update web, supabase, image-worker, and shared roadmaps as
  implementation work lands.

## Approval Note

Accepted to let `SPEC-0022` define the approved prompt settings contract before
implementation work moves provider prompt source of truth into versioned
database configuration.
