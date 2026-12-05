# Firestore rules tests

Runs `firestore.rules` against the local Firestore emulator (needs Node and Java). Nothing touches the real database. Run from the repo root:

```
npm install --no-save firebase-tools@13.29.1 @firebase/rules-unit-testing@3.0.4 firebase@10.12.2
npx firebase emulators:exec --only firestore --project demo-fh "node tests/rules.test.js"
```

## End-to-end care migration test

Runs the old v38.25 app and the current app in a headless browser (Playwright) against the emulator: an old parent phone and the tablet sync care data the old way, a v39 parent phone migrates it, and the tablet must lose every parent care item and get "403" when it asks for them directly.

```
npx firebase emulators:exec --only firestore --project family-hub-e8690 "node tests/e2e-care.test.js"
```

## Privacy check (NX 1.0)

Shows, for each kind of account, which shared settings records it can read directly from the database.

```
npx firebase emulators:exec --only firestore --project demo-fh "node tests/privacy.test.js"
```

## Parent notes move (NX 1.0.1)

Runs the old v40.11 app (taken from git commit d689bc4) and the current app against the emulator, following the deployment order: old devices cache the notes; the new rules go live; both parent phones update at once (with the first blanking attempt interrupted); kid, wall and an offline kids device update; a stale old parent phone reconnects; direct database reads; and a rollback to v40.11 code with the new rules kept.

```
npx firebase emulators:exec --only firestore --project family-hub-e8690 "node tests/e2e-notes.test.js"
```
