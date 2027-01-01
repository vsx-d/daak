# Architecture decision records

These retrospective records describe choices implemented in this snapshot. Alternatives are engineering comparisons reconstructed for review. The project has no recorded formal approval dates here. Test IDs refer to [the test plan](05-TESTING.md).

## ADR-001 · WebRTC transport

**Status** · Implemented

Private chat and files need a path between reachable browsers. Use data channels for messages and files and a separate audio connection for calls.

**Alternative** · A hosted message broker could queue offline messages but would introduce server-side retention.

**Consequences** · Both peers must be reachable. Revisit if asynchronous delivery becomes a requirement.

**Checks** · A3, A4

## ADR-002 · Trystero discovery

**Status** · Implemented

Known contacts should find each other without repeated full connection attempts. Prefer Trystero with Nostr and maintain up to eight private rendezvous channels for eligible contacts.

**Alternative** · Periodic polling of every saved contact generates repeated work.

**Consequences** · A discovery event still requires authentication. Measure wake-up delay with large contact lists.

**Checks** · A1, M2

## ADR-003 · PeerJS fallback

**Status** · Implemented

Relay availability varies across networks. Retain PeerJS as a standby signaling path in internet mode.

**Alternative** · A single signaling path simplifies cleanup but removes an independent fallback.

**Consequences** · Both paths must obey the same identity and consent rules. Test simultaneous dials and duplicate rows.

**Checks** · A1, M3

## ADR-004 · Two identity modes

**Status** · Implemented

A short exchange and an ongoing friendship have different continuity needs. Offer temporary codes and browser-held permanent keys. Bind permanent verification to the channel.

**Alternative** · An account directory would add registration and recovery infrastructure.

**Consequences** · Clearing storage can erase the permanent key. A known name alone cannot restore trust.

**Checks** · A2, M1, M2

## ADR-005 · Incremental disk writes

**Status** · Implemented

Large transfers can exceed mobile memory limits. Stream chunks into private storage and acknowledge completed writes. Limit memory-only reception.

**Alternative** · Accumulating every chunk in memory makes memory consumption grow with file size.

**Consequences** · Disk quota, export space and cleanup become visible constraints. Revisit when crash recovery is added.

**Checks** · A3, M6

## ADR-006 · Session ownership

**Status** · Implemented

Rebuilding a single signaling manager on mode change disconnected existing chats. Keep a route-specific slot until its last session ends. Select a separate active slot for discovery.

**Alternative** · Forcing users to end all chats simplified resource management but interrupted conversations.

**Consequences** · Old slots consume resources temporarily. Reject fresh requests on inactive routes and test recovery after switching.

**Checks** · A1, M3

## ADR-007 · Offline LAN companion

**Status** · Implemented

Nearby users need discovery without public infrastructure. Run a companion on each participating device for multicast discovery and local signaling.

**Alternative** · Manual exchange of connection descriptions avoids installation but adds repeated pairing work.

**Consequences** · The helper needs network permissions. Isolated clients may remain unreachable. Reconsider for native mobile builds.

**Checks** · A5, M6
