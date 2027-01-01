# Daak · डाक

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Everyday private messaging between friends and known contacts, on desktop and mobile browsers or the installed web app. Users should not need to understand networking, create an account, or configure a server to start a conversation. The primary audience was confirmed by the owner on 1 January 2027.

## Product Purpose

Daak makes it easy to exchange messages, photos, files and one-to-one voice calls with a person you know. A successful first use is choosing a username, sharing or opening a private invitation, approving the connection where required, and starting a conversation. Returning users should find their contacts and recent conversations without repeating setup.

## Positioning

An independent, consumer-facing, account-free peer-to-peer messenger by **vsx**, with ChatGPT as AI development contributor. Daak reuses the GHOSTLINK communication engine, not its interface or visual assets. Its local-first design avoids a centralized message account and server-side conversation history; public signaling and optional TURN infrastructure can still carry connection metadata or relay encrypted traffic.

## Operating Context

- Chats are the default home. Contacts, identity sharing, connection status, and settings are independently accessible.
- First run requires a username, not registration. A temporary code or a persistent cryptographic identity and signed contact link/QR establishes contact. The temporary name/code does not prove identity.
- New connections require consent. Verified permanent contacts who have mutually saved each other's identities and enabled automatic connections can establish a session after fresh authentication. Explicitly ended or opted-out sessions remain paused until reopened or re-enabled.
- Messages depend on reachable peers. The app distinguishes connected, connecting, reconnecting, awaiting consent, offline, and unknown states. Local history can be read offline but is not an offline delivery queue.
- Local development uses React, TypeScript, Vite, Zustand and npm; the public distribution is a static GitHub Pages site. See `README.md` and `docs/ENGINE.md` for build commands and protocol details.

## Capabilities and Constraints

- Hybrid GHOSTLINK compatibility and multiple simultaneous chat sessions are approved. The reference implementation is GHOSTLINK v3.1 (`23c4d19fe2fe3c601f0919bbed0105e721ea4075`); the owner authorized source reuse under MIT subject to third-party notices. Preserve consent, identity proofs and route/file budgets over compatibility.
- Trystero/Nostr is primary for network discovery and signaling; PeerJS is the compatibility fallback. WebRTC carries peer traffic, including direct or TURN-relayed routes. Private pairwise rendezvous channels reduce unnecessary cold discovery for eligible saved contacts. Presence alone never authorizes a chat.
- The initial ephemeral-by-default direction is superseded for recent history: store up to 400 recent message and call timeline entries per conversation and eligible inline images on the device, subject to browser storage availability. Identity, contacts and optional cropped profile photos also remain local; history sharing requires explicit permission. Local browser storage is not an encrypted vault and clearing site data can remove it.
- Current chat features include typing indication, the plain-text **Seen** indicator with a privacy preference, local conversation deletion, and explicit consent for ordinary file transfers. Eligible verified mutual contacts can preview supported inline images strictly below 2,000,000 bytes without an additional per-image prompt.
- Voice calls are one-to-one only, with explicit recipient consent, microphone permissions, mute, timer, and hang-up, negotiated over an accepted chat. No recording; a dropped call does not silently restart. Other chat sessions remain usable. Each client records call start and outcome in its own local conversation timeline. Incoming calls ring audibly while the page can play audio; answer, decline, cancellation and timeout stop ringing.
- Both peers must be reachable to communicate. No server-side history, offline delivery, guaranteed background calling/notification service, or account recovery service. Public relay availability, NAT traversal, browser permissions, and background suspension constrain connectivity.
- Video, group calling and AI assistance remain future scope. Do not present unavailable features as working controls.
- This is a development milestone, not an independently audited production messenger. Do not assert universal cross-carrier connectivity or device support from browser simulation tests.

## Brand Commitments

Daak / डाक, with the original blue mascot icon in the app and PWA assets. Keep the project owner credit in the application and AI development attribution in the repository, not in-app credits. Use clear everyday language; expose advanced networking details on demand rather than making users operate a networking utility. Preserve the owner-approved visual direction in `DESIGN.md` and `docs/UI-DISCUSSION.md`. Exact implementation values are recorded separately in `docs/DESIGN-TOKENS.md`.

## Evidence on Hand

- Working application: <https://vsx-d.github.io/daak/>.
- Source: `src/App.tsx`, `src/styles.css`, `src/engine/`. Brand assets: `public/favicon.svg`, `public/icon-192.png`, `public/icon-512.png`, `public/manifest.webmanifest`.
- Approved design decisions: `DESIGN.md`, `docs/UI-DISCUSSION.md`, `docs/DESKTOP-CHAT.md`. Architecture and validation limitations: `docs/ENGINE.md`.
- Test evidence: `tests/`, including protocol checks, the private discovery regression and two-browser native audio RTP tests with fake microphones and simulated chat routes. No claim of physical-device or carrier-wide call quality is supported by those tests.
- No established commercial pricing, customer research metrics, or published reliability benchmark. Do not fabricate them.

## Product Principles

1. **People before protocols.** Prioritize the conversation and known contact over network mechanics.
2. **Local-first with honest privacy.** Keep user data on-device and explain connectivity and storage limits without absolute privacy claims.
3. **Consent and verified trust.** Never infer authorization solely from discovery, a username, or a status dot.
4. **Reliable, predictable recovery.** Restore an existing conversation when eligible, avoid dialing unreachable contacts repeatedly, and respect intentional disconnects.
5. **Readability before decoration.** Keep essential actions, messages and consequential decisions clear on both desktop and mobile.

## Accessibility & Inclusion

Preserve visible keyboard focus, keyboard alternatives to swipes, readable text and contrast, safe-area-aware mobile navigation, long-name handling, non-color-only status indicators, and reduced-motion and reduced-transparency alternatives. No full accessibility-conformance audit has been completed.
