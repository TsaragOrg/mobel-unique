# SPEC-0022 Admin AI Prompt Settings

Spec: SPEC-0022
Status: accepted
Layer: feature
Parent Spec: SPEC-0013
Depends On: SPEC-0001, SPEC-0003, SPEC-0005, SPEC-0006, SPEC-0007, SPEC-0009, SPEC-0010, SPEC-0011, SPEC-0013, SPEC-0017
Areas: web, supabase, shared
Implementation Plans: PLAN-0105, PLAN-0106

## Traceability

This spec defines administrator-managed AI prompt settings for the Mobel Unique
admin application.

It follows `SPEC-0013 Admin Frontend Experience And Page Flows`, which defines
the protected admin app shell and admin-only API facade. It changes the prompt
ownership assumptions in `SPEC-0006 Fabric Render Worker` and `SPEC-0007
In-Home Simulation Worker`, both of which currently treat hard-coded worker
constants as the source of truth for important prompt text. It depends on
`SPEC-0009 Data Model And Storage` for Supabase persistence, `SPEC-0010 API
Contracts And Edge Functions` for the server-side admin facade, `SPEC-0011
Admin Authentication And Authorization` for access control, and `SPEC-0017
Admin French Localization` for admin UI copy.

This spec is associated with change requests
`CR-SPEC-0006-SPEC-0007-SPEC-0009-SPEC-0010-SPEC-0013-admin-ai-prompt-settings`
and `CR-SPEC-0022-admin-ai-prompt-version-activation`.

## Goal

Allow the administrator to safely update AI prompt text from a protected admin
settings page and have newly created AI jobs use the saved prompt version.

The feature must make prompt editing usable without exposing implementation
secrets. For every editable prompt, the administrator must be able to see the
allowed variables, insert those variables into the prompt, validate the prompt,
preview it with sample values, save a new active version, view prior version
bodies, reactivate an existing version, and reset to the seeded default
version.

Prompt changes must be traceable and deterministic:

- prompt versions are immutable;
- a save creates a new version instead of editing an existing one in place;
- activating or resetting a prompt moves the active pointer to an existing
  version instead of creating a duplicate version;
- queued or in-progress jobs continue using the prompt version selected when
  they were created;
- generated outputs remain traceable to the prompt version used.

## Scope

This spec includes:

- the protected `/admin/settings` page;
- an AI prompt settings section in the admin settings page;
- prompt definitions for catalog fabric render and in-home simulation workflows;
- prompt variable definitions and validation rules;
- immutable prompt versioning;
- prompt preview with example variables;
- historical version body display and existing-version activation;
- reset to the seeded default prompt version without creating a duplicate;
- admin-only API contracts for listing, reading, validating, saving, and
  activating and resetting prompts;
- Supabase data model additions for prompt definitions and prompt versions;
- worker integration rules for selecting and rendering prompt versions;
- traceability requirements for jobs, candidates, simulation outputs, and
  worker attempts where applicable;
- test expectations.

The first managed prompt definitions are:

| Prompt key                      | Workflow           | Purpose                                                                           |
| ------------------------------- | ------------------ | --------------------------------------------------------------------------------- |
| `fabric_render.initial`         | Fabric render      | Base material-transfer prompt for initial sofa image generation.                  |
| `fabric_render.refine_wrapper`  | Fabric render      | Worker wrapper around the administrator's per-job refine instruction.             |
| `in_home.room_validation`       | In-home simulation | Vision prompt that validates whether an uploaded room photo is usable.            |
| `in_home.room_cleaning`         | In-home simulation | Image-edit prompt that removes movable furniture without inventing room features. |
| `in_home.corners.back_wall`     | In-home simulation | Image-edit prompt that places exactly four yellow dots on a back-wall room.       |
| `in_home.corners.corner`        | In-home simulation | Image-edit prompt that places exactly six yellow dots on a corner room.           |
| `in_home.placement.back_wall`   | In-home simulation | Image-edit prompt that places a sofa against a back wall at supplied dimensions.  |
| `in_home.placement.corner`      | In-home simulation | Image-edit prompt that places an L-shaped sofa in a room corner.                  |
| `in_home.placement_measurement` | In-home simulation | Vision prompt that measures generated back-wall sofa placement.                   |

Prompt definitions whose provider output contract is strict JSON or exact dot
count may be marked as advanced in the UI, but they still follow the same
versioned data model and validation rules.

## Out Of Scope

This spec does not include:

- editing provider API keys, service-role credentials, Supabase URLs, bucket
  names, queue names, or worker invocation URLs;
- editing provider model names, quality, size, timeout, cost caps, or retry
  budgets;
- public visitor access to prompt settings;
- per-sofa, per-fabric, per-tag, or per-customer prompt overrides;
- A/B testing, weighted rollout, or scheduled prompt activation;
- live provider test generation from the settings page;
- automated prompt quality scoring;
- long-form audit log UI beyond version history for prompt settings;
- cross-environment prompt sync between DEV and PROD.

## Users And Permissions

### Administrator

The administrator can open `/admin/settings` only after the same admin session
and trusted-device checks used by the rest of the protected admin app.

The administrator can:

- list prompt definitions;
- view the active prompt body and metadata;
- view available variables for the selected prompt;
- edit prompt text;
- validate prompt text;
- preview rendered prompt text using example variable values;
- save a new active prompt version;
- view previous prompt versions and their bodies;
- make a previous prompt version active;
- reset a prompt to the seeded default version.

### Authenticated Non-Admin User

An authenticated non-admin user cannot read or write prompt settings.

### Public Visitor

Public visitors cannot read prompt settings, prompt bodies, prompt versions, or
prompt metadata.

### API Service And Workers

The first-party admin API facade and Supabase Edge Functions may read prompt
definitions and prompt versions using server-side credentials. Service-role
credentials and provider keys must never be exposed to the browser.

## User Flow

1. The administrator opens `/admin/settings`.
2. The protected admin shell verifies the admin session.
3. The page shows a settings navigation with an AI prompts section.
4. The administrator selects a prompt from the prompt list.
5. The page shows the prompt body, active version metadata, variable list,
   selectable version history, and selected version body for that prompt.
6. The administrator edits the prompt body.
7. The editor validates the prompt locally where possible and can request
   server-side validation before save.
8. Unknown variables, missing required variables, empty prompts, and prompts
   above the maximum length block save.
9. The administrator previews the rendered prompt with example variable values.
10. The administrator saves.
11. The API creates a new immutable prompt version and marks it active in one
    transaction.
12. New fabric render jobs and new in-home simulation checkpoints use the new
    active version. Existing jobs and checkpoints keep the version selected when
    they were created.
13. The administrator may select a previous version from history and activate
    it. Activation updates the prompt definition's active pointer and does not
    insert a new prompt version row.
14. The administrator may reset to the seeded default version. Reset updates the
    active pointer to `default_version_id` and does not insert a new prompt
    version row.

## Prompt Variables

Prompt templates use double-brace variables:

```text
{{variable_name}}
```

Rules:

- variable names are ASCII snake_case;
- variable names are case-sensitive;
- no loops, conditionals, function calls, filters, or nested paths are allowed;
- unknown variables are validation errors;
- required variables must appear in the prompt unless the prompt definition
  explicitly marks them as optional;
- the renderer replaces each variable with a precomputed string value from the
  worker context;
- missing runtime values render as the prompt definition's fallback value when
  one exists, otherwise validation fails before provider invocation;
- administrator-entered prompt text is not allowed to access secrets or raw
  private storage paths through variables.

Each prompt definition declares its variables as structured metadata:

```json
{
  "name": "sofa_width",
  "label": "Sofa width",
  "description": "Selected sofa width in metres.",
  "required": true,
  "example": "2.8",
  "fallback": null
}
```

The first implementation should support these variable groups.

### Fabric Render Initial Variables

- `fabric_role_label`: text describing input image 1 as the material source.
- `target_sofa_role_label`: text describing input image 2 as the locked target
  photo.
- `prompt_note_block`: optional per-job administrator note for initial
  generation.

The fabric render initial prompt does not need exact pixel dimensions in the
prompt. Output dimensions remain enforced by worker normalization.

### Fabric Render Refine Wrapper Variables

- `refine_prompt`: per-job administrator refine instruction.

The refine prompt remains a per-job instruction entered from the render
candidate workflow. The settings prompt wraps that instruction and must not
replace the per-job refine field.

### In-Home Room Validation Variables

- `json_contract`: strict JSON shape the provider must return.

### In-Home Room Cleaning Variables

No dynamic variables are required for the first implementation.

### In-Home Corner-Dot Variables

- `expected_dot_count`: `4` for back-wall mode or `6` for corner mode.
- `scene_mode_label`: readable scene mode label.

Back-wall and corner prompts are separate definitions because their instructions
and validator expectations are materially different.

### In-Home Placement Variables

Back-wall placement variables:

- `feedback_block`;
- `room_width`;
- `room_height`;
- `room_depth`;
- `sofa_width`;
- `sofa_height`;
- `sofa_to_room_width_percent`;
- `sofa_to_room_height_percent`;
- `placement_intent`;
- `unit`.

Corner placement variables:

- `feedback_block`;
- `wall_left`;
- `wall_right`;
- `wall_height`;
- `room_depth`;
- `sofa_left`;
- `sofa_right`;
- `sofa_height`;
- `sofa_to_left_percent`;
- `sofa_to_right_percent`;
- `unit`.

`feedback_block` is worker-generated corrective feedback. It is not editable as
separate admin content, but the prompt can choose where that block is inserted.

### In-Home Placement Measurement Variables

- `json_contract`: strict JSON shape the provider must return.

## Data Model

Add a migration that creates prompt definition and prompt version storage.

### `ai_prompt_definitions`

Suggested columns:

- `id uuid primary key`;
- `prompt_key text not null unique`;
- `workflow text not null`;
- `admin_label text not null`;
- `admin_description text not null`;
- `provider_role text not null`;
- `output_contract text`;
- `is_advanced boolean not null default false`;
- `variables jsonb not null default '[]'::jsonb`;
- `default_version_id uuid`;
- `active_version_id uuid`;
- `created_at timestamptz not null default now()`;
- `updated_at timestamptz not null default now()`.

Constraints:

- `prompt_key` must be non-empty and stable;
- `workflow` must be non-empty;
- `admin_label` must be non-empty;
- `variables` must be a JSON array.

### `ai_prompt_versions`

Suggested columns:

- `id uuid primary key`;
- `prompt_definition_id uuid not null references public.ai_prompt_definitions(id) on delete restrict`;
- `version_number integer not null`;
- `body text not null`;
- `body_checksum text not null`;
- `variables_used jsonb not null default '[]'::jsonb`;
- `created_by_admin_user_id uuid`;
- `created_at timestamptz not null default now()`;
- `activated_at timestamptz`;
- `archived_at timestamptz`;
- `is_seeded_default boolean not null default false`;
- `change_note text`;

Constraints:

- one prompt definition cannot have duplicate version numbers;
- `body` must be non-empty after trimming;
- `body` length must stay under the configured maximum;
- `variables_used` must be a JSON array;
- seeded default versions are immutable.

The active version pointer should live on `ai_prompt_definitions` so the system
can switch active versions transactionally.

### Job And Output Traceability

Fabric render jobs should persist:

- `prompt_definition_id`;
- `prompt_version_id`;
- existing `prompt_version` or a derived human-readable label for compatibility.

Fabric render candidates should persist the same prompt-version reference used
by the originating job.

In-home simulation work should persist prompt-version references for every
provider-backed checkpoint or generated output where prompt selection matters.
The implementation may store these references on checkpoint metadata, event
metadata, generated outputs, or a dedicated worker-attempt table, but it must be
possible to determine which prompt version was used for a generated output.

Prompt version references must be admin-only metadata. Public API responses must
not expose prompt bodies or prompt internals.

## API

All routes are protected admin routes behind the first-party Next.js admin API
facade.

### `GET /api/admin/ai-prompts`

Returns prompt definitions with active version metadata:

```json
{
  "prompts": [
    {
      "prompt_key": "in_home.placement.back_wall",
      "workflow": "in_home_simulation",
      "admin_label": "In-home placement: back wall",
      "admin_description": "Prompt used to place a sofa against a back wall.",
      "is_advanced": false,
      "active_version": {
        "id": "uuid",
        "version_number": 3,
        "created_at": "timestamp",
        "is_seeded_default": false
      }
    }
  ]
}
```

### `GET /api/admin/ai-prompts/[prompt_key]`

Returns one prompt definition, its active body, variables, and recent version
history.

### `POST /api/admin/ai-prompts/[prompt_key]/validate`

Request:

```json
{
  "body": "Prompt text with {{variables}}."
}
```

Response:

```json
{
  "ok": true,
  "variables_used": ["room_width", "sofa_width"],
  "errors": []
}
```

Validation errors must identify unknown variables, missing required variables,
blank body, length violations, and malformed placeholders.

### `POST /api/admin/ai-prompts/[prompt_key]/preview`

Renders the prompt body using example values from the prompt definition.

### `POST /api/admin/ai-prompts/[prompt_key]/versions`

Creates and activates a new immutable version.

Request:

```json
{
  "body": "Prompt text with {{variables}}.",
  "change_note": "Tighten sofa scale instructions."
}
```

The handler must validate the body before insertion and activate the new
version in the same transaction.

### `POST /api/admin/ai-prompts/[prompt_key]/versions/[version_id]/activate`

Activates an existing version for the selected prompt.

The handler must verify that `version_id` belongs to `prompt_key`, update the
prompt definition's `active_version_id`, and return the updated prompt detail.
It must not insert a row into `ai_prompt_versions`.

### `POST /api/admin/ai-prompts/[prompt_key]/reset`

Activates the existing seeded default version.

The handler must set `active_version_id` to `default_version_id` and return the
updated prompt detail. It must not insert a row into `ai_prompt_versions`.

## Worker Jobs

### Version Selection

Fabric render job creation selects the active prompt version when the admin
creates the job. The selected prompt version is persisted on the job row. The
worker uses the version on the job row rather than looking up whatever version
is active later.

In-home simulation prompt versions are selected when the relevant durable
checkpoint is created or when the public action commits the work that will need
that prompt. Later admin edits must not change already queued checkpoints.

### Rendering

Workers render prompt bodies with a shared strict renderer before provider
invocation.

The renderer must:

- reject unknown variables;
- reject missing required runtime values unless a fallback is defined;
- replace variables with precomputed strings only;
- avoid passing secrets, private object paths, or raw internal identifiers as
  prompt variables;
- preserve existing provider request contracts, including JSON response format
  fields and image input order.

### Fallback Behavior

Migrations seed every required prompt definition and default version. In live
mode, a missing prompt definition or missing active version is a worker
configuration error and the job or checkpoint must fail with a safe error
message.

Mock provider mode may avoid real provider prompts, but tests should still cover
prompt rendering helpers.

## Environment Variables

No provider key, service-role key, or URL changes are required for this feature.

Implementation may add an optional server-side prompt maximum length
configuration, but the default maximum must be defined in code and should be
safe for current provider limits.

DEV and PROD prompt settings are separate because they live in separate
Supabase environments.

## Acceptance Criteria

- `/admin/settings` is protected by the same admin access boundary as other
  admin pages.
- The admin shell exposes a Settings navigation item.
- The AI prompt settings page lists every seeded prompt definition.
- Selecting a prompt shows its body, active version metadata, variable list,
  version history, and selected version body.
- The editor prevents saving blank prompts.
- The editor prevents saving prompts with unknown variables.
- The editor identifies missing required variables before save.
- The preview renders with example variable values.
- Saving creates a new immutable prompt version and makes it active.
- Selecting a previous version displays that version's body.
- Activating a previous version makes it active without creating a duplicate
  prompt version.
- Reset makes the existing seeded default version active without creating a
  duplicate prompt version.
- Fabric render jobs created after a prompt save use the new active prompt
  version.
- Existing queued fabric render jobs keep their originally selected prompt
  version.
- In-home simulation checkpoints created after a prompt save use the new active
  prompt version.
- Existing queued in-home checkpoints keep their originally selected prompt
  version.
- Generated fabric render candidates and simulation outputs remain traceable to
  the prompt version used.
- Public API responses never expose prompt bodies.
- Browser code never receives service-role credentials, provider keys, private
  storage paths, or worker-only function URLs.
- Tests cover prompt parsing, variable validation, API authorization, version
  creation, worker prompt selection, and admin UI editing.

## Open Questions

- Should every prompt definition be editable in the first release, or should
  strict JSON prompts start as read-only advanced definitions with a separate
  enablement step?
- Should prompt version history display full previous bodies in the first UI, or
  only metadata plus a restore action?
- Should prompt version changes require a short change note before save?
- Should prompt bodies be stored exactly as entered, or normalized for line
  endings before checksum generation?
- Should worker attempt metadata store the fully rendered prompt text, or only
  prompt version id plus runtime variables needed to reconstruct it?
