# CR-SPEC-0022 Hide Admin Prompt Version History

Change Request: CR-SPEC-0022-hide-admin-prompt-version-history
Status: accepted
Specs: SPEC-0022
Date: 2026-06-08

## Context

SPEC-0022 currently allows administrators to inspect previous prompt versions
from `/admin/settings`. After repeated prompt saves, the visible history grows
without a useful stopping point for the current admin workflow. The immutable
version rows are still needed for traceability, but the settings screen should
stay focused on editing the active prompt and on the allowed variables.

## Change

Update SPEC-0022's admin UI behavior so prompt version history is not displayed
in the browser-facing settings page.

The admin prompt settings UI must:

- keep showing the selected prompt body from the active version;
- keep showing prompt metadata and allowed variables;
- keep allowing validation, preview, save, and reset;
- stop showing active prompt version labels or numbers;
- stop showing prompt version history;
- stop showing historical prompt bodies;
- stop exposing an activate-version action in the page.

## Impact

- Web: remove version-history controls from `/admin/settings`.
- Admin API: no required change. The existing protected version endpoints may
  remain available for server-side workflows and regression coverage.
- Supabase: no schema or RPC change.
- Workers: no behavior change; jobs and checkpoints still freeze the active
  prompt version selected at enqueue time.

## Acceptance

- The settings page never displays `Version N` prompt-history entries.
- The settings page never displays the active prompt version number.
- The settings page never displays historical prompt bodies.
- The settings page never displays the activate-version action.
- Save feedback does not mention prompt versions.
- Saving a prompt still creates a new active immutable version.
- Reset still activates the seeded default version.
- Public APIs still expose no prompt metadata or prompt bodies.
