# CR-SPEC-0013 Admin Render Candidate Delete Confirmation Popup

Target spec id: SPEC-0013

## Reason For Change

Admin feedback on 2026-05-20 showed that the current render candidate deletion
confirmation is too easy to miss because it appears inline inside the candidate
row. The admin expects a centered popup before the candidate is deleted.

## Proposed Change

Admin UI behavior:

- keep the existing delete icon visible only for unselected render candidates;
- when the admin clicks the delete icon, open a centered confirmation popup;
- do not delete the candidate on the first click;
- let the admin cancel from the popup without changing the candidate list;
- let the admin confirm from the popup to call the existing delete action;
- close the popup after cancel, successful deletion, or when the render cell
  sheet closes;
- keep the selected/current candidate protected from deletion.

API, database, worker, ZIP export, public catalog, and public simulation
behavior remain unchanged.

## Impact

- Plans: add PLAN-0103 as a focused UI follow-up to PLAN-0101.
- UI: changes only the confirmation placement for the existing candidate
  delete action.
- Tests: update admin UI coverage to prove the first click opens a centered
  popup and confirmation from that popup performs the delete.

## Approval Note

Requested by admin UX feedback on 2026-05-20.
