# Prometeo PR Hub

A Google Apps Script web app that sits on top of the PR team's Google Sheets. Volunteers, AHs, Heads and Mentors each get their own screens. The sheets stay the source of truth, so people can still edit them by hand.

Everything here was tested on a fake in-memory copy of Google Sheets, Drive, Cache, Lock and Triggers. **It has never run on real Apps Script.** Follow "First run" and the pilot below before trusting it with the real sheets.

## What is in the box

- `dist/Code.gs` all server code in one file (paste this into the Apps Script editor)
- `dist/index.html`, `dist/styles.html`, `dist/app.html` the page
- `dist/appsscript.json` manifest (V8, runs as the deploying account, domain-only access, IST)
- `dist/clasp/` the same five files laid out for `clasp push`
- `src/` the real source. Edit these, then run `node tools/bundle.js`
- `tests/` 90+ automated tests, a 66-volunteer load test, a headless-browser UI check

## First run (about 20 minutes)

Use the shared PR Google account, signed in to a browser.

1. Go to script.google.com, make a **New project**, name it "Prometeo PR Hub".
2. Project settings: tick "Show appsscript.json manifest file". Replace its contents with `dist/appsscript.json`.
3. Replace `Code.gs` with `dist/Code.gs`. Add three HTML files named exactly `index`, `styles`, `app` with the contents of the matching `dist/*.html`.
   (Or use clasp: put the script id in `.clasp.json`, then `clasp push` from `dist/clasp`.)
4. Open `Code.gs` in the editor, pick the function **runSetup**, press Run, accept the permissions. It creates the "PR Hub" spreadsheet and logs its link.
5. Open the PR Hub spreadsheet, tab **Settings**, and fill in:
   - `master_sheet_id` the master list of sheet copies (create an empty sheet and paste its id)
   - `daily_data_sheet_id` the "AHs daily calling data" sheet
   - `copies_folder_id` and `backups_folder_id` two Drive folders (the id is the last part of the folder link)
   - `error_email` where crash emails go
   - `admin_rolls` rolls or emails of admins (the first Head's roll is pre-filled)
6. Run **installTriggers** once (10-minute reconcile, daily backup).
7. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone within iitj.ac.in*. Copy the link.
8. **Domain test.** Open the link with `?page=domaintest` added, signed in as a normal team member (not the deploying account). It must say `Signed in as: <their email>`. If it says no email is visible, stop: the deployment or the domain does not allow reading who is signed in, and the site cannot identify people. Tell me and we pick another way.
9. Open the link as the admin Head, register, then add a **copy of a small test sheet** first.

## Pilot before the real sheets

Use a copy of one real tab with a few contacts and 2 to 3 people for a day. Check: a status tapped in the site appears in the sheet; a status typed in the sheet appears in the site within 10 minutes; undo of an assignment; removing a volunteer; the daily report numbers against your own count.

## Rollback

The site never edits your original sheets, only its own working copies. To stop everything: Deploy > Manage deployments > archive, and delete the triggers in the Triggers panel. The `Log` tab in the hub keeps every change, and the daily backup folder keeps copies of the hub.

## How it behaves

- Roles come from the roll number: B26 volunteer, B25 AH, B24 Head, B23 Mentor, switching every 1 July. Anyone else needs an admin to grant a role exception.
- Rows are matched by a hidden Lead ID, never by row number, so sorting a sheet is safe. Six hidden columns are added to each working copy.
- Phone numbers never leave the server except for the person who is assigned that contact. Sheet-adding previews show masked numbers.
- Text starting with `= + - @` is stored with a leading apostrophe so nobody can inject a formula.
- Calls per day come from the last status per contact per day, in IST. Contacts that already had a status at import are not counted as calls.

## Assumptions I made (easy to change)

1. WhatsApp report format, in `src/core/report.js` (`reportText`):
   ```
   Today's Report (19 Dec 2026)

   AH:
   Out of 50 (SRM University), 2 Green / 1 Blue / 2 Red / 2 Yellow

   Volunteers:
   Name:
   Out of 40 (SRM University), ...
   ```
2. Daily data sheet row: Date (ISO), College, Volunteer/AH, Volunteer count, Total, Red, Blue, Green, Yellow, Conversion (green / total as 0 to 1). Tab named after the AH's first name. Check this against your existing rows before the first finalize.
3. College priorities are global and only guide people; nothing blocks an off-list assignment (it shows a note).
4. Priorities are picked with dropdowns, not drag and drop.
5. Heads can add leave for anyone; AHs for their own team.

## Differences from the spec doc

- Colleges are keyed by a short random `college_id`, not `tab_gid`, so renaming or reordering tabs is safe.
- Extra hidden `Follow-up` column; extra `baseline` Log action; a `Priorities` hub tab.
- Client files are `styles.html` and `app.html`.
- Not in version 1: Resources page, Tasks page, follow-up re-call queues, converter prompt page.

## Developing

    npm test          # core + server + bundle tests
    npm run load      # 66 volunteers, 990 calls
    NODE_PATH=/opt/npm-tools/node_modules node tests/ui/shoot.js   # real UI + real server code on fake sheets; screenshots in tests/ui/shots
    node tools/bundle.js
