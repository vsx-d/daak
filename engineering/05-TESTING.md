# Test plan and execution report
## Recorded run · 2 January 2027
Linux workspace, Node 24.24.0, installed project dependencies and source tree identified in the [index](../START-HERE.md). Both commands completed successfully. The evidence directory contains the console output.

| Check | Result | Interpretation |
|---|---|---|
| npm test | 18 passed, 0 failed, 0 skipped | Node test suite |
| npm run build | Passed | TypeScript and Vite production build |
| Browser and physical devices | Unexecuted in this run | No cross-device acceptance claim |

Vite reported a 519.14 kB minified entry chunk, 154.03 kB gzip. The size warning remains open. No public relay latency, battery, throughput or uptime was measured.

## Automated coverage
| Group | Files in tests/ | Evidence and limit |
|---|---|---|
| A1 | identity-switch.test.mjs | Real engine with simulated Nostr and PeerJS links. Both directions switch, original-route recovery and cleanup |
| A2 | protocol.test.mjs | Identity and recovery proof binding. No independent audit |
| A3 | protocol.test.mjs, gif.test.mjs | Quotas, consent, byte preservation, write backpressure, failures, storage and animated media |
| A4 | voice.test.mjs, ringtone.test.mjs, notifications.test.mjs | Call control, cancellation, local events and simulated browser alerts |
| A5 | lan.test.mjs | Two local companions using multicast and signaling on one host |

## Reproduce
Use the source checkout with its lockfile. Run the following from the repository root. The final two commands use separate terminals. The smoke test requires Python Playwright and Chromium.

```sh
npm ci
npm test
npm run build
python -m http.server 4173 --bind 127.0.0.1 --directory dist
python tests/browser_smoke.py
```

## Pending acceptance tests
Use disposable profiles A and B, test data and consented microphones. Record OS, browser, build, network, observed result and logs stripped of keys and contact links. Requirements are indexed in [the SRS](01-SRS.md).

| Case | Procedure | Expected result |
|---|---|---|
| M1 | Start with empty storage, try a blank name, set a name, reload, exchange temporary codes and accept. | Blank name blocked, profile restored, temporary chat unverified. |
| M2 | Connect via signed link. Decline once, retry, accept and save on both sides. Reopen together, then repeat after removing one contact. | First request prompts. Mutual contacts can reconnect silently. One-sided trust cannot silently bypass approval. |
| M3 | Switch identity during chat, send both ways, interrupt transport briefly and restore. Repeat beyond 120 seconds. End deliberately in a fresh session. | Short loss permits authenticated recovery on original route. Long loss expires. Delivered end closes both views without redial. |
| M4 | Hide B, send from A, then open B. Delete B's copy. Request history twice, declining first and approving second. | Seen follows viewing. A retains its copy. Only approval imports history. |
| M5 | Allow notifications, background B while reachable, call, decline, retry, accept, mute and hang up. Repeat with permission denied. | Ring stops on each terminal outcome. Audio ends. Denial leaves no live microphone. Record OS alert behavior separately. |
| M6 | Disconnect WAN on two LAN devices, start companions, decline once, transfer a 250 MB test file to disk and compare checksums. Repeat with exhausted quota. | Matching bytes on success. Failed write stops progress. Confirm small trusted preview separately. |
| M7 | Attempt a thirteenth live session, a second concurrent call and a 401st timeline entry. Reload. | Extra sessions and calls blocked. Latest 400 entries retained. |

For release review, investigate any unexpected trust bypass, corrupt transfer or live microphone after hang-up before distribution. Delete test profiles and files after recording results.
