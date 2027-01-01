# Software requirements specification
Daak · Development baseline · 2 January 2027

## Purpose and boundaries
Friends and known contacts use Daak to exchange messages, files and one-to-one audio while both devices are reachable. A person may use a temporary code for a short conversation or share a persistent browser identity with someone they expect to contact again. The same person can hold both kinds of session concurrently.

This specification follows the scope, interface, requirement and verification structure of ISO/IEC/IEEE 29148. It records the current design without a formal conformance assessment. Each row defines an observable acceptance condition. Verification status appears in [the test report](05-TESTING.md).

## Actors and interfaces
The initiator supplies a code or contact. The recipient decides whether to accept an unfamiliar peer. Either participant may end a session or decline a call. A device operator starts the optional LAN companion. The browser controls microphone permission, storage and notification delivery. Signaling services exchange connection information. No server mailbox is assumed.

## Functional requirements
| ID | Required outcome | Verification |
|---|---|---|
| FR01 | A first-time user must provide a display name. Reloading on the same origin restores the saved profile when storage is available. | M1 |
| FR02 | A valid temporary code must allow a request. The UI must distinguish this unverified connection from a permanent one. | M1 |
| FR03 | Permanent peers must prove possession of the expected identity key before Daak shows a verified connection. A mismatched proof must prevent acceptance. | A2, M2 |
| FR04 | Previously authenticated contacts with mutual saving and automatic connection enabled may reconnect silently after fresh proof. An unknown sender must require consent. | M2 |
| FR05 | Changing mode must preserve existing chats and their original recovery routes. Only the selected identity may accept fresh sessions. | A1, M3 |
| FR06 | A connected user must be able to send text and see typing activity. A Seen receipt must correspond to viewing the conversation. | M4 |
| FR07 | Local deletion must leave the remote copy alone. Restoring history from a peer must require approval for that request. | M4 |
| FR08 | A voice call must require acceptance and microphone permission. Either device may hang up. Each client records its own call events. | A4, M5 |
| FR09 | Ordinary file offers must require consent. Eligible mutually trusted peers may exchange supported inline images below 2 MB without an extra prompt. | A3, M6 |
| FR10 | Two companions on a compatible local subnet must discover each other without internet access. The user must still approve an unfamiliar contact. | A5, M6 |
| FR11 | An unexpected transport loss may trigger authenticated recovery. An explicit end must close both views when the end packet is delivered and pause automatic redial. | A1, M3 |
| FR12 | With permission and an active receiver, background messages and incoming calls should generate notifications. Ending a call must stop its ringtone. | A4, M5 |

## Quality and capacity requirements
| ID | Acceptance boundary | Verification |
|---|---|---|
| Q1 | Limit live sessions to 12 and simultaneous voice calls to one per client. | M7, A4 |
| Q2 | Limit each conversation to 400 recent timeline entries. Storage loss must never be presented as cloud recovery. | M7 |
| Q3 | A disk receiver must acknowledge committed writes only. Failure must cancel the transfer. Memory-only reception must stay within 16 MB. | A3, M6 |
| Q4 | Recovery must expire after the 120-second window. A failed proof must never restore an authenticated session. | A2, M3 |

## Constraints and open questions
Temporary describes the code lifetime. Local conversation history can outlive the connection. Reloading can change a code. Clearing origin data may remove a permanent identity. Delivery to a closed browser, multi-device account sync and crash-resumable file downloads fall outside this baseline. Connection latency and battery targets require field measurements before adoption.
