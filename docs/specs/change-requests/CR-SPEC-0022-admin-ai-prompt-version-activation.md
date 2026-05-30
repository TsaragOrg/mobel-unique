# CR-SPEC-0022 Admin AI Prompt Version Activation

Change Request: CR-SPEC-0022-admin-ai-prompt-version-activation
Status: accepted
Specs: SPEC-0022
Date: 2026-05-22

## Context

SPEC-0022 originally described reset as creating a new prompt version copied
from the seeded default. Early admin testing showed that behavior makes the
version history harder to understand: reset should not create duplicate prompt
bodies, and administrators need a direct way to inspect previous versions and
make one of them active again.

## Change

Update SPEC-0022 so prompt versions remain immutable, but active-version changes
can point to any existing version for the selected prompt.

The admin prompt settings UI must:

- show full bodies for recent prompt versions on the prompt detail screen;
- allow the administrator to select a version from history;
- allow the administrator to activate the selected existing version;
- keep save as the only operation that creates a new prompt version;
- make reset activate the seeded default version instead of creating a copied
  version.

## Impact

- Web: add version-body display and an activate action in `/admin/settings`.
- Admin API: add a protected activate-version endpoint.
- Supabase: add an activation RPC and change reset to update
  `ai_prompt_definitions.active_version_id` to the existing default version.
- Workers: no behavior change; new jobs and checkpoints still freeze the active
  version selected at enqueue time.

## Acceptance

- Saving a prompt still creates one new immutable version and makes it active.
- Activating a previous version does not create a row in `ai_prompt_versions`.
- Resetting a prompt does not create a row in `ai_prompt_versions`.
- Resetting a prompt points `active_version_id` to `default_version_id`.
- Public APIs still expose no prompt metadata or prompt bodies.
