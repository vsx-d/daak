# Daak visual system — development implementation

See `docs/UI-DISCUSSION.md` for owner-approved decisions. This is a provisional implementation record; screenshot review remains required before release.

- Materials: blue/lavender ambient backdrop, unified translucent navigation shell, substantially opaque conversation. Shared selected chat and conversation surfaces use concave 14px junctions with no gutter. Shell corner radius 15px.
- Brand colors: #0056FF, #2277FF, #000000, #E3E7FC, #FFFFFF. Dark theme uses derived dark navy surfaces and higher-contrast foregrounds; semantic green/red are not brand accents.
- Typography: system UI sans, readable 13–14px content, 23px section title, 31px empty-state title. No external fonts or images. Provisional original mail symbol and CSS speech glyph, not a final brand identity.
- Composer: separate input and attachment toolbar, rounded 21px box, 72×40px luminous cyan/sky-blue send pill with upward arrow. Readable disabled state.
- Interaction: chats-first; explicit pairing and incoming consent; real session status; per-chat in-memory drafts and transcripts. Show no fake calls, assistant or receipt controls.
- Responsive: desktop split at 681px; smaller viewports navigate list and conversation separately, respecting safe-area insets. Reduced-motion and reduced-transparency alternatives.
