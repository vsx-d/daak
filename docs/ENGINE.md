# Engine extraction milestone

Approved 30 December 2026: hybrid GHOSTLINK compatibility, multiple active sessions, and owner-authorized reuse of GHOSTLINK source under Daak's MIT license, respecting third-party terms. Reference `vsx-d/ghostlink@23c4d19fe2fe3c601f0919bbed0105e721ea4075`. No original interface, visual assets, or HTML are reused.

`src/engine/protocol/` retains the tested v3.1 identity, relay, binary/legacy file, transport and file-negotiation modules. Identity storage is namespaced to Daak and contact URLs use the new origin. The typed protocol bridge currently isolates these classic-script globals; proper ESM conversion is a follow-up. PeerJS is installed as an npm dependency (1.5.4; see its package license), QR generation uses npm `qrcode`, and other runtime dependencies have their own upstream licenses. No original vendor bundle or QR artwork is copied.

`DaakEngine` stores sessions in a map rather than shared `conn` globals; each has its own transport, file manager, timers, message buffer, state, recovery secret and file budget. Temporary modern four-digit codes use the v3.1 local BroadcastChannel and network route formats. Legacy two/three-digit codes are rejected rather than skipping explicit modern consent. Permanent mode retains the transport-bound P-256 proof and separate signed presence routes. Mode changes are blocked while any session is active. A permanent identity is new for this origin; it is not migrated from the original site.

Recovery uses the v3.1 HMAC secret, roles, nonce and transport context, plus permanent proof when applicable. Incoming retries require a matching prior live consent and time limit. The same session budget is retained during recovery; files are not resumed. Legacy peers still receive reliable-channel strings; Daak peers negotiate compatible versioned message packets with shared IDs. These are not delivered/read receipts. Text messages are retained locally, including after a session ends. No server history, offline messages or background push. Presence uncertainty is shown as unknown. Private TURN settings live in memory only.

The conversation row is now keyed to the peer route for the lifetime of the app: an inactive row is reused when reconnecting, instead of creating duplicates. An authenticated automatic recovery preserves messages and ongoing consent within the existing recovery window. An intentional end, rejection, or expiry retains local messages; the next connection to that row requires fresh consent. Permanent dialing waits for the new messaging route to register after a mode switch; signed presence is not sufficient to assume registration. Verified incoming requests receive a review prompt even when another chat is selected.

## Validation

Protocol unit tests and Chromium same-browser integration passed, including consent, two concurrent sessions, isolated messages, byte-for-byte binary transfer, theme and mobile layout, and local history retention on disconnect.

The temporary reconnect/decline/retry regression and separate-profile permanent identity, signed presence, request presentation, and recovery regressions passed with the test-only simulated data channel. The latter uses real Web Crypto with synthetic transport fingerprints, not real WebRTC. `tests/network_smoke.py` also runs against a loopback PeerServer in the `integration` build; the current execution environment could not gather ICE candidates, so actual WebRTC remains unverified here. Only the ordinary production build is intended for deployment.

Still required:

- Real WebRTC on isolated profiles, cross-device networks, GHOSTLINK v3.1 interoperability (including recovery and file capability negotiation), mobile PWA permissions, notification deduplication and service-worker updates. The execution environment could not reach public signaling.
- Review protocol failure handling, rate limits, memory pressure, storage clearing, security/CSP, and license notices before production release. The implementation is a development milestone, not an independently audited product. No claim of universal cross-network operation.


## Local identity and history update — 30 December 2026

- First-run username and optional cropped raster avatar are saved in browser localStorage. Profiles are transmitted only after consent and, for permanent peers, signature verification. Contact aliases remain user-controlled; the remote username and avatar are stored separately. Profile and history extensions do not replace GHOSTLINK authentication.
- New Daak clients exchange typing signals (no draft text), shared-ID text messages, and explicitly approved history transfers in eight-message batches. Older clients continue receiving strings. History synchronization for legacy messages may show duplicates because legacy strings lack shared IDs.
- Up to 400 recent message and call timeline entries per conversation are retained in local storage, subject to browser quota; quota failures are surfaced. No attachment blobs, drafts, recovery secrets, or private keys are included in the history records. Browser storage is not encrypted at rest. A permanent peer can reconnect to its existing row. A temporary conversation is archived when reloaded; a new temporary connection is not automatically associated with an old code.
- Deleting a session disconnects it and removes its local transcript; the other peer's copy and a separately saved contact are unaffected. Approved history sharing copies messages to the peer and cannot be revoked remotely.
- Source metadata is untrusted and bounded. New profile, typing, and history packets are handled only inside accepted sessions. Further real WebRTC and legacy-client interoperability checks remain required.

## Dual signaling — development milestone, 30 December 2026

```mermaid
flowchart TD
  UI[Daak UI] --> GL[GHOSTLINK engine]
  GL --> SM[Signaling manager]
  SM -->|Primary| TN[Trystero 0.27.0 + Nostr]
  SM -->|Fallback| PJ[PeerJS]
  PJ --> RTC[WebRTC]
  TN --> RTC
```

- Same-browser temporary pairing still tries BroadcastChannel first. For network sessions, **Trystero/Nostr is primary**. PeerJS stays registered as a standby listener for older GHOSTLINK peers and automatic fallback. Trystero gets a 12-second discovery window when PeerJS is registered, or up to 18 seconds otherwise. Only pre-open discovery/channel errors allow one PeerJS fallback per attempt (up to 5 seconds for registration plus 8 seconds to open). Declines, failed identity proofs and expired consent never become new requests. Recovery uses the same order and original session, authentication, resume window and local history. Standby registration retries do not tear down a healthy primary listener or its probes.
- A separate lazy-loaded Nostr module starts registering immediately after onboarding or on returning-user startup. It uses three public relays from Trystero's deterministic relay selection; no app messaging server or database is added. The listener joins an invisible inbox derived from the current temporary route or permanent identity ID. A caller enters the target's inbox only when dialing or probing. The application does not offer group rooms or broadcast chat data. Trystero participants may discover one another at the transport layer, and public relay metadata is observable: the inbox is not a password or proof of identity. Private shared-secret pairwise rendezvous is now layered on top (see below).
- All chat, profile and control packets are addressed to a specific direct peer and logical session ID. Permanent identity and presence are verified using the actual DTLS fingerprints, not a room label or Trystero ID. Incoming Nostr and PeerJS connections pass through the same consent checks. An absent or unverified peer is not falsely reported online; failed discovery means unknown. Signed mutual-save auto-connect retains the existing opt-out and deterministic dialer rules.
- The initial outgoing-room policy allowed 16 plus the local inbox (now 25 total including warm pairs), with 5 seconds of idle reuse after a probe or connection; presence probes retain the three-concurrent cap and try Nostr first when ready. After a primary discovery miss, a subsequent presence scan can use a registered standby during a 30-second cooldown (45 seconds while hidden); actual chat attempts still use Nostr first. Signed card previews also prefer Nostr and fall back only when the primary preview did not complete. Temporary chats remain ephemeral at the connection level; text history is local as previously implemented. No offline delivery or guaranteed background operation when the browser suspends a page.
- Dedicated binary-channel/legacy file negotiation and configured TURN are still the GHOSTLINK protocol. Cross-network ICE, TURN, binary transfers over native Trystero WebRTC and mobile browser suspension require physical-device verification.

### Reproduce validation

The normal build does not include the test RTC pipe. The local test relay implements a loopback-only NIP-01 subset, without persistent events or public service access. For an unrestricted development machine, run the Nostr integration test with no simulation flag to use real WebRTC:

```sh
npm ci
npm test
npx vite build --mode nostr-integration --outDir dist-nostr-integration
node tests/nostr-relay.mjs
# in another terminal:
npx vite preview --outDir dist-nostr-integration --port 4175
# in another terminal:
python tests/nostr_smoke.py
```

For sandbox CI with no usable ICE candidates, set `DAAK_RTC_SIMULATION=1` for both the relay process and browser test. Trystero's actual Nostr discovery, signaling events, action framing and GHOSTLINK application protocol still run, but the test pipe provides synthetic DTLS fingerprints instead of native WebRTC. The `hybrid-integration` mode adds loopback PeerJS on port 9000. The `hybrid-simulation` mode uses the real Trystero signaling implementation with simulated WebRTC and simulated PeerJS channels; run `tests/hybrid_priority_smoke.py` against it with both local relays and the RTC pipe running. The test verifies Trystero is chosen even when PeerJS is available, rejection does not cause a second request, and a Nostr-unreachable peer is reached through PeerJS. No test mode is deployed.

### Local performance comparison

Baseline: local dev HEAD `1e2e05d`, before the hybrid change. Current: production build after integration. Vite reported (decimal KB, gzip):

| Asset | Baseline | Hybrid |
| --- | ---: | ---: |
| Initial JavaScript | 138.45 | 140.47 |
| Deferred Nostr/Trystero chunk | — | 60.98 |
| CSS | 8.28 | 8.28 |
| Total JS after backup warms | 138.45 | 201.45 |

A cold-onboarding lab smoke test used interleaved fresh Chromium 131 profiles, localhost, service workers blocked and software rendering; three runs per build. Median desktop FCP was 392.6 ms baseline vs 388.9 ms hybrid; DCL 98.7 vs 92.7 ms. At a 390×844 viewport and 4× CPU throttling, DCL was 212.9 vs 256.6 ms; FCP 616.1 vs 681.2 ms (one hybrid run did not report paint in the sampling window, so its median uses two samples). This is a small, noisy local benchmark, not a production Lighthouse score or a physical phone test. The deferred transport adds approximately 2 KB to initial compressed JS; after it warms, overall JS is approximately 45% larger. Public network connection latency and battery use are not measured here.

Next performance priorities: avoid broadcasting full engine snapshots for each heartbeat/RTT change; preserve message list references and memoize chat rendering; profile sidebar blur/gradient GPU cost on actual mobile hardware; move growing history and image blobs to IndexedDB; lazy-load noncritical QR/profile features. Measure successful connection latency, fallback rate, reconnection time and long tasks on real Wi-Fi/mobile data before tuning any discovery race.

## Local refinement: identity cards, receipts, and performance

- Signed QR contact-card format: `#contact=<pub>&name=<username>&sig=<signature>` (ECDSA P-256/SHA-256; domain-separated canonical JSON). Key-only links remain valid. Signed link holders may request a photo through the presence protocol, and verify the responder's DTLS-bound identity before displaying it. No avatar bytes are encoded in QR.
- `daak-cap-v2` negotiates trustworthy mutual-save inline imagery on an authenticated live link; `daak-photo-start/chunk/end/ok-v1` use ordered bounded 16 KiB payload chunks, shared relay allowance, image header/dimension checks, strict <2 MB, and local blob storage. 100-image local bound (under 200 MB); failed transfers clean up when possible. Non-mutual peers keep explicit file acceptance. Text-only approved history sharing does not silently fetch attachments.
- `daak-seen-v1` accepts at most 64 outgoing message IDs per packet; app emits only for actually visible bubbles in a foreground focused chat. Internal `daak-ack-v1` deduplicates bounded resend (up to 3 total attempts, 20 per burst, session memory only). No offline mailbox, no ticks.
- IndexedDB `daak-local-v2` stores conversation rows independently and photo blobs; migrates existing localStorage history only after commit. Retain 400-message per-chat cap. No server message storage.
- QR encoder and crop UI lazy-load; stable message arrays + memoized chat timeline, lower heartbeat/RTT and route-stat cadence, and slower hidden-tab presence scans. Explicit refresh does not close healthy sessions. Pairwise private rendezvous rooms were a future migration at that milestone; see the current discovery section below.

### Refinement measurements (local production builds)

Compared with the immediately preceding hybrid build: startup gzip JavaScript 140.47 → 136.99 KB (−2.5%); CSS 8.28 → 9.24 KB; deferred QR encoder 10.13 KB and crop editor 1.19 KB on demand; Nostr chunk remains 60.98 KB. Interleaved Chromium localhost desktop median FCP 239.9 → 243.6 ms; DOMContentLoaded 63.3 → 55.5 ms. Narrow 4× CPU runs had median DCL 208.7 → 187.7 ms; missing paint samples (2 of 3 before, 1 of 3 after) and one 1.5-second outlier make the mobile FCP result inconclusive. The data do not establish faster real-device performance. Actual mobile GPU, network and battery measurements remain pending.

Validation: protocol unit suite (3 tests), local-browser smoke, simulated separate-profile network recovery, trusted mutual-contact smoke, signed-card/Seen/inline-photo smoke, signed-card online profile preview and independent legacy migration/reload check, plus Trystero with loopback Nostr relay and test RTC pipe. Real cross-network WebRTC and physical mobile suspension were not verified here.

## Connection and mobile refinement

- Manual permanent connections advertise mutual-save eligibility during the existing authenticated channel handshake. Auto-accept requires the receiver's matching saved public key, peer's eligibility assertion, verified channel and no permanent opt-out. The caller may manually restart an explicitly ended conversation without an additional approval if both still trust each other. Unsaved or opted-out peers still require approval. Simultaneous permanent dials prefer the lexicographically lower identity's outgoing link.
- Explicit end sends the terminal packet before detaching; queued packets are processed before close/error recovery. Graceful departures signal both temporary and permanent peers where browser lifecycle permits; abrupt network failures still use the existing recovery timeout.
- `src/notifications.ts` manages explicit opt-in, live browser permission status, a test action and surfaced delivery errors. It waits for app-service-worker activation instead of attempting the unsupported mobile page constructor while installation is pending; desktop fallback also opens the target chat. Worker activation is not conditional on successful shell precaching. System notification content is generic (no names or message bodies).
- Calls have a unique call-ID tag, bypass message throttling and foreground suppression, and their alert closes on leaving the incoming phase, even if asynchronous delivery finishes late. Ordinary message/photo/file notifications are suppressed only for the actively visible, focused conversation. Per-kind/per-session cooldown prevents a burst in one conversation from suppressing another's alerts. Notification clicks focus Daak and select the matching conversation or open an archived conversation via a local fragment. No server push/mailbox: mobile browser suspension, app termination, OS permissions and network availability can prevent real-time delivery.

## Trusted contact reopening

- Saving an auto-enabled permanent contact activates the permanent identity when no live temporary sessions would be interrupted. Existing auto-enabled saved contacts start in permanent mode on upgrade unless temporary mode is explicitly selected again. Opening a saved chat also activates permanent mode when possible.
- Background discovery remains deterministic; opening a saved chat may initiate from either identity even after explicit End. The explicit-open label rechecks the saved public keys, both peers' auto-connect eligibility and transport-bound identity proof. A unilateral save or opt-out cannot cause silent acceptance. End still pauses background auto-connect; reopening the row deliberately resumes it. A live temporary session is not interrupted.
- At that milestone foreground presence scans ran every eight seconds (superseded by the presence-gated cadence below), with coalesced refreshes and re-registration after signaling loss. Presence priority and failure cooldown now follow the Nostr-first policy above; actual discovery can take longer. Mobile OS suspension and native WebRTC across networks remain outside these guarantees.

## Presence-gated reconnection

- Background automatic chat creation and selecting an auto-enabled saved contact now require a fresh, channel-bound signed mutual presence proof. An offline or unknown peer receives only bounded control probes, not repeated full chat dials. A deliberate row open records an intent and permits both identity orderings, including after End; both saved keys and opt-in preferences are still verified. Legacy peers that do not support the explicit-open presence assertion may require a manual Connect.
- End and decline pause permanent-contact auto-connect in local storage. A deliberate reopen, manual connection, or enabling auto-connect can resume it. Unauthenticated dials cannot replace a recovery. A freshly authenticated mutual peer that explicitly reports no live session (for example after reloading) may retire a stale, unattached recovery and reconnect on the same history row.
- Interrupted network sessions wait on a separate `daak-resume-presence-v1` control channel. Both parties prove possession of the existing recovery key using a fresh nonce, transport fingerprints, direction and a domain distinct from the resume handshake. Only a verified answer triggers the actual `ghostlink-resume-v1` handshake; the proven standby path is used when primary discovery failed. Same-browser recovery continues to require a local discovery response. The original 120-second recovery deadline remains; after expiry, mutually saved permanent contacts may create a fresh authenticated connection on the same history row. Older clients without the new recovery probe require manual reconnect.
- Saved-contact scans and repeated recovery probes are limited to roughly 15-second foreground / 60-second hidden-tab intervals, plus initial discovery and explicit refresh/return to foreground. A scan or probe can take longer than the interval. Local offline events stop network presence probing; reconnecting status is quiet until the remote provides proof. The control probes themselves may still establish short-lived WebRTC channels and exchange signaling traffic; the browser/OS may suspend all work in the background. Presence failure means unavailable or unknown, not proof that the other person is offline.

Regression: `tests/presence_reconnect_smoke.py` uses separate Chromium profiles and test-only signaling pipes to count chat vs presence dials, suspend the remote network, and verify that a genuine return restores the original conversation without duplicate rows. Run with the simulation build on port 4174 or hybrid-simulation build on port 4176 (set `DAAK_RTC_SIMULATION=1` for hybrid).

Validation: the PeerJS-only and hybrid offline regression both passed, with zero chat/resume dials while the remote was unreachable, automatic restoration after verified presence, preserved history and no duplicate conversation rows. Protocol checks include domain separation of presence and recovery HMACs. These browser regressions use test-only simulated transports; actual cross-network WebRTC and OS background suspension still require device testing.


## Event-driven private contact discovery

Inspired by Gritos' long-lived Trystero discovery channels, without introducing a public group or global discovery mesh. The public identity inbox remains available for first contact, older clients, and compatibility fallback.

- Authenticated, connected, mutually saved permanent contacts with automatic connections enabled advertise rendezvous support through `daak-cap-v2`. The lower permanent identity generates a 256-bit random credential (or reuses its existing credential), sends it solely through the verified link, and waits for an acknowledgement. Both sides store the result locally under the owning identity, separate from contact cards and chat history. Lost acknowledgements or credentials are repaired on a later authenticated connection. Existing contacts become eligible after their first mutually trusted chat with both clients updated.
- At most eight eligible recently provisioned contacts are kept warm per device, with at most 25 rooms overall. Every private room has a secret-derived name, a domain-separated password, a two-user limit and targeted direct-peer frames. Shared relay sockets are managed by Trystero. The device retains the private discovery channel even when a chat is ended, until contact removal, auto-connect opt-out, mode change, room eviction or page exit. Existing accepted chats are not dropped on opt-out; the unused private room retires when its logical links close. There is no offline message delivery.
- A direct peer joining the pair room triggers a targeted presence challenge, or the existing recovery HMAC challenge for an interrupted conversation. A leave event invalidates the presence hint. Room membership and claimed listener IDs alone never authorize chat or mark a contact verified/online. A known direct peer is bound immediately for the logical presence or chat dial, reusing the physical WebRTC connection instead of discovering its public inbox again. Separate logical sessions, consent checks, message history and explicit End semantics are unchanged.
- Warm contacts skip ordinary 15-second foreground / 60-second hidden scans; a compatibility probe is allowed every 90 seconds foreground / 180 seconds hidden, plus explicit refresh, foreground return and deliberate row opens. Unprovisioned/evicted contacts continue the existing bounded presence scans. Session-specific recovery preserves the earlier authenticated probe schedule and deadline; arriving pair events wake it directly.
- The room limit and fallback intervals are conservative starting points, not measured optimal values. Persistent channels cost relay announcements, keepalives and memory. Secret room topics reduce discoverability but public Nostr relays can still observe network metadata; local storage is not an encrypted key vault. Native ICE/TURN/NAT traversal and browser background suspension still constrain availability.

Regression: `tests/warm_discovery_smoke.py` verifies negotiated private credentials, zero periodic logical dials during a 17.5-second idle window, leave and return events, automatic reopening with no cold chat dial or duplicate history row, and revocation on auto-connect opt-out. Run with the hybrid-simulation command below. The loopback simulation tests actual Trystero discovery and Daak's application protocol over a synthetic RTC pipe. The final local run restored the conversation in 0.80 seconds from the returning page navigation, with zero cold chat dials; the 17.5-second idle window passed with zero logical dials. The earlier presence/recovery, trusted-contact and primary/fallback regressions also passed. This is not a real-device latency, battery or cross-carrier benchmark.

```sh
npm run build -- --mode hybrid-simulation --outDir dist-hybrid-simulation
node tests/simulated-signaling.mjs # terminal 1
DAAK_RTC_SIMULATION=1 node tests/nostr-relay.mjs # terminal 2
python -m http.server 4176 --bind 127.0.0.1 --directory dist-hybrid-simulation # terminal 3
DAAK_RTC_SIMULATION=1 DAAK_NETWORK_TEST_URL=http://127.0.0.1:4176 python -u tests/warm_discovery_smoke.py
```

## One-to-one voice calling

The `daak-call-v1` extension negotiates a separate native audio-only WebRTC peer connection over the accepted chat link. Existing session authentication and consent apply; the `daak-cap-v2` voice flag prevents dialing clients without support. The existing ICE/TURN configuration is reused. Voice packets are not transmitted as chat data.

- Explicit caller action requests microphone permission. Recipients receive the caller identity and an accept/decline prompt without opening the microphone or audio peer connection until acceptance. Only one call can be active per browser client; call IDs and session IDs bind setup and termination to that call. No video, recording, or group calls.
- SDP is restricted to a single audio media section; ICE signaling is bounded. Call setup and ringing expire; hang-up, denial, interruption and session closure release local and remote tracks and close the audio transport. A chat reconnect never restarts a call automatically. The UI includes duration, mute, end and playback permission fallback. Other chat sessions remain usable.
- Each successfully sent or valid received call invitation produces a local-only start notice; termination records its outcome and elapsed connected time when available. Call IDs deduplicate notices and recent repeated invitations. Call notices are excluded from read receipts, wire messages and approved history exports. They use the same bounded local history store as messages.
- Incoming calls use an original repeating dual-tone ringtone generated by one reusable Web Audio context. User gestures unlock sound; the incoming prompt provides a manual fallback when necessary. Answer, decline, cancellation, timeout, page hide and disposal stop or release audio. Browser notifications and ringing are best-effort while the page remains running. There is no background call wake-up service; TURN may be necessary across restrictive networks.

Validation: controller unit tests and `tests/voice_smoke.py` exercise consent, permission denial, decline, cancellation, bidirectional native WebRTC RTP using fake microphones, mute, concurrent text messages, call notices, local history persistence, ringtone lifecycle and cleanup on both clients. The browser regression uses loopback simulated chat signaling/transport, not real production carriers. Physical Android/iOS/desktop and cross-network audio quality and NAT/TURN tests remain pending.


## Offline LAN and bounded file reception (experimental)

- A per-device Node companion serves the same app on a secure loopback origin, advertises an explicitly opened local Daak instance with a TTL-1 IPv4 multicast beacon every 1.8 seconds, and expires nearby peers after 12 seconds. The companion has a read-only static web server and local WebSocket Nostr relay; discovered companions exchange only signed, short-lived NIP-01 signaling events on the local subnet. It does not expose the UI, contacts, chat payloads or file bytes over the helper HTTP endpoint. There is no designated central LAN host.
- The LAN marker is enabled only on the loopback origin served by the companion. Trystero 0.27 remains primary, with a dedicated LAN app namespace, local relay URL and explicit host-only ICE configuration. PeerJS and public Nostr/STUN/TURN are not started in this mode. LAN discovery is a presence hint, not identity authentication or consent; existing permanent proofs and mutual-save rules still apply. Switching identity types retains the established WebRTC links: each session is bound to its original route-specific signaling slot, with authenticated recovery on that route even when another identity is selected. Only the selected slot accepts fresh chat requests and performs new automatic pairing. Idle inactive slots are disposed after a short terminal-message grace period. Temporary codes are reused if they still own a live or recovering session. LAN discovery advertises only the selected route.
- The new v2 binary receive sink opens OPFS before the recipient sends acceptance. The receiver validates sequence, bytes and bounded outstanding payloads, and serializes writes. Credits/ACKs reflect completed write calls; completion requires closing the writer and matching file size. Sender reads file slices of at most 65,516 payload bytes, with an adaptive 512 KiB–4 MiB in-flight window and native data-channel backpressure. Legacy transfer likewise acknowledges after writes and limits the window to 32 × 10 KiB. Progress is persisted to an OPFS temporary file, not a JS array of chunks; the browser may stage writes until close. The final File is disk-backed. Quota failures cancel explicitly, cancellation/dismissal clean up best-effort, and only files up to 16 MB have a memory fallback.
- A confirmed direct LAN transport negotiates up to 2,000,000,000 bytes per binary file; restricted/unknown paths keep existing accounting. No transfer resume across browser termination or interrupted connection. A browser cannot write directly to the Downloads folder without additional user-mediated access; the completed file must be exported.
- Validation: real two-helper UDP multicast on loopback with local WebSockets and signed-event fanout; foreign-origin request and tampered event rejection; disk-backed 24 MiB protocol transfer with blocked-write credit test and SHA-256 comparison; disk-full handling, legacy credit, and mocked OPFS writer lifecycle. These are not physical multi-device or native browser OPFS/ICE results. `tests/lan_smoke.py` is the next native browser regression. LAN mode remains a local development preview until that and physical-device offline testing pass.


## Animated GIF attachments

- The optional `gif:true` capability extends `daak-cap-v2` without breaking older clients. Mutual verified saves, the existing inline-photo budget and strict <2 MB remain required. Otherwise the GIF uses the consent-based file protocol.
- GIF87a/89a signatures, global/local color tables, bounds of every image descriptor, data sub-block boundaries and terminating trailer are validated before native bitmap decoding. Max 4 MP canvas, 240 frames and 160 million cumulative canvas pixels. Bytes are retained unchanged as `image/gif` so the browser can animate the original; persisted metadata retains MIME and image size. Profile picture rules remain unchanged.
- Use the existing image/attachment picker; no dedicated GIF button. The inline image link downloads the original GIF; old/large attachments preserve the acceptance flow. No external GIF search API.
