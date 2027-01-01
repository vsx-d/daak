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

See [product record](PRODUCT.md), [UI discussion](docs/UI-DISCUSSION.md), [approved visual direction](DESIGN.md), [technical design tokens and component reference](docs/DESIGN-TOKENS.md), and [engine milestone](docs/ENGINE.md) for scope and constraints. Both peers must be online; chat history is stored on-device (up to 400 recent message and call timeline entries per conversation); history sharing requires explicit approval from the connected peer. Browser storage is not an encrypted vault, and clearing site data removes locally saved history and profiles. Network discovery prefers Trystero/Nostr (0.27.0), with PeerJS as a compatibility fallback; messages travel over WebRTC. Previously authenticated mutual contacts can maintain up to eight private, password-protected Trystero rendezvous channels per device. Join/leave events replace routine cold presence scans for these contacts; automatic reconnection still requires a fresh authenticated presence proof instead of repeatedly dialing unreachable peers. Mutually saved contacts resume without a new approval; intentionally ended sessions stay paused until reopened. Public signaling and relay availability vary with network conditions.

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
