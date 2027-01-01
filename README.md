# Daak · डाक

**Messages, directly delivered.**

Daak is a planned consumer-friendly peer-to-peer messenger using the communication engine of [GHOSTLINK](https://github.com/vsx-d/ghostlink), with its own interface and branding.

## Status

Development milestone. The `dev` branch contains the independently designed React/TypeScript/Vite/Zustand client and the first multi-session engine extraction. GHOSTLINK v3.1 (`23c4d19fe2fe3c601f0919bbed0105e721ea4075`) is the engine reference; the creator authorized reuse of project code under Daak's MIT license subject to third-party terms. Its original repository and live application remain independent. Not a production or audited release.

## Run the development client

```sh
npm ci
npm run dev
```

For a production build: `npm run build`, then serve `dist/` over localhost or HTTPS. Run `npm test` for protocol checks, and see `tests/browser_smoke.py` for browser integration (requires Playwright Chromium and a running server).

See [product record](PRODUCT.md), [UI discussion](docs/UI-DISCUSSION.md), [approved visual direction](DESIGN.md), [technical design tokens and component reference](docs/DESIGN-TOKENS.md), and [engine milestone](docs/ENGINE.md) for scope and constraints. For internet messaging, both peers must be reachable; chat history is stored on-device (up to 400 recent message and call timeline entries per conversation); history sharing requires explicit approval from the connected peer. Browser storage is not an encrypted vault, and clearing site data removes locally saved history and profiles. Network discovery prefers Trystero/Nostr (0.27.0), with PeerJS as a compatibility fallback; messages travel over WebRTC. Previously authenticated mutual contacts can maintain up to eight private, password-protected Trystero rendezvous channels per device. Join/leave events replace routine cold presence scans for these contacts; automatic reconnection still requires a fresh authenticated presence proof instead of repeatedly dialing unreachable peers. Mutually saved contacts resume without a new approval; intentionally ended sessions stay paused until reopened. Public signaling and relay availability vary with network conditions.

### Switching identity modes

Use **New connection** to toggle between temporary code and permanent identity even during active chats. Existing sessions keep their original identity, WebRTC connection and authenticated recovery route; new connections use the selected mode. A temporary code is retained while its existing session is live. Inactive identities stop accepting new chats and are released when their remaining sessions end. Switching modes does not turn a temporary conversation into a verified permanent conversation.

## Offline LAN mode (experimental)

Daak can run on a shared Wi-Fi, Ethernet network or compatible phone hotspot without a connection to the internet. A small local Node.js companion is required on **each participating device**. A website/PWA by itself cannot broadcast UDP discovery packets. Prepare the build and dependencies before disconnecting from the internet.

```sh
npm ci
npm run build
npm run lan
```

Open `http://127.0.0.1:17689` on each device running the helper. Choose a username, then select a nearby user in **Chats → Nearby on your LAN**. New/unknown contacts still require acceptance. The LAN origin has its own browser-local profile, contacts and history, separate from the hosted Pages origin. The companion advertises the selected username and discovery ID within the local IPv4 subnet while Daak is open; nearby entries are not verified identities until the existing cryptographic handshake succeeds.

- Keep the companion and Daak open on both devices; no public relay, STUN, TURN or PeerJS server is used in LAN mode.
- If the OS asks, allow private-network traffic for Node: UDP 17691 (multicast discovery) and TCP 17690 (signaling). WebRTC also needs peer-to-peer local traffic. Do not port-forward these ports or use this on an untrusted network. Router client isolation, multicast filtering, VPNs and network changes can interrupt discovery; restart the helper after switching networks.
- Windows/macOS/Linux with Node 22+ are the intended first targets. Android/iOS native discovery integration is not included; running a helper on Android is experimental and may be blocked by OS multicast/interface permissions. The hosted GitHub Pages app does not acquire LAN discovery automatically.
- The production app negotiates up to 2 GB per binary file on a confirmed direct LAN route with disk-capable receiving browsers, 200 MB for ordinary direct transfers, and the existing 20 MB restricted-session budget on relay/unknown routes. Legacy base64 remains capped at 200 MB. A browser without disk-stream support accepts at most 16 MB in memory.
- Incoming files are written chunk by chunk into browser-private Origin Private File System (OPFS) storage. The receiver confirms only committed write operations; no full file is accumulated in JavaScript RAM. Use **Download** when complete to export to your normal Downloads folder. Browser storage quota applies, and exporting may require additional free space. Keep the transfer card until the download completes; dismissing or cancelling removes the temporary file. Crash recovery/resumable file transfers are not implemented, and abrupt exits can leave private temporary files until site storage is cleared.
- Protocol and real loopback multicast tests: `npm test`. The native browser integration harness `tests/lan_smoke.py` requires two helpers and Chromium; physical-device LAN interoperability still needs testing.

## GIFs in chats

Use the image or attachment button to send a GIF file from your device. Animated GIFs under 2 MB play directly in chats between mutually saved and verified contacts using current Daak clients. The original animated bytes are stored on-device with chat history; no GIF provider or third-party catalog is used. Other contacts and older clients use the normal consent-based file transfer. Larger GIFs remain ordinary attachments, with disk-streamed reception. Animation dimensions, frame count and decoded pixel workload are bounded.

## Voice calls

Click the phone icon in a connected chat. Both peers need current Daak clients, microphone permission and an available WebRTC route. An incoming call requires explicit acceptance; calls use a separate encrypted audio-only peer connection, with the existing chat carrying call setup and control. Mute, duration, cancellation and hang-up are supported. The chat records who started a call and its outcome, including missed or declined calls and connected call duration. These notices are saved locally, not synced as messages. Incoming calls use an original repeating double-pulse ringtone that stops when ringing ends. If autoplay is blocked, use Enable ringtone in the incoming call prompt. Only one call per device is allowed; other chats remain usable. No recording, group calls, video or automatic call restart. Browser background suspension can interrupt calls and prevent incoming alerts.

## Notifications

Enable **Settings → Privacy & notifications → Private notifications**, then use **Test notification** to check delivery. Mobile browsers use an active service worker; desktop browsers can fall back to the native page notification API. Calls have their own independent notification tag, and alerts are cleared when ringing ends. Messages alert when the conversation is not actively visible/focused, including the mobile chat list. No message bodies or contact names appear in system notifications.

Daak can receive alerts only while its peer connection and browser page are running. It has no Web Push service or offline mailbox; a suspended or closed browser cannot receive new peer events until it resumes. On iOS/iPadOS, use the installed Home Screen web app with notification permission. For local mobile notification testing, serve a production build over HTTPS (localhost also qualifies on the same device); Vite development mode does not install the app worker.

## Contributors

- **[vsx](https://github.com/vsx-d)** — creator and project owner.
- **ChatGPT (OpenAI)** — AI development contributor, assisting with architecture, engineering, testing, documentation and design under the project owner's direction.

## Development

Develop on `dev` and feature branches, review pull requests before merging to `main`, and pass tests before release. Never commit credentials or private messaging data.

## License

[MIT](LICENSE).
