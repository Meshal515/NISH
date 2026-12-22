# NISH Beta 56: Download acceptance

This is separate from the x86 Android save-bridge fixture. A release is not
verified by that fixture, a successful APK install, or these driver's tests.

## Run against the real app

Use a disposable **native ARM64 Android emulator** with the actual candidate APK
already installed, or do a separately approved lab-device run by hand. The ADB
driver refuses a physical device, a non-product APK/package, an x86 primary ABI,
an unknown build fingerprint (SHA-256), and ambiguous or disabled controls.
It does not install, sign in, seed app internals, change permissions, or attach
to a user's phone. Keep a disposable emulator/profile and synthetic data only.

1. Build the integrated candidate APK and retain its SHA-256 and source commit.
   Open NISH and use a disposable project and synthetic-only model session.
   The stock setup check in `tools/nish/test-emulator.sh` runs x86 and explicitly
   does not execute the shipped ARM64 engine; it cannot satisfy this gate.
2. Start a real conversation, submit the prompt through NISH, and exercise the
   product generation/delivery tool. Prefer a replay provider configured in an
   isolated QA build (see `engine/scripts/scenarios/t3.ts` for its existing
   devReplay style); if not available, use an already authorized disposable QA
   provider, never an owner's credentials. Do not replace the real app server,
   inject rendered DOM, or call the Download function from JavaScript manually.
3. Assign each output a fresh unique basename
   `nish-download-qa-<run_nonce>-<case>.<ext>`. For an action repeated in another
   UI, generate a second name. Keep canonical source bytes privately at the lab
   so you have their expected SHA-256 and byte size; do not put bytes, asset
   URLs, grants, or UI logs into the repository. For inline HTML, the canonical
   representation is the generated attachment **after** NISH's HTML render tool
   inserts its bootstrap and any allowed local images, not the pre-render input.
   Use distinct HTML names for the inline and expanded cases. Verify saved HTML
   still shows the fixture marker and the PDF still opens at the expected pages.
4. Select Downloads in Android Files when setting up the disposable profile
   (DocumentsUI remembers the last folder). Bring the exact synthetic row,
   preview or context menu to the screen. Each drive below requires the actual
   accessible label (visible text or content-description, Arabic or English).
   For a missing command, record the route and what the APK actually showed;
   don't substitute a different control.

```sh
python3 android_product_download.py \
  --serial emulator-5554 --package app.nish.hub.beta --apk-sha256 "$APK_SHA" \
  --filename nish-download-qa-b2a7ef80-pdf-receipt.pdf \
  --trigger 'Download nish-download-qa-b2a7ef80-pdf-receipt.pdf' \
  --outcome saved --expected-size "$ARTIFACT_BYTES" --expected-sha256 "$ARTIFACT_SHA"
```

Run cancellation with `--outcome cancelled`, and a genuine denied/revoked asset
with `--outcome denied --error-label 'Could not save file'` (the exact confirmed
localized label for the entry point). A denied case must visibly fail after
DocumentsUI, not silently save an empty or partial file. A file inaccessible
before the transfer must not show an enabled Download control; record that
case before running any tap. The script verifies the path in Downloads and
does not delete any prior result. For user-facing proof, capture only the
synthetic test flow including the matching filename and the opened result.

### Required route matrix

| Route from a user's point of view | Seed and action | What counts |
|---|---|---|
| HTML produced inline | Ask the model to render HTML through the existing render tool; use Download HTML | Native picker, canonical prepared HTML exact bytes, open marker |
| Same kind of HTML in full preview | Expand a second rendered attachment, use its Download control | Same artifact ID from timeline to preview, valid bytes and open result |
| PDF typed reply receipt | Ask model to produce and deliver a valid 1-page PDF attachment; use its Download | Native picker and exact bytes |
| PDF attachment preview | Open a second typed receipt, then Save file | Native picker and exact bytes |
| PDF and HTML linked from a generated reply | Use a standalone file link for each file in the project, not an uploaded receipt | Each link card's icon calls Android, original workspace bytes preserved |
| Files Hub | Open Files, pick a different attached workspace file; use its icon | Same fresh grant and authorized original bytes |
| Workspace preview Save | Open PDFs and a sufficiently large text file via a workspace path | Native picker and byte parity for each preview-specific button |
| Images and videos | Use the parent app's Save image/Save video control on synthetic PNG and MP4 | Correct changed Android behavior; no browser anchor fallback on Android |
| Rendered SVG data URI | Expand a sanitized inline SVG and use Save image | Identical decoded UTF-8, including Arabic, # and %, without a fake grant |
| Cancel and denied | Close actual picker once; revoke or remove synthetic source for another case | No usable artifact, actual denial visible, cancellation unreported as failure |
| Browser / Windows | Exercise the equivalent visible output routes in Chromium and actual Windows preview | Downloaded files open and match; report the environment and source |

Downloading a generated .md **file** is in scope; generating a markdown export
from a plan, theme Export, Share, iframe-owned export operations and IME are out
of scope. Do not log private asset tokens or share receipts beyond QA.

## Follow-up design, not enabled here

Keep one download descriptor (basename, source kind, media type, optional known
size) across conversation, preview and Files Hub. Let the transport report a
separate saved / cancelled / rejected outcome, never have a browser anchor
claim bytes written, and use the existing authorization and per-device picker.
Large workspace assets are streamed on Android already; a large image/video in
the context menu still materializes a validated Blob. Stream those only with
the existing HTML-response rejection and no relaxation of the signed asset or
frame checks. Keep QA failures labeled by stage (control, picker, authorization,
HTTP bytes, local write) so a mock cannot accidentally approve a release.

## Evidence available here

`git apply --check` and isolated Node tests against exact Beta55 Git blobs cover
picker invocation order, ready→stream→finish, actual HTTP bytes with a simulated
receiver, offline/permission failure, cancellation and the unaffected browser
path. Python tests cover the Android driver's guards only. None of those is an
executed Android product result. Keep the Android APK acceptance gate OPEN until
the matrix passes on the real candidate, and label device versus emulator.
