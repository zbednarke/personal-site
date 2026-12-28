# zachbednarke.com

Personal site: [zachbednarke.com](https://zachbednarke.com).

For ongoing Jazz work, start with the [Jazz workflow guide](docs/jazz-workflows.md):
implementation map, film reproduction, pitch overlays, hosting, storage and next experiments.

The hero is my name written as a function on the sphere and rebuilt from
its spherical-harmonic expansion as you scroll: 8,281 coefficients
synthesized live in the browser with a stable Legendre recurrence,
checked against SciPy reference values on every page load, and rendered
as a dot lattice on a 2D canvas. No WebGL, no frameworks, no build step.

- `index.html`: the site
- `assets/zach/sh.js`: real spherical-harmonic synthesis in JS
- `assets/zach/widget.js`: the scroll-driven renderer
- `assets/zach/data.js`: coefficients and verification reference values
- `jazz/index.html`: The Jazz Project dashboard at `/jazz/`
- `assets/jazz/`: campaign data, interactions, styles, and social preview

The Jazz Project is also framework-free. Progress is stored privately in the
`jazz_project` PostgreSQL database on Parabolio, with browser storage retained
as an offline cache and retry queue. Progress can still be exported or imported
as JSON. The page tracks practice time, skill-tree levels, repertoire stages,
scene milestones, and real-world boss fights.

`jazz-api/` contains the independent Cloud Run service, database migration, and
tests. It also brokers browser audio recordings into a dedicated private GCS
bucket. Recording metadata stays in PostgreSQL; audio bytes stay in object
storage. Practice sessions group session-wide notes, structured off-mic
activities, and their associated recordings. New browser takes are captured as
48 kHz / 24-bit mono lossless WAV files. An optional live effects chain
(reverb, delay, drive, auto-wah, harmonizer, autotune, auto-chord pad) runs in
Web Audio during a take; when enabled, the take also stores a processed
"FX mix" WAV (first hour of the take) alongside the untouched dry master. The
FX capture is best-effort: if it fails at any stage the dry take still saves.

The recordings bucket remains private. Explicit per-asset share actions create
permanent opaque bearer links on `zachbednarke.com`; each visit resolves through
the API to fresh short-lived storage access, so shared URLs stay stable without
publishing the rest of the archive.

The daily guide is stored as dated practice blocks within an active practice
session. Each block keeps its own instructions, autosaved notes, synchronized
recording-derived practice time, and up to twenty categorized recordings with
cloud-synced notes on each take. Live
takes include an on-page waveform and concert-pitch chromatic tuner. A compact
review area keeps recent session notes and playable recordings close to the
daily guide.

The Guide Tone Reflex tool uses the selected browser microphone to grade thirds
and sevenths against a chord-only Blue Bossa roadmap. It supports written pitch
for B-flat trumpet or concert pitch, learn-at-your-own-pace and tempo-following
modes, and synchronized drill attempts. Time in the tool is attributed to the
corresponding daily practice block and appears in the normal session and archive
totals.

Repertoire (`/jazz/#repertoire`) tracks the set list: ten ballads learned
deeply (melody by ear in two keys, lyrics, one transcription), upbeat set tunes
and current pop, with goal progress, pace toward the spring target and a
"could I hold a set tonight" check. Tunes link to practice sections, so time,
notes and takes on a linked section become the tune's history without manual
entry, and Practice now adds a linked section to today's plan.
Each tune also has a private sheet-music library. PDF uploads record the part
and usage provenance, live in the private media bucket and open through signed
links; an original B-flat blues practice chart is included with the starter set.

The private paths (`/jazz/`, `/trumpets/`, `/commonplace/`, their assets and
APIs) use Sign in with Google. Caddy asks the loopback
`jazz-auth` service (`jazz-api/cmd/jazz-auth`) to check each request: a signed
session cookie (30 days by default) passes, a signed-out page load goes to
`/auth/login`, and a signed-out API call gets a 401 JSON response that the pages
turn into a "Signed out. Sign in again" banner; there is no Basic Auth dialog.
Only the Google accounts listed in the server's allowlist get in, and the API
still sees the same single user, so existing data is unchanged. A password form
exists as an off-by-default fallback. `deploy/jazz-auth.md` covers the design,
the one-time Google setup and the installer; `deploy/Caddyfile.jazz.example`
documents the routes and privacy headers. Client secrets, password hashes,
signing keys and gateway credentials do not belong in this repository.

`/686/` is the private 686 Culpable Ember voice demo. It renders the monitor as
a detailed animated WebGL model, captures the device's default microphone in the
browser, and sends each turn through authenticated server-side transcription,
Gemini dialogue, and the cloned ElevenLabs voice. Provider credentials never
reach browser JavaScript. Its page, assets, and `/686/api/*` proxy inherit the
same Google sign-in gate as Jazz.
Gemini text streams to the page as it is generated; completed sentences feed
ElevenLabs, whose 24 kHz PCM audio plays incrementally through Web Audio. The
latency readout measures from submission (microphone release for voice) to the
first audio playback, including transcription, dialogue, and synthesis. The
existing MP3 and non-streaming response API modes remain available. The deployment workflow
applies and verifies immediate proxy flushing for the 686 route.

The repeatable browser check in `tools/686/e2e.py` runs the full WebGL page,
MediaRecorder, and Go API against delayed provider fixtures. It checks incremental
playback, microphone transcription, and recovery after a failed turn. Build the
API with `go build -C jazz-api -o /tmp/ember-api .`, then run
`python3 tools/686/e2e.py --api-binary /tmp/ember-api` (requires Python Playwright
and Chromium). Add `--live-elevenlabs` and/or `--live-gemini` with the matching
provider keys to test live services; those modes incur provider usage.

## Local Jazz development

Run `./dev.ps1` from PowerShell, then open
`http://localhost:4173/jazz/` or `http://localhost:4173/686/`. Localhost deliberately has no login prompt. The
development server reads the Jazz gateway credential from Google Secret Manager
at startup and proxies API calls to the production Jazz service as user `zach`.
This means local edits use the same PostgreSQL records and private GCS recording
bucket as the live page without exposing a database URL, cloud credential, or
gateway secret to browser JavaScript or saving one in the repository.

For a provider-backed 686-only test without Postgres or other GCP services,
start the API with `EMBER_DEV_ONLY=1 PORT=8086 go run .` from `jazz-api/`, then
run `jazz-dev` with `JAZZ_DEV_API_URL=http://127.0.0.1:8086` and
`JAZZ_DEV_ALLOW_HTTP_UPSTREAM=1`. The API binds to loopback only; the dev proxy
will not allow plain HTTP to a non-loopback host.

## Private trumpet research

`/trumpets/` is the Trumpet Observatory: accumulated listings, daily signals,
price/status history, source coverage and private ratings/notes/preferences.
It reuses the Jazz Go/Postgres/gateway service. The daily runner searches across
specialist and international sources and rechecks active offers; the existing
ChatGPT search can read the private profile and submit verified daily reports.

The **Horn inspiration** board (`/trumpets/#inspiration`, linked from `/jazz/`)
captures trumpet links, screenshots and photos in a paste, privately.

See [Trumpets setup, API, privacy, tests and screenshots](docs/trumpets/README.md).
`./dev.ps1` also serves `http://localhost:4173/trumpets/` through the existing private
production proxy. Deployment must protect the Trumpets page/assets/API in Caddy;
the daily workflow needs server-side machine auth and runner secrets before enabling.

## Commonplace

`/commonplace/` is a private archive of Moments: conversations with friends,
the ideas in them, and dreams. Originals (screenshots, verbatim text, voice
memos, Discord messages, links) are kept exactly as received; the margin
(pencil suggestions you keep, edit or erase, and notes in your own ink) stays
separate; provenance (who, where, when, the hour and its time zone) is always
shown, and the hour lights the page. It has capture, search, threads, an Idea
space and imports (a one-time Discord import and Moment bundles). See
[docs/commonplace/README.md](docs/commonplace/README.md). It reuses the Jazz
Go/Postgres/GCS service, privacy headers and sign-in.

## Tests

The browser code uses Node's built-in test runner, so there is no
`package.json` or install step (Node 22+):

```sh
node --test assets/jazz/*.test.js assets/trumpets/*.test.js assets/commonplace/*.test.js
cd jazz-api && go test ./...
```

Database-backed Go tests run when `TRUMPETS_TEST_DATABASE_URL` /
`JAZZ_LAYOUT_TEST_DATABASE_URL` point at a disposable Postgres. CI
(`.github/workflows/trumpets-tests.yml`) runs all of the above on every pull
request and push to `main`, plus the trumpet adapter and browser checks and the
Commonplace browser check (`tools/commonplace/browser-check.cjs`, fictional data).

## Frequency

[Frequency](docs/frequency.md) at `/jazz/listen/` is a private audio channel with a playable pilot, research and narration jobs, optional MP4 export and an agent submission API.
