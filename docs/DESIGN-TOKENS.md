---
name: Daak
description: Technical reference for the existing Daak interface, not a redesign.
colors:
  royal-blue: "#0056ff"
  azure-blue: "#2277ff"
  soft-lavender: "#e3e7fc"
  light-ink: "#17233a"
  light-muted: "#52617c"
  light-chat: "#fbfcff"
  light-surface: "#ffffff"
  light-control: "#eef2fa"
  light-incoming: "#e9edf7"
  light-outgoing: "#0056ff"
  light-outgoing-text: "#ffffff"
  light-sidebar-accent: "#003aab"
  light-sidebar-muted: "#304564"
  dark-ink: "#f0f2f7"
  dark-muted: "#b5bece"
  dark-chat: "#191b21"
  dark-surface: "#242730"
  dark-control: "#30343e"
  dark-incoming: "#2b2e37"
  dark-outgoing: "#294579"
  dark-outgoing-text: "#f4f7ff"
  dark-sidebar-accent: "#8ec9ff"
  dark-sidebar-muted: "#b0b9cb"
  light-line: "rgba(30, 64, 125, 0.13)"
  dark-line: "rgba(198, 210, 232, 0.14)"
  action-ink: "#103662"
  presence-light: "#248b5d"
  presence-dark: "#55c18e"
  call-destructive: "#b93645"
typography:
  body:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  message:
    fontSize: "14px"
    lineHeight: 1.55
  hero:
    fontSize: "31px"
    fontWeight: 740
    lineHeight: 1.16
    letterSpacing: "-0.045em"
  brand:
    fontSize: "26px"
    fontWeight: 750
    lineHeight: 1
    letterSpacing: "-0.045em"
  section-title:
    fontSize: "23px"
    fontWeight: 700
    letterSpacing: "-0.04em"
  chat-title:
    fontSize: "17px"
    fontWeight: 690
    letterSpacing: "-0.025em"
  row-name:
    fontSize: "14px"
    fontWeight: 650
  action:
    fontSize: "13px"
    fontWeight: 650
  caption:
    fontSize: "12px"
  timestamp:
    fontSize: "10px"
rounded:
  icon: "9px"
  button: "10px"
  search: "11px"
  compact-card: "12px"
  junction: "14px"
  floating-add: "15px"
  dialog: "18px"
  identity: "24px"
  composer: "21px"
  composer-mobile: "19px"
  call-dialog: "20px"
  send: "26px"
  avatar: "50%"
spacing:
  tight: "4px"
  inline: "8px"
  compact: "12px"
  regular: "16px"
  panel: "20px"
  room: "24px"
components:
  button-secondary:
    backgroundColor: "{colors.light-control}"
    textColor: "{colors.light-ink}"
    rounded: "{rounded.button}"
    padding: "10px 17px"
  icon-button:
    rounded: "{rounded.icon}"
    padding: "7px"
  search:
    rounded: "{rounded.search}"
    height: "40px"
    padding: "0 11px"
  composer:
    backgroundColor: "{colors.light-surface}"
    rounded: "{rounded.composer}"
  message-incoming:
    backgroundColor: "{colors.light-incoming}"
    textColor: "{colors.light-ink}"
    typography: "{typography.message}"
    padding: "11px 15px"
  message-outgoing:
    backgroundColor: "{colors.light-outgoing}"
    textColor: "{colors.light-outgoing-text}"
    typography: "{typography.message}"
    padding: "11px 15px"
  send:
    rounded: "{rounded.send}"
    width: "72px"
    height: "40px"
    textColor: "#123768"
  floating-add:
    rounded: "{rounded.floating-add}"
    width: "48px"
    height: "48px"
    textColor: "{colors.action-ink}"
  voice-hangup:
    backgroundColor: "{colors.call-destructive}"
    textColor: "#ffffff"
    rounded: "{rounded.compact-card}"
    width: "44px"
    height: "44px"
---

# Daak — technical design token reference

## Overview

**Design direction: Frosted navigation, matte conversation.** This is an implementation inventory dated **1 January 2027** from `src/styles.css` and `src/App.tsx` at source baseline `5093b1fe79b9e782224b0324e351e2b3c397d375`. It supplements the owner-approved [DESIGN.md](../DESIGN.md) and [UI discussion](UI-DISCUSSION.md), which remain unchanged. It documents effective values, including later cascade overrides, rather than proposing a new visual style.

Use the existing CSS custom properties in application code. The names in the machine-readable YAML above describe observed roles; they do not introduce new CSS variables or replace the runtime stylesheet. Component-specific constants are documented as such. When the approved design and the implementation differ, record the difference and ask before changing the UI.

## Colors

### Brand and semantic palette

Royal Blue `#0056FF`, Azure Blue `#2277FF`, Soft Lavender `#E3E7FC`, Black `#000000`, White `#FFFFFF` are the approved brand palette. Pure black remains a brand reference, not the current dark conversation background. Green communicates presence, red denotes destructive actions, and neither is a primary brand color.

### Effective theme aliases

All values are from the root declarations with subsequent overrides applied. In particular, the matte dark override is authoritative over the earlier charcoal declaration.

| CSS variable | Light | Dark |
| --- | --- | --- |
| `--royal` | `#0056FF` | same |
| `--azure` | `#2277FF` | same |
| `--lavender` | `#E3E7FC` | same |
| `--ink` | `#17233A` | `#F0F2F7` |
| `--muted` | `#52617C` | `#B5BECE` |
| `--chat` | `#FBFCFF` | `#191B21` |
| `--surface` | `#FFFFFF` | `#242730` |
| `--control` | `#EEF2FA` | `#30343E` |
| `--incoming` | `#E9EDF7` | `#2B2E37` |
| `--outgoing` | `#0056FF` | `#294579` |
| `--outgoing-text` | `#FFFFFF` | `#F4F7FF` |
| `--sidebar-accent` | `#0056FF` | `#8EC9FF` |
| `--line` | `rgba(30, 64, 125, 0.13)` | `rgba(198, 210, 232, 0.14)` |
| `--glass` | `rgba(229, 237, 255, 0.52)` | `linear-gradient(170deg, rgba(20,24,34,.82), rgba(26,31,44,.62))` |

The sidebar scopes light `--muted` to `#304564` and `--sidebar-accent` to `#003AAB`; dark sidebar muted is `#B0B9CB`. Use text and icon labels alongside connection, permission, and error colors. Check actual composited contrast over glass, not only isolated swatches.

### Gradient recipes

These are the actual CSS recipes, not proposed new palette colors.

| Surface | Value / source |
| --- | --- |
| Primary and floating add | `--action-gradient: radial-gradient(ellipse at 35% 25%, #72c4ff 0%, #6ac9f6 38%, #b8e6fc 100%)`, ink `#103662`; shared in both themes. |
| Send — light | `radial-gradient(ellipse at 48% 52%, #32b4f2 0%, #65d1f3 42%, #a7e7ed 78%, #cfedff 100%)`, ink `#123768`. |
| Send — dark | `radial-gradient(ellipse at 48% 52%, #38b9fb 0%, #4bc7f9 42%, #8bdaff 82%, #b5e6ff 100%)`, ink `#082137`. |
| Onboarding | `.fluid-button`: two radial highlights over a 115-degree blue gradient, animated background position over 7 seconds. |
| Ambient navigation | `.ambient-field::before` / `::after`: separate blue/lavender/cyan gradient layers in light; deep navy/royal-blue pools in dark. Keep the exact stops in CSS; these are not general-purpose page backgrounds. |
| Identity and request slabs | `.floating-glass`: bottom-right blue radial tint above a 150-degree light/dark gradient; gradient occupies full upper card. Opaque footer uses `--surface`. |
| Incoming voice | `.voice-ring-main`: separate blue-tinted light or dark upper gradient, with opaque controls. Accept uses `linear-gradient(120deg,#a0dfff,#65b6fb)`; Decline and End use `#B93645`. |

**Selective material rule:** put color and effects where they serve navigation or a consequential action. Keep messages, settings and frequently read content substantially opaque.

## Typography

The root uses a native system sans stack, 14px/1.45 at regular weight. No remote font dependency. Body and action tracking is inherited unless a selector specifies otherwise. Use the actual selector hierarchy instead of creating a second arbitrary type scale.

| Role | Size / weight | Additional values |
| --- | --- | --- |
| Empty conversation title | 31px / 740 | line-height 1.16; tracking -0.045em |
| Onboarding title | 29px | tracking -0.045em; heading weight inherited from heading default |
| Daak wordmark | 26px / 750 | line-height 1; tracking -0.045em |
| Chats/Contacts heading | 23px / 700 | tracking -0.04em |
| Incoming call title | 23px / 700 | line-height 1.25; tracking -0.025em |
| Dialog title | 20px | tracking -0.035em |
| Chat header title | 17px / 690 | 16px at ≤680px; tracking -0.025em |
| Contact row / message | 14px / 650 (name), 400 (message) | messages 1.55 line-height; allow long text to wrap |
| Buttons / search | 13px / 650 (button), 400 (search) | compact controls |
| Metadata | 12px; timestamps 10px | tabular numerals for elapsed time and timestamps |
| Mobile composer and dialog fields | 16px | avoid undersized input text; desktop composer 14px |

## Layout

| Width | Implemented layout |
| --- | --- |
| >1020px | Edge-to-edge grid: 310px navigation + remaining conversation. |
| 681–1020px | 280px navigation; retain the fused selection. |
| ≤680px | Single screen: chat list or conversation. Full-width sidebar, mobile Back navigation, safe-area insets. Hide the ambient field when chat occupies the screen. |

Desktop header: 74px sidebar brand header and 79px minimum chat header, with 20px 28px chat padding. At ≤680px those become 65px sidebar header and 68px minimum chat header. Chat rows use 73px minimum height, 11px gap, and 13px 16px 13px 12px padding (mobile right padding 12px). The chat log uses a 14px gap and 26px vertical padding with horizontal `clamp(20px,4vw,58px)`; medium widths use 25px horizontal padding, mobile 18px 15px. Message groups cap at 75% of width, 86% on mobile.

Add action floats in the list region at right 20px / bottom 14px (mobile bottom 16px); list scroll padding leaves 82px below rows to avoid covering content. Keep identity and network status in their existing footer order. Do not give the desktop shell an outer window margin or rounded enclosure.

## Elevation & Depth

The ambient field is constrained to the navigation width and is pointer-inert. Sidebar uses light `blur(18px) saturate(115%)`, dark `blur(22px) saturate(112%)`. The conversation is flat. The identity floating dialog intentionally disables its own blur because the backdrop already blurs the app; keep this optimization.

| Layer | Actual implementation |
| --- | --- |
| Root shadow `--shadow` | Light: `0 21px 65px rgba(15,45,111,.17)`; dark: `0 21px 70px rgba(0,0,0,.55)`. |
| Composer | `0 7px 22px rgba(29,55,105,.07)` light; none dark. |
| Primary | `inset 0 1px 0 #ffffff24, 0 2px 5px #0056ff18`; add has its own slightly lifted shadow. |
| Dialog | Light `0 24px 70px rgba(9,25,63,.25)`, dark root shadow; backdrop blur 5px. |
| Floating glass | Light `0 24px 60px #102e5929, inset 0 1px 1px #fff9`; dark `0 24px 65px #0006, inset 0 1px 0 #ffffff18`. |
| Voice strip | Light `0 12px 34px #142b5324`; dark `0 12px 34px #0007`. |

### Motion inventory

| CSS token / mechanism | Existing value | Use |
| --- | --- | --- |
| `--motion-fast` | 120ms | tactile action |
| `--motion-normal` | 200ms | small changes |
| `--motion-panel` | 300ms | navigation and modal entry |
| `--motion-launch` | 850ms | first-run icon expands into home |
| `--ease-ui` | `cubic-bezier(0.2,0.75,0.2,1)` | shared UI easing |
| Send-to-bubble | 330ms, `cubic-bezier(.2,.8,.2,1)` | Composer Web Animations API |
| Identity track | 210ms, `cubic-bezier(.2,.75,.22,1)` | snap between front and QR; no transition while dragging |
| Ambient flow/current | 22s / 29s, ease-in-out, alternate | slow layer transforms; pause in hidden tab or identity modal |
| Bilingual brand | 14s two-face crossfade cycle | approximately every 7s show daak. / डाक. |
| Voice arrival | 210ms modal / 180ms strip | brief translation and fade |

Global reduced-motion rules shorten transitions and animations to 0.001ms; shared motion variables to 1ms; specific animation rules are disabled. In this mode the send morph is skipped and identity snap transitions are disabled; direct pointer tracking remains available. Reduced-transparency media rules remove relevant backdrop filters, hide the mesh, and substitute opaque backgrounds. No new animation dependency.

## Shapes

Compact shapes are intentional: 9px icon/tab radius, 10px default action radius, 11px search, 12px compact controls, 14px junction, 15px floating add, 18px dialog, 24px identity card, 21px composer (19px mobile). Avatars are circular with an optional presence indicator. QR cards preserve a white scan zone; no styling of the QR modules.

The selected desktop chat row uses 13px left radii with zero right radii and two concave 14px radial-gradient junctions. It shares `--chat` with the main conversation. On mobile, the row has ordinary 12px rounding and no junctions. Incoming bubbles use `14px 14px 14px 5px` and outgoing bubbles `14px 14px 5px 14px`.

## Components

| Component / source | Spec and behavior |
| --- | --- |
| `Brand`, `MiniBrand` | `App.tsx`, `.brand`, `.brand-mark`, `.brand-switch`. Use the existing 37px blue mascot and bilingual wordmark, not letter tiles or replacement asset. |
| `IconButton` | `App.tsx`, `.icon-button`. Native button with required label, tooltip, disabled state and keyboard focus. 36px minimum square, 7px padding, 9px radius; use larger reachable targets where space permits. |
| Primary / secondary / danger | `.primary`, `.secondary`, `.danger`. 40px minimum height, 10px radius, 10px 17px padding, 8px gap. Primary gradient; secondary opaque; danger muted red (voice end uses distinct solid red). Hover and tactile scale; disabled opacity 0.47. |
| Floating add | `.sidebar-list-region .sidebar-actions .new-button`. 48px desktop, 52px mobile, 15px corner. Overlay rather than consume a list row. |
| Search / tabs | `.search-box`, `.sidebar-tabs`. 40px search, translucent light / graphite dark background, 1px border, 11px radius; focus-within ring. Two equal tabs, selected state via `aria-current`. |
| Chat row / Avatar | `.chat-row`, `.avatar`, `Avatar`. Default 40px initials/photo, 11px presence marker; names truncate in the list, full names allowed in cards. Selection is not evidence of a live connection. |
| `Composer` / message bubbles | Two-row opaque composer; textarea min 60px / max 145px (mobile min 55px), toolbar 59px (mobile 53px). Send 72×40px, radius 26px, blue/cyan glow; disabled dims and desaturates. Messages wrap without horizontal overflow; plain **Seen**, no ticks. |
| `ProfileDialog`, `IdentityCard` | `.identity-float`, `.identity-face`, `.identity-control-strip`. Width min(400px, 100% - 36px), 24px outer radius. Upper profile/brand glass, opaque Identity/QR footer; inline pencil controls; 258px max QR scan area. Two faces remain mounted and swipe uses transform, not repeated blur/layout animation. QR shortcut opens reverse directly; native share with fallback copy/download. |
| Incoming connection | `.request-slab`, `.request-glass`, `.request-controls`. 360px max width, 22px upper inset, username/avatar/abbreviated ID and brand. Opaque recipient controls: prompt, Accept / Decline (44px minimum height), Save to contacts below. All in one surface. |
| Voice call | `VoiceCallButton`, `VoiceCallPanel`. Header phone icon only for supported connected chats. Incoming `.voice-ring` up to 348px, 20px radius, two 48px Accept/Decline controls. Active `.voice-strip` up to 376px, 15px radius, nonmodal; 44px mute/end squares, live timer, playback fallback and terminal dismiss; incoming prompt has a 44px ringtone-enable fallback if autoplay is blocked. At ≤680px compact header and strip span available width with 12px side insets. |
| Call timeline | `.call-timeline-event`. Centered compact neutral notice, opaque/control surface with muted text; 12px type, 10px tabular timestamp, 12px radius, 15px phone/phone-off icon and 7px × 12px padding. Wrap long names and outcomes; no sent-message bubble, gradient or Seen marker. |
| Notification settings | Existing setting rows; show live browser permission state, disable duplicate actions during permission/test requests, and show 12px muted inline delivery/test feedback with a status role. Keep alerts generic for privacy. |
| First run / dialogs | `Onboarding`, `SettingsDialog`, `ConnectDialog`, `DetailsDialog`. One username setup, then home; standard dialogs max 430px, 18px radius, scroll within viewport. Preserve the earlier information-panel design rather than making a duplicate identity card. |

## Do's and Don'ts

### Do

- Use runtime CSS aliases for theme-dependent colors; use the machine-readable frontmatter for design/tool references.
- Keep chat content readable before adding decoration. Preserve the selected-row seam, mobile safe areas, QR quiet zone, explicit connection/call consent, real status text, and keyboard alternatives.
- Reuse existing primitives and the 120/200/300ms motion system for ordinary actions. Respect reduced motion/transparency and background-tab performance.
- When making UI changes, update the matching token reference and component spec together, inspect both light/dark at desktop and mobile widths, and rerun design and relevant browser checks.
- Treat the stylesheet as implementation truth and the original DESIGN.md as owner-approved guidance; get owner review for deliberate visual differences.

### Don't

- Don't use pure black for the shipped dark conversation or restore the superseded `#101116` token simply because it appears in an earlier rule.
- Don't add neon gradients to message bodies, multiple competing primary action styles, detached glass around the whole desktop window, or native blue tap flashes.
- Don't invent call/video controls, delivery ticks, online availability or privacy guarantees. Do not put test-only transport details on ordinary user-facing screens.
- Don't infer accessibility conformance from token values alone. Some existing compact icon/pencil hit areas are below 44px; evaluate target reachability and real contrast rather than claiming compliance.

### Maintenance

This reference is deliberately separate: `DESIGN.md` remains the original decision record, as requested by the owner. The new YAML is a documentation artifact, not an imported theme file or a runtime refactor. Impeccable's root-document coverage warning can still appear because the technical sections are in this separate file. This technical reference is maintained alongside subsequent implementation updates.
