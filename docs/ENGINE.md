# Engine extraction milestone

Approved 30 December 2026: hybrid GHOSTLINK compatibility, multiple active sessions, and owner-authorized reuse of GHOSTLINK source under Daak's MIT license, respecting third-party terms. Reference `vsx-d/ghostlink@23c4d19fe2fe3c601f0919bbed0105e721ea4075`. No original interface, visual assets, or HTML are reused.

`src/engine/protocol/` retains the tested v3.1 identity, relay, binary/legacy file, transport and file-negotiation modules. Identity storage is namespaced to Daak and contact URLs use the new origin. The typed protocol bridge currently isolates these classic-script globals; proper ESM conversion is a follow-up. PeerJS is installed as an npm dependency (1.5.4; see its package license), QR generation uses npm `qrcode`, and other runtime dependencies have their own upstream licenses. No original vendor bundle or QR artwork is copied.

`DaakEngine` stores sessions in a map rather than shared `conn` globals; each has its own transport, file manager, timers, message buffer, state, recovery secret and file budget. Temporary modern four-digit codes use the v3.1 local BroadcastChannel and network route formats. Legacy two/three-digit codes are rejected rather than skipping explicit modern consent. Permanent mode retains the transport-bound P-256 proof and separate signed presence routes. Mode changes are blocked while any session is active. A permanent identity is new for this origin; it is not migrated from the original site.

Recovery uses the v3.1 HMAC secret, roles, nonce and transport context, plus permanent proof when applicable. Incoming retries require a matching prior live consent and time limit. The same session budget is retained during recovery; files are not resumed. Messages are plain reliable-channel strings, not delivered/read receipts, and clear when the session ends. No server history, offline messages or background push. Presence uncertainty is shown as unknown. Private TURN settings live in memory only.

## Validation

Protocol unit tests and Chromium same-browser integration passed, including consent, two concurrent sessions, isolated messages, byte-for-byte binary transfer, theme and mobile layout, and clearing messages on disconnect.

Still required:

- Real WebRTC on isolated profiles, cross-device networks, GHOSTLINK v3.1 interoperability (including recovery and file capability negotiation), mobile PWA permissions, notification deduplication and service-worker updates. The execution environment could not reach public signaling.
- Review protocol failure handling, rate limits, memory pressure, storage clearing, security/CSP, and license notices before production release. The implementation is a development milestone, not an independently audited product. No claim of universal cross-network operation.
