# Daak — UI design discussion

**Status:** Draft for owner review; no UI implementation approved yet.
**Product:** Daak (डाक), an independent consumer-facing P2P messenger.
**Owner:** vsx. **AI development contributor:** ChatGPT.
**Last updated:** 30 December 2026.

## Product intent

Daak should feel like a familiar, approachable everyday messenger rather than a networking utility. A new user should be able to share an invitation, approve a connection, send messages and files, and understand connection failures without knowing WebRTC terminology. The app must accurately communicate that peers need to be online and that temporary codes do not verify a person's identity.

The original GHOSTLINK interface is not a visual reference and must remain untouched. Its v3.1 engine is the behavior reference.

## Reference observations

The owner supplied seven visual examples. They suggest the following potential design vocabulary, not permission to duplicate their interfaces or assets:

- Compact floating call controls, with clear microphone and hang-up actions.
- Soft, rounded, friendly blue/green speech-like mascots.
- Translucent color and soft-focus blue gradients for immersive call or assistant experiences.
- Profile layouts that combine strong typography, personal avatars and restrained color fields.
- Frosted desktop panels and a compact contextual AI assistant.
- A generous rounded composer, thin-line attachment icons and a clearly emphasized send control.

Treat these as inspiration. Design original branding, icons and compositions.

## Discussion proposal

| Surface | Proposed direction |
| --- | --- |
| Visual system | Neutral readable base, light and dark themes, selective blue/green gradients for identity, invitations and active states. Avoid making each surface translucent. |
| Desktop | Persistent conversation list, main chat, optional contact/details drawer. A visible, primary Connect action. |
| Mobile | One screen at a time, platform-familiar navigation; bottom navigation on overview, unobstructed message composer in chat. |
| First run | Explain temporary vs permanent pairing in everyday terms; no mandatory sign-up. Show a clear action to share a code or QR, or enter someone else's. |
| Conversation | Header with name, presence and verification/connection status; readable timeline, outgoing/incoming bubbles, attachment consent and progress. |
| Profiles and contacts | Local alias, avatar/monogram, QR/public contact link, presence indicator and explicit save/import consent. |
| Settings | Appearance, identity and privacy, notification preferences, network details, about/credits. |
| Connection details | Human-readable direct/relayed/checking route, RTT and diagnostics in an on-demand panel; advanced TURN configuration separate. |
| AI and calling | Later phases only. Separate assistant session and optional compact call controls; no nonfunctional core controls in v1. |

## Interaction requirements

- Connection states: idle, connecting, verifying identity, waiting for approval, connected, reconnecting, rejected, offline/unknown and failed. Distinguish unknown presence from offline.
- Incoming requests and files require deliberate consent. After a contact-link import, save the contact first; never connect automatically.
- File cards support offer, accept/decline, transfer progress, throughput/ETA when available, cancel, failure, and explicit download. Explain route-dependent limits only when relevant.
- In-memory chat must not be presented as durable history. No offline delivery, read receipts, background push, calls, groups or AI assistance should be implied unless implemented.
- Preserve a visible connection/recovery state, and let users cancel a pending or automatic reconnect.
- Keyboard navigation, visible focus, readable contrast, reduced motion, sensible touch targets, long-name wrapping, and small-screen/keyboard behavior are requirements.
- Use original accessible visual cues; never rely on color alone for connection, identity, or errors.

## Open decisions for owner discussion

1. Overall look: neutral surfaces with selective gradients (recommended), glass-heavy, or monochrome.
2. Home/navigation: Chats first with a Connect action (recommended), Contacts first, or a pairing dashboard.
3. History policy: ephemeral by default with optional history later (recommended), local persistent history immediately, or both modes.
4. Brand: original emblem and wordmark, blue/green balance, typography, and tagline should be confirmed before producing assets.
5. Navigation and session model: define whether multiple conversations are visible in v1 or a single active conversation is exposed first. Do not conflate a saved contact, a live session, and a persisted conversation.
6. Protocol: choose v3.1 compatibility target and identity migration policy separately from visual decisions.

## Next review

Agree on the first three decisions, then refine the layouts for onboarding, conversation list, chat, connect, contact profile and settings. Approve a screen-level concept before writing frontend or extracting engine code.

This document is a discussion draft. It is not a final visual system, feature commitment, or implementation authorization.
