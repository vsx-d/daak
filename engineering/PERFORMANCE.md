# Performance measurement plan
The [build evidence](../evidence/build.txt) reports output sizes. Historical lab observations appear in [ENGINE](../docs/ENGINE.md). Do not infer cellular performance from these figures.

| Question | Experiment | Report |
|---|---|---|
| How soon can a user type? | Compare cold and warm launches per browser with the same profile and storage size. | Navigation to usable input, median and p95 |
| How fast is discovery? | Timestamp peer availability, presence proof and connected state. Separate first contacts, mutual contacts and fallback. | Success count over attempts, failures by stage, median and p95 latency |
| Does disk streaming bound memory? | Send 10, 100 and 250 MB files over confirmed LAN. Sample process memory and storage during transfer and export. | Peak above idle, committed bytes per second, checksum match |

Use at least 30 trials per latency condition as a proposed starting point. Keep failures in the denominator. Record browser, hardware, route, network and sample count. Report long-tail estimates cautiously with small samples.
