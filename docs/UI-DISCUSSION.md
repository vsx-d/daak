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
3. **Message history:** ephemeral by default. Keep messages in memory for the active session and supported reconnect period; do not persist chat transcripts by default. Optional local history may be designed later. Contacts and permanent identity remain persistent independently of chat content.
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
| Composer and frequently used controls | Flat or nearly opaque, with clear boundaries, visible focus and unambiguous action states. |
| Floating dialogs, drawers and future assistant | Selective restrained glass on secondary surfaces only where it does not compromise the content; otherwise use an opaque fallback. |
| Settings, lists and dense information | Flat surfaces, clear grouping and consistent hierarchy. |

Use a controlled gradient backdrop inside the web app, not an assumption that the browser can blur the operating system wallpaper. Light and dark themes are proposed; the primary brand swatches are approved, while derived surface tokens, typography, iconography and breakpoints still require design review. Reduced-transparency or low-performance fallbacks should remain readable.

### Signature active-chat layout (owner sketch)

The submitted sketch shows a left-hand contact list and a larger conversation on the right. The active contact row extends horizontally into the conversation area with no divider or gap at that row. The upper and lower inactive portions of the list have separate rounded edges, with smooth concave transitions at the selected-row junction. The conversation has a header, incoming and outgoing bubbles, and a wide bottom composer. The active row and conversation share their surface treatment; surrounding inactive rows use the quieter glass/sidebar treatment. The owner approved the initial conceptual silhouette and requested the glass UI be fused along its middle edges to the conversation rectangle: the upper and lower glass sections must meet the chat surface flush along the shared vertical boundary, with no visible gutter, floating gap, or doubled border. Keep the rounded/concave transitions at the active row while using one continuous exterior app silhouette. The glass and flat materials remain visually distinguishable through tint/opacity, not physical separation.

- Preserve the continuous selected-row-to-chat silhouette instead of making the selection a detached pill or conventional rectangular highlight. Fuse the adjacent glass sections to the chat rectangle at their shared middle edges.
- Keep the shape aligned to the actual selected row as selection changes. Proposed behavior: short, restrained transitions with a reduced-motion fallback; selection and keyboard focus must still be obvious without animation.
- The selected contact is a UI state, not proof of an active network connection. A selected contact can be offline or awaiting consent; reflect the real session state in the header and composer.
- Apply the approved blue palette and flat-content/readability rule in light and dark themes. The exact selected surface color, corner geometry, spacing and animation remain to be refined in a screen-level concept.
- On compact screens where the sidebar is hidden, use a normal full-screen conversation; the joined silhouette is a desktop feature. Optional details/AI surfaces must not compete with the primary chat.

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
