# Proposed engineering roadmap
These priorities are recommendations without committed delivery dates.

1. Run M1–M5 on Android and desktop using Wi-Fi and cellular connections. Record signaling route and distinguish OS suspension from unreachable peers.
2. Run M6 on two physical hosts. Compare file hashes, peak memory and export space. Repeat after quota exhaustion and cancellation.
3. Measure cold startup and connection latency using the [measurement plan](engineering/PERFORMANCE.md). Investigate the main bundle warning.
4. Evaluate native mobile LAN discovery and crash-recoverable transfers after documenting installation, retention and cleanup costs.
