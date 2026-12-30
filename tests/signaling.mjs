// Test-only, loopback-bound signaling. No production service or messages stored.
import { PeerServer } from "peer";

PeerServer({ host: "127.0.0.1", port: 9000, path: "/daak" }, () => {
  console.log("Local test signaling listening on 127.0.0.1:9000/daak");
});
