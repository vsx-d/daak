# Daak — UI design discussion

**Status:** Core UI direction approved by owner; screen-level design and implementation remain pending.
**Product:** Daak (डाक), an independent consumer-facing P2P messenger.
**Owner:** vsx. **AI development contributor:** ChatGPT.
**Last updated:** 30 December 2026.

## Product intent

Daak should feel like a familiar, approachable everyday messenger rather than a networking utility. A new user should be able to share an invitation, approve a connection, send messages and files, and understand connection failures without knowing WebRTC terminology. The app must accurately communicate that peers need to be online and that temporary codes do not verify a person's identity.

The original GHOSTLINK interface is not a visual reference and must remain untouched. Its v3.1 engine is the behavior reference.

## Reference observations

The owner supplied seven visual examples and subsequently singled out the frosted desktop application reference as the preferred PC visual direction. They suggest the following potential design vocabulary, not permission to duplicate their interfaces or assets:

- Compact floating call controls, with clear microphone and hang-up actions.
- Soft, rounded, friendly speech-like mascots; the approved blue-led palette below governs Daak's colors.
- Translucent color and soft-focus blue gradients for immersive call or assistant experiences.
- Profile layouts that combine strong typography, personal avatars and restrained color fields.
- Frosted desktop panels and a compact contextual AI assistant.
- A generous rounded composer, thin-line attachment icons and a clearly emphasized send control.

Treat these as inspiration. Design original branding, icons and compositions.

### Additional desktop dark-theme reference (Kchat)

The owner provided a dark green/charcoal messaging concept showing a detached navigation panel, conversation list and chat split, and a separate right-hand profile/actions panel against a moody green backdrop. Useful inspiration: compact navigation, distinct panel boundaries, restrained glass tint, and a conversation-focused center. The background, branding, and exact arrangement are not to be reproduced. Daak's approved flat-content/readability rule still applies.

**Proposed adaptation:** a compact navigation rail, a chat list, a generously sized conversation area, and an optional collapsible contact/details panel on wide desktops. On smaller windows, collapse the details panel first, then the rail as necessary. Use a subtle in-app gradient instead of requiring a photographic background. Whether the panels are visually detached or contained in one app shell remains an open design decision.

## Approved decisions (30 December 2026)

1. **Visual style:** selective gradients and glass, with flat, high-contrast surfaces wherever visibility is prioritized. Desktop should feel like a polished native-style messenger, using the submitted frosted desktop reference as visual inspiration rather than reproducing its layout or assets.
2. **Default home:** Chats first, with an accessible Connect action. Contacts, pairing and settings remain independently accessible.
3. **Message history:** superseded 30 December 2026 by user decision: persist recent text history locally by default; sharing requires explicit consent. Contacts and permanent identity stay local.
4. **Primary colors:** use image 2 (the blue palette), not image 1 (violet/lime). This supersedes earlier blue-green brand suggestions.
5. **Selected desktop chat:** follow the owner's hand-drawn active-chat layout. The selected conversation row and the main chat surface join into one continuous shape; surrounding unselected contact rows remain in the separate sidebar surface.

### Approved brand palette

| Color | Hex | Proposed role |
| --- | --- | --- |
| Royal Blue | `#0056FF` | Main brand accent, primary actions and selected navigation. |
| Azure Blue | `#2277FF` | Supporting accent, glow and gradients; check text contrast. |
| Black | `#000000` | Dark-theme foundation and high-contrast light-theme text. |
| Soft Lavender | `#E3E7FC` | Soft light-theme tint and frosted surface undertone. |
| White | `#FFFFFF` | Light-theme foundation and high-contrast dark-theme text. |

The reference also shows Futurewave (bright blue toward pale blue) and Midnight Surge (deep navy toward saturated blue). Use these as gradient directions; exact stops, neutral surface shades and opacity levels remain to be designed. Green, amber and red may be reserved for semantic states rather than primary branding. Provide redundant status labels/icons and verify contrast; not every brand swatch is appropriate for every text/background pair.

### Desktop material hierarchy

| Region | Treatment |
| --- | --- |
| Navigation and chat-list shell | Selective translucent/frosted surface with a subtle royal-blue/azure ambient gradient; labels and presence indicators must remain readable. |
| Conversation area and message timeline | Flat, substantially opaque surface; contrast and text readability take priority over effects. |
| Composer and frequently used controls | Flat or nearly opaque, with clear boundaries, visible focus and unambiguous action states; composer uses a two-row rounded box and a luminous cyan/sky-blue send pill. |
| Floating dialogs, drawers and future assistant | Selective restrained glass on secondary surfaces only where it does not compromise the content; otherwise use an opaque fallback. |
| Settings, lists and dense information | Flat surfaces, clear grouping and consistent hierarchy. |

Use a controlled gradient backdrop inside the web app, not an assumption that the browser can blur the operating system wallpaper. Light and dark themes are proposed; the primary brand swatches are approved, while derived surface tokens, typography, iconography and breakpoints still require design review. Reduced-transparency or low-performance fallbacks should remain readable.

### Signature active-chat layout (owner sketch)

The submitted sketch shows a left-hand contact list and a larger conversation on the right. The active contact row extends horizontally into the conversation area with no divider or gap at that row. The upper and lower inactive portions of the list have separate rounded edges, with smooth concave transitions at the selected-row junction. The conversation has a header, incoming and outgoing bubbles, and a wide bottom composer. The active row and conversation share their surface treatment; surrounding inactive rows use the quieter glass/sidebar treatment. The owner approved the initial conceptual silhouette and requested the glass UI be fused along its middle edges to the conversation rectangle: the upper and lower glass sections must meet the chat surface flush along the shared vertical boundary, with no visible gutter, floating gap, or doubled border. Keep the rounded/concave transitions at the active row while using one continuous exterior app silhouette. The glass and flat materials remain visually distinguishable through tint/opacity, not physical separation.

- Preserve the continuous selected-row-to-chat silhouette instead of making the selection a detached pill or conventional rectangular highlight. Fuse the adjacent glass sections to the chat rectangle at their shared middle edges.
- Keep the shape aligned to the actual selected row as selection changes. Proposed behavior: short, restrained transitions with a reduced-motion fallback; selection and keyboard focus must still be obvious without animation.
- The selected contact is a UI state, not proof of an active network connection. A selected contact can be offline or awaiting consent; reflect the real session state in the header and composer.
- Apply the approved blue palette and flat-content/readability rule in light and dark themes. The owner requested reduced rounding on the illustrated desktop panel corner: retain a rounded edge, but make it more restrained and less bulbous. Start with a moderate corner radius in the next concept and adjust visually; preserve the concave join geometry. Exact selected surface color, dimensions, spacing and animation remain to be refined. The composer and send control retain their separate rounding treatment.
- On compact screens where the sidebar is hidden, use a normal full-screen conversation; the joined silhouette is a desktop feature. Optional details/AI surfaces must not compete with the primary chat.

### Approved message composer reference

The owner selected the supplied rounded two-row message-box reference. Use its interaction structure as inspiration, with an original Daak component and no copied artwork: a generously rounded, slightly lifted, predominantly opaque/lightly frosted composer with a multiline input region above a subtle separator, and a compact toolbar below. Leading toolbar actions expose attachment/file and media selection where supported; the trailing send control is a rounded pill with an upward arrow.

The send button must use the reference's luminous cyan-to-sky-blue gradient and soft internal glow, as a deliberate accent exception within the approved blue-led brand palette. Proposed initial stops for visual testing: pale sky blue, bright cyan/azure, and pale aqua; the exact gradient is to be refined against the reference, with appropriate icon contrast and a solid reduced-transparency fallback. Do not copy the reference's proprietary icons or exact layout; create original accessible controls with clear labels/tooltips and focus states.

- Text input expands within a sensible bounded height; the toolbar remains reachable and the conversation scrolls above it.
- Use a visually distinct disabled state for empty text or an unavailable session; retain explicit file consent and show reasons where needed.
- Include only working actions in the initial release. Video calling and voice features are later scope; do not present inactive call buttons as functioning controls. File/media picker uses the supported file-transfer engine, not an implied embedded media protocol.
- On narrow/mobile screens, adapt the same two-row structure to available space and keyboard insets. Exact dimensions and theme variants remain open.

## Screen-level discussion proposal

| Surface | Proposed direction |
| --- | --- |
| Visual system | Approved selective glass/gradients plus flat readable task surfaces, using the approved blue-led palette; proposed light and dark themes. |
| Desktop | Chats-first layout: translucent navigation/list shell, continuous selected-chat row joined to the flat conversation surface, optional context drawer, and visible Connect action. |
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

1. Brand: original emblem and wordmark, derived palette tokens, typography, and tagline should be confirmed before producing assets.
2. Navigation and session model: respect the approved continuous selected-chat shape; decide how additional navigation and optional details panels sit around it; define whether multiple conversations are visible in v1 or a single active conversation is exposed first. Do not conflate a saved contact, a live session, and a persisted conversation.
3. Protocol: choose v3.1 compatibility target and identity migration policy separately from visual decisions.

## Next review

The core visual style, primary colors, home view, history policy and active desktop chat silhouette are approved. Refine the layouts for onboarding, conversation list, chat, connect, contact profile and settings; confirm the remaining brand/session/compatibility decisions. Approve a screen-level concept before writing frontend or extracting engine code.

This document records approved decisions and remaining proposals. It is not a final visual system, complete feature commitment, or implementation authorization.


## December 30 refinement
Keep the edge-to-edge chats-first layout and fused selection. Matte charcoal surfaces improve dark-mode reading; glass is reserved for navigation, contact cards and selected overlays. Primary actions share a luminous blue gradient, with animated gradient on onboarding only. Use an original soft blue ghost mark as the app and PWA icon. First-run username is mandatory without account registration; editable profile includes an optional photo and glass QR share card. Add a send-to-bubble transition, reduced-motion support, and peer typing feedback. The information dialog exposes local session deletion and permission-based history requests.


## Motion and reachability refinement
- Shared motion durations: 120 ms tactile response, 200 ms small state change, 300 ms navigation/modal entry, 850 ms first-run mascot-to-home transition. Use deceleration for arrivals, keep transforms small for everyday interactions, and disable spatial motion when requested through prefers-reduced-motion.
- The plus action sits at the lower-right of the chat list area, just above the footer divider, independent of list scrolling, and retains its Chats/Contacts behavior. Restore the identity row first and the Online status below it inside the footer.
- The QR shortcut beside My identity is a separate button. It opens the permanent card directly, using the browser-local key even when a temporary mode is selected. Sharing never changes mode or disconnects active sessions; the card offers permanent-mode activation explicitly, even with active chats. Existing chats keep their original identity; new requests use the selected mode.
- Start chatting saves the profile first, expands the ghost mark from its actual visible location until it fills the viewport, then reveals the home screen. Returning users bypass this animation; reduced-motion users go directly home.

- Suppress browser-native tap flashes on buttons and links; preserve custom tactile press feedback and visible keyboard focus.

## Trusted contact connections
- Permanent identities that have mutually saved their keys and permit automatic connections can establish a background session after both sides prove key ownership. The lower peer ID dials to prevent simultaneous duplicate connections. Unknown or one-sided manual requests still need acceptance; old clients use their existing consent path.
- Presence checks run while Daak is open, including background tabs when allowed by the browser. Explicitly unavailable signaling routes show Offline; failed transport probes remain unknown. Permanent mode is required for automatic pairing; temporary mode is not silently changed.
- A saved contact can disable automatic connection in conversation details. Explicit End session pauses automatic reconnect for that contact in the current browser run; a manual reconnect or re-enabling the setting resumes it.
- Local history opens without a connection, and the same permanent conversation is reused. Remote history remains permission-gated. The sender provides their username and optional photo before the existing prompt, after identity authentication for permanent connections; temporary names are self-asserted.
- The new request card is deferred pending visual references.

## Proposed identity, connection and messaging refinement (discussion only)
- Unified original glass-slab identity card: editable owner front with pencil controls, share action and QR reverse; swipe or click to switch. The QR shortcut, imported contact, incoming request and conversation identity details reuse the component with context-appropriate actions. Keep a high-contrast opaque QR area.
- QR imports: use the sender's signed username and permanent public key, no custom alias entry; show abbreviated ID and fetch the avatar from the peer when available (offline placeholder). Maintain compatibility for existing key-only links, which do not carry a username.
- Force refresh beside Online: refresh signaling/presence and recover broken paths without reloading the app or interrupting healthy channels. Preserve confirmed mutual-contact trust, prior history and explicit disconnect/opt-out semantics.
- Inline images strictly below 2 MB without a separate offer prompt only for verified mutually saved peers; enforce size, type, decoding and storage bounds. Other transfers retain explicit consent. Consider IndexedDB for image history.
- Brand alternates daak. / डाक. approximately every seven seconds; reduced-motion users receive an immediate text change or static branding. Original blue symbol stays fixed. Remove the AI credit from the app, not repository attribution or license notices.
- Crop profile pictures locally with pan and zoom, optional rotation, circular preview and compressed output.
- **Confirmed read-receipt decision:** show only the plain word "Seen" beneath the latest outgoing message confirmed viewed by the recipient. No ticks, Sent or Delivered labels. Acknowledgments remain internal for reliable resend. Send read receipts only for the visible active conversation and actually visible messages, with a privacy preference and sensible offline/reconnect behavior.
- Gritos reference (MIT, https://github.com/juliangt/gritos, develop): uses Trystero Nostr strategy 0.27.0 and multiple public WebSocket relays for signaling, not message delivery. Browser visit to v1.4.0 showed 4 of 5 default relays connected, but two isolated test tabs stayed at zero participants; no successful latency comparison. Its docs describe online/offline/visibility-driven re-evaluation, finite resend (3 attempts, 20-envelope burst), receipt-based dedup, manual relay-free invites and separate ICE diagnostics. See docs/architecture.md, docs/limitations.md, src/lib/p2p/roomManager.ts and tests/netRecovery.test.ts in that repository.
- Recommended investigation: baseline Daak's discovery/registration/ICE/auth/consent latency separately; preserve GHOSTLINK identity, data channel and history semantics; pilot Trystero/Nostr behind a signaling abstraction and compare on real devices before a migration. No network architecture change is approved by this note.

### Implemented refinement (local development, 30 December 2026)

- Unified Daak glass identity slab for share, profile, request, imported identity and details; local pan/zoom crop and keyboard alternatives. Owner card switches between identity and QR using tab-like buttons or swipe; direct QR shortcut opens the QR face. QR remains opaque for contrast. Brand crossfades between daak. and डाक. every seven seconds (static with reduced motion).
- Signed contact links contain username, public key and a domain-separated ECDSA signature. Imports cannot supply a custom alias; old key-only links use an ID fallback and update after verified exchange. Manual raw-key entry retains custom names. Holders of a valid current signed card may request a profile photo over an authenticated presence channel; offline peers use cached photos or initials. Preview is not consent to message.
- Force refresh preserves live channels and refreshes discovery; previously authenticated, mutually saved, auto-enabled contacts reconnect into existing rows. Browser background suspension still limits availability.
- Read receipts show only Seen under the latest outgoing message when the receiving bubble is visible in a focused foreground chat; disable in Settings. Internal message acknowledgments support bounded in-memory retries, not offline delivery.
- PNG, JPEG and WebP below 2,000,000 bytes with validated dimensions preview inline after verified mutual-save capability negotiation. Other files retain consent. Images and history stay on-device; history-sharing requests copy text only.
- Removed AI attribution from in-app credits; repository attribution retained. Existing layouts and visual palette preserved. No deployment performed.
