# PLAN-0108 Hide Admin Prompt Version History

Plan: PLAN-0108
Spec: SPEC-0022
Change Request: CR-SPEC-0022-hide-admin-prompt-version-history
Status: done
Owner area: web
Affected packages:

- `apps/web`
- `docs/roadmap/web.md`

## Goal

Keep the admin AI prompt settings page focused on active prompt editing by
removing visible prompt version history from the frontend.

## Tasks

- [x] Update admin settings tests first so loaded prompt details with multiple
      versions must not show active version labels, version entries,
      historical prompt bodies, version feedback text, or the activate-version
      action.
- [x] Run the focused admin settings test and confirm it fails for the current
      visible version-history UI.
- [x] Remove client-side selected-version, active-version, and
      activate-version UI from `apps/web/src/app/admin/AdminSettingsPage.tsx`.
- [x] Update admin settings copy so save feedback does not mention prompt
      versions.
- [x] Remove version-history-only CSS selectors from
      `apps/web/src/app/globals.css`.
- [x] Run the focused admin settings test and confirm it passes.
- [x] Run the focused web typecheck.
- [x] Update `docs/roadmap/web.md`.
- [x] Move this plan to `docs/plans/done` when verification passes.

## Tests

Targeted checks:

```bash
pnpm --filter @mobel-unique/web exec vitest run src/app/admin/AdminSettingsPage.test.tsx
pnpm --filter @mobel-unique/web typecheck
pnpm spec:check
```

## Roadmap

- `docs/roadmap/web.md`

## Notes

This plan intentionally keeps API and Supabase behavior unchanged. Immutable
prompt versions remain useful for traceability, while the admin settings screen
no longer renders the growing history list.

## Closure

Completed on 2026-06-08. The frontend no longer displays prompt version
history, active prompt version numbers, historical prompt bodies, or
activate-version controls. Save feedback now avoids version wording.

Follow-up on 2026-06-08: AI prompt list card labels were explicitly aligned to
the left edge so the global button centering rules do not visually center the
prompt names inside the cards.
