# Security review notes
This snapshot has no independent audit attached. The following review covers the boundaries documented in the engine and its tests.

| Asset and threat | Current control | Remaining exposure |
|---|---|---|
| Contact impersonation | Permanent key proof and channel binding | A copied display name or temporary code gives no assurance of real-world identity |
| Conversation content | WebRTC transport and peer approval | Recipients can copy content. A compromised endpoint can read it |
| Recovery authorization | Session-bound proofs and deadline | Loss of the live session may require fresh consent |
| Local data | Origin-scoped storage and local deletion | Shared browser profiles can expose history. Clearing storage can erase keys |
| Availability and metadata | Alternative signaling paths and bounded transfer policy | Relay operators can observe metadata. LAN advertisements are visible to nearby devices |

For a suspected incident, preserve the build ID and minimal reproduction using disposable identities. Remove real links, keys, conversations, network addresses and attachments from evidence before sharing. Coordinate sensitive findings privately with the maintainer. No reporting address or response deadline is assumed.
