# UML and architecture diagrams
Open in a Mermaid-capable Markdown viewer. The component and activity views use flowchart notation. The sequence and state views show representative paths. Internal packet names are simplified.

## Component view
```mermaid
flowchart TB
 UI[React and Zustand] --> E[DaakEngine]
 E --> S[SignalingManager per route]
 S --> T[Trystero]
 T --> N[Nostr relays or LAN companion]
 S --> P[PeerJS standby online]
 E --> D[WebRTC data channel]
 D <--> R[Remote client]
 E --> V[Voice controller]
 V <-->|Audio| R
 E --> H[(Local history and images)]
 E --> F[Transfer sink]
 F --> O[(Private file storage)]
```

## Sequence · First permanent connection
```mermaid
sequenceDiagram
 participant A as Alice
 participant S as Signaling
 participant B as Bob
 A->>S: Discover Bob and negotiate
 S->>B: Forward signaling
 B-->>S: Answer
 S-->>A: Return answer
 A->>B: Open channel and exchange hello
 B-->>A: Hello and identity proof
 A->>B: Identity proof
 alt Proof invalid
 B-->>A: Close channel
 else First verified request
 B->>B: Display sender and ask for consent
 alt Accept
 B-->>A: Accept
 A->>B: Exchange capabilities and send message
 else Decline
 B-->>A: Decline and close
 end
 end
```

## Activity · Receiving a file
```mermaid
flowchart TD
 A[Receive ordinary offer] --> B{Within route and storage limits?}
 B -->|No| X[Reject offer]
 B -->|Yes| C{User accepts?}
 C -->|No| X
 C -->|Yes| D[Open bounded sink]
 D --> E[Write next chunk]
 E --> F{Write succeeded?}
 F -->|No| G[Cancel and clean up]
 F -->|Yes| H[Acknowledge bytes]
 H --> I{Complete?}
 I -->|No| E
 I -->|Yes| J[Finalize and offer download]
```

## State · Chat lifecycle
```mermaid
stateDiagram-v2
 [*] --> connecting
 connecting --> verifying: permanent
 connecting --> pending: outgoing temporary
 connecting --> incoming: incoming temporary
 verifying --> failed: invalid proof
 verifying --> pending: await peer
 verifying --> incoming: ask local user
 verifying --> connected: mutual trust accepted
 incoming --> connected: accept
 pending --> connected: peer accepts
 connected --> reconnecting: recoverable loss
 reconnecting --> connected: continuity verified
 reconnecting --> failed: deadline expires
 connected --> closed: deliberate end
 closed --> [*]
 failed --> [*]
```
Changing discovery mode leaves the connected state unchanged. A timeline can remain visible after the session closes.
