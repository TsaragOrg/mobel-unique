# PLAN-0105 Admin AI Prompt Settings

Plan: PLAN-0105
Spec: SPEC-0022
Related specs: SPEC-0006, SPEC-0007, SPEC-0009, SPEC-0010, SPEC-0013
Status: done
Owner area: web
Affected packages:

- `apps/web`
- `packages/shared`
- `supabase/migrations`
- `supabase/functions/fabric-render-worker`
- `supabase/functions/in-home-simulation-worker`
- `docs/roadmap/web.md`
- `docs/roadmap/supabase.md`
- `docs/roadmap/image-worker.md`
- `docs/roadmap/shared.md`
- `docs/roadmap/workflow.md`

## Goal

Implement protected admin AI prompt settings so administrators can edit
versioned prompt bodies, use approved variables, preview rendered prompts, and
have new AI generation work use the selected immutable prompt version.

## Tasks

- [x] Add failing shared prompt-template tests for variable parsing,
      unknown-variable rejection, missing required variables, preview rendering,
      and malformed placeholder handling.
- [x] Implement the shared prompt-template parser and renderer.
- [x] Add failing migration source tests for `ai_prompt_definitions`,
      `ai_prompt_versions`, seeded defaults, active/default pointers, and prompt
      version references on generated-work tables.
- [x] Add Supabase migrations for prompt settings tables, seeded prompt
      definitions, seeded default versions, and prompt version traceability.
- [x] Add failing admin API route-handler tests for authorization, list, detail,
      validate, preview, version creation, reset, and safe response boundaries.
- [x] Implement the admin prompt settings store and `/api/admin/ai-prompts/*`
      routes in `apps/web`.
- [x] Add failing fabric render worker tests proving job-selected prompt
      versions are rendered and later active prompt edits do not affect existing
      jobs.
- [x] Update `fabric-render-worker` to load and render the job-selected prompt
      version for initial and refine wrapper prompts.
- [x] Add failing in-home simulation worker tests proving checkpoint-selected
      prompt versions are rendered and later active prompt edits do not affect
      existing checkpoints.
- [x] Update `in-home-simulation-worker` to select, persist, load, and render
      prompt versions for provider-backed checkpoints.
- [x] Add failing admin UI tests for `/admin/settings`, prompt selection,
      variable insertion, validation errors, preview, save, reset, and version
      metadata.
- [x] Implement `/admin/settings`, admin shell navigation, dashboard entry, and
      responsive prompt editor UI.
- [x] Update relevant roadmaps.
- [x] Run the quality gate.

## Tests

Add or update these test groups before implementation:

- shared prompt renderer unit tests;
- migration source tests for prompt settings schema and seeded data;
- admin API route-handler tests;
- fabric render worker prompt selection tests;
- in-home simulation worker prompt selection tests;
- admin settings page tests.

Narrow checks during implementation:

```bash
pnpm --filter @mobel-unique/shared test
pnpm --filter @mobel-unique/web test -- src/lib/admin-ai-prompts.test.ts src/lib/admin-ai-prompts-route-handlers.test.ts src/app/admin/AdminSettingsPage.test.tsx
pnpm spec:check
```

Broader checks before completion:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Roadmap

Update:

- `docs/roadmap/web.md`
- `docs/roadmap/supabase.md`
- `docs/roadmap/image-worker.md`
- `docs/roadmap/shared.md`
- `docs/roadmap/workflow.md`

## Notes

- Existing prompt constants should be seeded as default prompt versions before
  worker runtime reads from database-backed prompt settings.
- Prompt bodies are admin-editable, but provider keys, model choices, output
  JSON contracts, storage paths, queue names, retry budgets, and service
  credentials remain server-side implementation details.
- Existing queued jobs and checkpoints must keep their originally selected
  prompt version.
- This implementation pass wires fabric render job prompt selection/rendering
  and in-home simulation checkpoint prompt selection/rendering.
