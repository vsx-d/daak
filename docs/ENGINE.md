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
- Up to 400 recent text messages per conversation are retained in local storage, subject to browser quota; quota failures are surfaced. No attachment blobs, drafts, recovery secrets, or private keys are included in the history records. Browser storage is not encrypted at rest. A permanent peer can reconnect to its existing row. A temporary conversation is archived when reloaded; a new temporary connection is not automatically associated with an old code.
- Deleting a session disconnects it and removes its local transcript; the other peer's copy and a separately saved contact are unaffected. Approved history sharing copies messages to the peer and cannot be revoked remotely.
- Source metadata is untrusted and bounded. New profile, typing, and history packets are handled only inside accepted sessions. Further real WebRTC and legacy-client interoperability checks remain required.
