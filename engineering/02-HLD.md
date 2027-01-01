# High-level design
## System boundary
Daak ships a static React client. Each browser runs its own GHOSTLINK-derived engine and owns its profile, trust decisions and history. Opening a second device creates a separate local installation. A shared username alone gives neither installation access to the other.

| Layer | Responsibilities | Boundary |
|---|---|---|
| UI and Zustand | Select chat, edit profile, capture user intent, render snapshots | UI actions enter the engine through commands |
| DaakEngine | Own sessions, apply trust, manage consent and coordinate recovery | One active discovery identity and retained routes for live sessions |
| SignalingManager | Coordinate Trystero/Nostr and PeerJS standby | Discovery information can leave the device |
| WebRTC | Carry chat and transfer data, negotiate separate audio | Direct connectivity depends on network conditions. TURN may relay traffic |
| Local persistence | Keep profile, recent history, image data and temporary downloads | Storage belongs to the browser origin |
| Local companion | Advertise peers on the subnet and provide local signaling | Optional process on each LAN device |

## Deployment paths
**Hosted.** A browser loads the static bundle over HTTPS. Trystero uses Nostr for rendezvous. PeerJS provides a fallback where enabled. ICE negotiates a viable transport. A successful signaling registration does not prove the recipient is available. Only a usable channel, the applicable identity checks and consent make a conversation ready.

**Offline LAN.** Each participant prepares the build and starts the companion with `npm run lan`. The client opens at `http://127.0.0.1:17689`. UDP multicast on 17691 announces local presence. TCP 17690 handles local signaling. Host-only ICE keeps the route local. Router isolation can prevent discovery. The hosted origin and loopback origin hold separate profiles. Nearby advertisements expose the selected name and discovery ID to the subnet.

## A conversation across an identity switch
Alice starts a temporary conversation with Bob. She selects permanent identity and opens a saved chat with Cara. Bob's session continues on the original temporary route. If that channel breaks, recovery uses its original route and secret. A new request to the inactive code is rejected. Once the last temporary session ends, its idle signaling resources are released. Returning to temporary mode before that point reuses the active code.

## Failure boundaries
A signaling outage can prevent new calls to peers while a working data channel continues. A browser suspension can interrupt both. If the disk fills, the transfer stops and the peer receives a failure indication when reachable. Reopening a saved timeline restores local data independently of network state.

## Trust and privacy
A verified identity means continuity of a key. It does not establish a person's legal identity. Treat received names, files and history as untrusted input. Signaling operators can observe connection metadata. A peer can retain received content. Local storage is accessible to the browser profile. See [security notes](../SECURITY.md) and [diagrams](04-UML.md).
