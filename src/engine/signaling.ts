// GHOSTLINK's signaling boundary. Application packets and DTLS identity proofs
// are independent of the discovery mechanism.
import Peer, { type PeerJSOption } from "peerjs";
import type { NostrTransport } from "./nostr-transport";

export const PRESENCE_LABEL = "ghostlink-presence-v1";
export const DEFAULT_LABEL = "daak-chat-v1";
export type Transport = "peerjs" | "nostr";
export interface SignalConnection {
  readonly peer: string;
  readonly label: string;
  readonly connectionId: string;
  readonly peerConnection: RTCPeerConnection;
  readonly open: boolean;
  readonly transport?: Transport;
  send(data: unknown): void;
  close(): void;
  on(event: "open" | "close", fn: () => void): unknown;
  on(event: "data" | "error", fn: (data: unknown) => void): unknown;
  on(event: "iceStateChanged", fn: (state: RTCIceConnectionState) => void): unknown;
}

export class SignalingManager {
  private alternate?: NostrTransport;
  private loading?: Promise<NostrTransport | undefined>;
  private route?: string;
  private config?: RTCConfiguration;
  private generation = 0;
  private disposed = false;
  private usable = false;
  private warmTimer?: ReturnType<typeof setTimeout>;
  private blocked = false;
  // Test-only modes never contact public services.
  readonly enabled = import.meta.env.MODE !== "simulation" && import.meta.env.MODE !== "integration";
  readonly alternateOnly = import.meta.env.MODE === "nostr-integration";
  get ready() { return this.usable; }
  constructor(
    private incoming: (raw: SignalConnection) => void,
    private changed: () => void,
  ) {}
  createPeer(route: string, options: PeerJSOption) {
    return new Peer(route, options);
  }
  configure(route: string, config: RTCConfiguration | undefined) {
    if (route === this.route && JSON.stringify(config) === JSON.stringify(this.config)) return;
    this.generation++;
    clearTimeout(this.warmTimer);
    this.warmTimer = undefined;
    this.blocked = false;
    this.alternate?.dispose();
    this.alternate = undefined;
    this.loading = undefined;
    this.usable = false;
    this.route = route;
    this.config = config;
  }
  // Let initial rendering and onboarding settle before warming the backup.
  warm() {
    if (!this.enabled || this.disposed || this.blocked || this.alternate || this.loading || this.warmTimer) return;
    if (this.alternateOnly) { void this.start(); return; }
    this.warmTimer = setTimeout(() => { this.warmTimer = undefined; void this.start(); }, 1200);
  }
  // An explicit connection attempt need not wait for idle warm-up.
  start(): Promise<NostrTransport | undefined> {
    if (!this.enabled || this.disposed || this.blocked || !this.route) return Promise.resolve(undefined);
    clearTimeout(this.warmTimer);
    this.warmTimer = undefined;
    if (this.alternate) return Promise.resolve(this.alternate);
    if (this.loading) return this.loading;
    const generation = this.generation;
    const route = this.route;
    const config = this.config;
    this.loading = import("./nostr-transport").then(({ NostrTransport }) => {
      if (generation !== this.generation || this.disposed) return;
      const alt = new NostrTransport(route, config, this.incoming, ready => {
        if (generation !== this.generation || this.disposed) return;
        this.usable = ready;
        this.changed();
      });
      this.alternate = alt;
      return alt;
    }).catch(() => undefined).finally(() => {
      if (generation === this.generation) this.loading = undefined;
    });
    return this.loading;
  }
  async dial(route: string, label = DEFAULT_LABEL): Promise<SignalConnection> {
    const alt = await this.start();
    if (!alt) throw Error("Alternative signaling unavailable");
    return alt.dial(route, label);
  }
  // Never use a backup inbox to silently bypass a duplicate permanent ID.
  blockIdentity() {
    this.blocked = true;
    this.generation++;
    clearTimeout(this.warmTimer);
    this.warmTimer = undefined;
    this.alternate?.dispose();
    this.alternate = undefined;
    this.loading = undefined;
    this.usable = false;
  }
  retry() { this.blocked = false; this.warm(); }
  dispose() {
    this.disposed = true;
    clearTimeout(this.warmTimer);
    this.generation++;
    this.alternate?.dispose();
    this.alternate = undefined;
    this.usable = false;
  }
}
