# Low-level design
Paths below resolve against the source snapshot listed in the [index](../START-HERE.md).

## Objects and ownership
| Type | State | Lifecycle |
|---|---|---|
| SignalSlot | route, signaling manager, optional PeerJS peer, retry timer, attempts, idle timestamp | Indexed by local route. One is selected for discovery |
| Session | view, owner, link, recovery and transfer state | Map entry persists across transport replacement |
| Link | Transport callbacks, channel state and negotiation timers | Detached on failure or end |
| Contact | ID, public key, display fields, autoConnect | Saved locally and checked against proofs |
| Message | ID, text, time, direction, optional seen, image or callEvent | Timeline entry keyed independently of transport |

## Mode change algorithm
1. In `src/engine/engine.ts`, `setMode` increments a generation counter. After async identity loading, discard superseded results. Temporary selection reuses a live code or generates a fresh one.
2. `boot` finds or creates the selected slot. Clear the previous slot's discovery pairs. Keep live connections bound through `sessionRoute` and `slotFor`.
3. Reconfigure the selected signaling manager. An identical route and ICE configuration cause an early return in `signaling.ts`. Warm discovery and refresh nearby peers.
4. `incoming` rejects new inactive-route connections. Resume requests must match the original session and slot. The presence probe alone cannot authorize resumed messages.
5. `pruneSlots` releases an inactive slot after more than two idle seconds, allowing the final end packet to leave. Disposal removes timers and destroys standby resources.

## Negotiation and recovery
`connect` validates the code or contact, rejects self-dial and reuses an existing live conversation. A local temporary lookup gets a 400 ms opportunity before network dialing. The network path prefers Trystero when enabled. In simultaneous permanent dials the lower-ID caller wins. Permanent peers exchange hello and proof messages before consent. A pending outgoing session cannot send ordinary messages.

On eligible loss the engine records a secret, attempt count, deadline and local-route flag. The original caller probes for authenticated presence. The receiver validates the matching session. A successful probe permits dialing the resume channel. A separate challenge verifies continuity before sending resumes. The 120-second deadline bounds this process. Explicit termination clears the recovery material. See `recovery.ts` and [protocol notes](PROTOCOL.md).

## Local writes
`local-data.ts` trims names to 48 characters and bounds avatar data URLs to 45,000 characters in JPEG, PNG or WebP format. Profile data uses `daak.profile.v1`. IndexedDB uses `daak-local-v2`. Migration retains legacy history until the stored source can safely be removed. Imported messages pass through `cleanMessage`, which rejects peer-supplied call events. Stored local events follow a separate validation path.

## File flow
`protocol/file-transfer.js` coordinates binary and legacy paths. The policy in `relay.js` limits ordinary direct transfers to 200 MB and relay or unknown routes to the restricted 20 MB session budget. Confirmed direct LAN binary transfers can negotiate up to 2 GB with disk support. The legacy path stays capped at 200 MB. A weaker receiver may lower any ceiling.

`file-sink.js` handles the private file writer. On a completed chunk write the receiver acknowledges progress. Slow writes therefore slow the sender. Cancellation removes temporary data when cleanup succeeds. Download exports the completed file and may need additional free space. An interrupted browser process may leave temporary data behind.

## Voice and alerts
`voice.ts` uses the chat link for control and a separate audio peer connection. A second call receives busy handling. Cancel while permission is pending must prevent a late microphone grant from reviving a call. `ringtone.ts` owns the ringing loop. `notifications.ts` coordinates permission and service-worker delivery. A service worker alone cannot keep the peer channel alive.
