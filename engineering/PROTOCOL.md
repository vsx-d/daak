# Protocol field guide
Use alongside the [low-level design](03-LLD.md). This guide covers the negotiated paths in this snapshot. See the engine source for complete packet validation.

| Stage | Representative labels or fields | Receiver rule |
|---|---|---|
| Address | vchat- followed by temporary code, or gl2- permanent identifier | Reject self-dial and mismatched identity types |
| Authentication | id-hello, id-proof | Verify expected key and channel binding before trusting a permanent peer |
| Consent | accept, decline | Keep ordinary messaging disabled until acceptance or authorized mutual pairing |
| Recovery setup | resume-key, resume-key-ok | Retain session-specific recovery material privately |
| Resume | resume-start, resume-challenge, resume-proof, resume-ok | Require a matching eligible session, current deadline and valid continuity proof |
| History | Request and explicit response | Validate imported messages and reject remote call events |
| Transfer | Offer, acceptance, chunks, acknowledgement, completion | Enforce route and sink limits throughout |

For compatibility review, trace incoming packets through `src/engine/engine.ts`, proof handling through `src/engine/protocol/identity.js`, and negotiated transfers through `src/engine/protocol/file-transfer.js`. Test both clients after a wire change. Keep unrecognized capabilities optional and never infer consent from version compatibility.
