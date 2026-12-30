# Daak visual system — development implementation

See `docs/UI-DISCUSSION.md` for owner-approved decisions. This is a provisional implementation record; screenshot review remains required before release.

- Materials: edge-to-edge desktop shell without inset margins, outer frame, outer rounding or max-size limits. A flowing blue/lavender mesh sits behind the navigation glass; the conversation remains opaque. Shared selected chat and conversation surfaces use concave 14px junctions with no gutter.
- Motion: two slow, independent CSS gradient currents, constrained to the sidebar's visible area. No canvas or extra dependency. Pause in hidden tabs, hide behind full-screen mobile conversations, and provide a static mesh for reduced motion and opaque surfaces for reduced transparency.
- Brand colors: #0056FF, #2277FF, #000000, #E3E7FC, #FFFFFF. Dark theme: near-black charcoal conversation (#101116), graphite controls/surfaces, tinted black glass with deeper animated royal-blue currents concentrated lower in the sidebar. Blue is reserved for actions, selected contact text, the quieter outgoing bubble, and a luminous cyan send control. Muted but readable monogram colors; semantic green/red are not brand accents. The light theme is unchanged.
- Typography: system UI sans, readable 13–14px content, 23px section title, 31px empty-state title. No external fonts or images. Provisional original mail symbol and CSS speech glyph, not a final brand identity.
- Composer: separate input and attachment toolbar, rounded 21px box, 72×40px luminous cyan/sky-blue send pill with upward arrow. Readable disabled state.
- Interaction: chats-first; explicit pairing and incoming consent; real session status; per-chat in-memory drafts and transcripts. Show no fake calls, assistant or receipt controls.
- Responsive: desktop split at 681px; smaller viewports navigate list and conversation separately, respecting safe-area insets. Reduced-motion and reduced-transparency alternatives.

## Identity slab refinement

- My identity and direct QR sharing use one translucent floating surface, with the animated gradient extending to its edges. The visible face contains the profile, compact Daak wordmark and controls; no surrounding opaque modal or duplicate edit form. Inline username changes and cropped profile photos save immediately on-device.
- The shared reverse face contains the QR code in a white, high-contrast scan zone. Horizontal swipe tracks touch movement, with snap-back, button alternatives and reduced-motion support. The share control prepares a PNG of the public QR card and its signed contact URL for the native share sheet; browsers without file sharing offer copy and download inside the card. The QR face retains a compact permanent-mode action only when needed for receiving permanent connections.
- An incoming connection request and all consent actions sit on one glass slab; the conversation-details (i) panel uses the earlier avatar/name/status layout.
- The add action floats above the conversation list, independent of list layout. Browser history handles mobile chat navigation, modal close and QR face changes.

## Two-material card update

- The identity and incoming request slabs are one floating card each: the upper profile/Daak section is glass gradient, and the attached bottom control strip is opaque. The identity footer contains Identity / QR code; the request footer contains the sender's name, Accept / Decline, and Save to contacts below. The QR face retains its high-contrast scan area.
- Both identity faces remain mounted with a cached QR. Swipe moves only the horizontal transform once per animation frame, with no layout/blur animation per pointer movement; height adjusts once on face selection. Reduced motion remains supported.
