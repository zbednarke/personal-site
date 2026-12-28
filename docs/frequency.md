# Frequency

Open `/jazz/listen/` from the private Jazz menu. Choose **New episode** and give it a person, a question, or a link. Include the person's name when an X handle is ambiguous. Workbench uses public web research and can work without X credentials. It requires at least two distinct HTTPS citations before it will write a script. Verify the sources and transcript before publishing an episode anywhere.

**Channel** stores a default direction and target length on this device. **Library** lists the most recent 100 requests plus the bundled pilot. Tap a chapter to seek. The waveform is scrubbable. Speed and playback position are local to the browser. System playback controls depend on browser and OS support. Download an MP3 for offline listening or choose the optional chapter video when submitting. The share button sends a private page link, which requires site sign-in.

## Deployment

The existing release includes the page under the private Jazz path. The pilot lives in the private recordings bucket under `workbench/episodes/pilot/` as pilot.json, cover.jpg, pilot.mp3 and pilot.mp4. The generator uses the [Workbench deployment](workbench/README.md) and its existing Cloud Run service, always-allocated CPU, PostgreSQL migrations, private bucket, FFmpeg and signed URLs. Deploy the updated service and static release together with the normal site workflow. Check that WORKBENCH_ENABLED is true.

* Configure WORKBENCH_OWNER_SUBJECT, ANTHROPIC_API_KEY and a model with web search enabled. EPISODE_MODEL defaults to WORKBENCH_MODEL. Allow the web search tool in the provider console.
* Enable Cloud Text-to-Speech for the Workbench project's service identity. The worker uses application default credentials. EPISODE_VOICE defaults to en-US-Neural2-J. New narration uses Google synthesis. The pilot was produced separately using Sound.
* Create a key per agent in **Agents**, save it as EPISODE_SUBMIT_TOKEN in its secret store, and revoke it from the same panel. Only digests are retained. The separate Codex credential lives in Secret Manager as frequency-codex-submit with its SHA-256 hex digest in the Workbench EPISODE_SUBMIT_SHA256 setting. Remove that setting to revoke Codex access. Never give agents a gateway credential or Google session cookie.
* Test a signed-out visit, then sign in and request a short episode. Verify the chapter timestamps, source links, audio seek and both downloads. The pilot is static and cannot validate provider setup.

The topic is sent to Anthropic for research. The topic, direction and research are used to write the script. Spoken text is sent to Google. Avoid secrets in briefs. Workbench counts model tokens against its monthly budget and checks it before each call. Individual calls can cross the cap. Search, speech, storage and compute charges are separate. Submissions share a limit of one active request and three finished episodes per owner per rolling 24 hours, with a hard ceiling of six attempts including errors. The worker has 14 minutes. A restart can interrupt production. Jobs still unfinished after 15 minutes appear as failed. Check Library before resubmitting. An optional video failure leaves the audio available. There is no automatic social publishing.

## Agents

For an owner-reviewed request, send a link to `https://zachbednarke.com/jazz/listen/?topic=URL_ENCODED_TOPIC`. Opening a link never incurs a charge. For unattended creation use the Workbench Cloud Run service URL directly, with the submission secret in the agent's environment. The browser route behind Google sign-in is separate.

```sh
WORKBENCH_URL=https://workbench-331771642948.us-central1.run.app
curl --fail-with-body "$WORKBENCH_URL/v1/workbench/episodes" \
  -H "Authorization: Bearer $EPISODE_SUBMIT_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"topic":"Erwin Coumans https://x.com/erwincoumans","direction":"Start with one failed experiment and explain what changed.","minutes":10,"video":true}'
```

A successful response is HTTP 202 with id, status and url. Give the owner that URL. It shows progress and opens the player when ready. The machine token grants no read access. Minutes must be an integer from 5 through 20 and is an approximate target. Direction and video are optional. Specify direction explicitly for API submissions since device preferences stay in the browser.

### Submitting from an agent

Use `python3 tools/frequency/submit.py "Topic or URL" --minutes 10 --video` with EPISODE_SUBMIT_TOKEN in the agent’s secret store. The command returns the private playback URL. Omit --video for audio alone. Use --direction to set the angle.

In the connected Codex Cloud environment, use `python3 tools/frequency/submit.py --cloud-job "Topic or URL" --minutes 10 --video`. This route requires google-auth, requests, the configured Google Cloud identity, and access to run the frequency-submit job in us-central1. The job reads its own submission secret. Its environment override BRIEF holds the request JSON. Keep sensitive information out of the brief. Do not grant agents Cloud Run administration or personal site gateway access. Use the individual submission keys above for external clients.

## Development

Use the authenticated Workbench proxy for both pilot assets and production requests. Browser calls use the same-origin Workbench proxy. From jazz-api, run `go test ./...`. Set TRUMPETS_TEST_DATABASE_URL to a disposable PostgreSQL database and run `go test -run TestEpisode -v .` with FFmpeg and DejaVu fonts installed to exercise the background job with fake provider responses.
