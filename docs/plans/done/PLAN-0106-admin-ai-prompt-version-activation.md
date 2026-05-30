# PLAN-0106 Admin AI Prompt Version Activation

Plan: PLAN-0106
Spec: SPEC-0022
Change Request: CR-SPEC-0022-admin-ai-prompt-version-activation
Status: done
Owner area: web
Affected packages:

- `apps/web`
- `supabase/migrations`
- `docs/roadmap/web.md`
- `docs/roadmap/supabase.md`
- `docs/roadmap/workflow.md`

## Goal

Make prompt version history operational: administrators can inspect existing
versions and activate one without creating a duplicate version. Reset activates
the seeded default version instead of copying it into a new row.

## Tasks

- [x] Add migration regression coverage for existing-version activation and
      non-duplicating reset behavior.
- [x] Add admin API route-handler coverage for activating an existing version.
- [x] Update Supabase prompt RPCs so activate and reset only move
      `active_version_id`.
- [x] Return version bodies on the protected prompt detail response.
- [x] Add admin settings UI coverage for selecting a historical version and
      making it active.
- [x] Implement version-body preview and activate controls in `/admin/settings`.
- [x] Update relevant specs and roadmaps.
- [x] Run targeted web, migration, and type checks.

## Tests

Targeted checks:

```bash
pnpm --filter @mobel-unique/web exec vitest run src/lib/admin-ai-prompts-route-handlers.test.ts src/app/admin/AdminSettingsPage.test.tsx
pnpm exec vitest run scripts/admin-ai-prompt-settings-migration.test.mjs
pnpm --filter @mobel-unique/web typecheck
```

## Notes

No worker code changes are required. Workers already freeze the active prompt
version at job or checkpoint creation time, so reactivating an older version
only affects future work.
