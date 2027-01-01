// GHOSTLINK's signaling boundary. Application packets and DTLS identity proofs
// are independent of the discovery mechanism.
import Peer, { type PeerJSOption } from "peerjs";
import type { PairCredential } from "./rendezvous";
import type { NostrTransport } from "./nostr-transport";
import { LAN_MODE } from "./lan";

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
  private primary?: NostrTransport;
  private loading?: Promise<NostrTransport | undefined>;
  private route?: string;
  private config?: RTCConfiguration;
  private generation = 0;
  private disposed = false;
  private usable = false;
  private blocked = false;
  private pairs: PairCredential[] = [];
  // Test-only modes never contact public services.
  readonly enabled = import.meta.env.MODE !== "simulation" && import.meta.env.MODE !== "integration";
  readonly nostrOnly = LAN_MODE || import.meta.env.MODE === "nostr-integration";
  get ready() { return this.usable; }
  constructor(
    private incoming: (raw: SignalConnection) => void,
    private changed: () => void,
    private pairChanged: (id: string, available: boolean) => void,
  ) {}
  createPeer(route: string, options: PeerJSOption) {
    return new Peer(route, options);
  }
  configure(route: string, config: RTCConfiguration | undefined) {
    if (route === this.route && JSON.stringify(config) === JSON.stringify(this.config)) return;
    this.generation++;
    this.blocked = false;
    this.primary?.dispose();
    this.primary = undefined;
    this.loading = undefined;
    this.usable = false;
    if (route !== this.route) this.pairs = [];
    this.route = route;
    this.config = config;
  }
  setPairs(pairs: PairCredential[]) { this.pairs = pairs; this.primary?.setPairs(pairs); }
  pairManaged(id: string) { return this.primary?.pairManaged(id) ?? false; }
  pairAvailable(id: string) { return this.primary?.pairAvailable(id) ?? false; }
  // Load separately from the startup UI, but register the primary immediately
  // once onboarding finishes. PeerJS is kept reachable as a standby listener.
  warm() {
    if (!this.enabled || this.disposed || this.blocked || this.primary || this.loading) return;
    void this.start();
  }
  start(): Promise<NostrTransport | undefined> {
    if (!this.enabled || this.disposed || this.blocked || !this.route) return Promise.resolve(undefined);
    if (this.primary) return Promise.resolve(this.primary);
    if (this.loading) return this.loading;
    const generation = this.generation;
    const route = this.route;
    const config = this.config;
    this.loading = import("./nostr-transport").then(({ NostrTransport }) => {
      if (generation !== this.generation || this.disposed) return;
      const primary = new NostrTransport(route, config, this.incoming, ready => {
        if (generation !== this.generation || this.disposed) return;
        this.usable = ready;
        this.changed();
      }, (id, available) => {
        if (generation === this.generation && !this.disposed) this.pairChanged(id, available);
      });
      this.primary = primary;
      primary.setPairs(this.pairs);
      return primary;
    }).catch(() => undefined).finally(() => {
      if (generation === this.generation) this.loading = undefined;
    });
    return this.loading;
  }
  async dial(route: string, label = DEFAULT_LABEL): Promise<SignalConnection> {
    const primary = await this.start();
    if (!primary) throw Error("Trystero signaling unavailable");
    return primary.dial(route, label);
  }
  // Neither inbox may silently bypass a duplicate permanent ID.
  blockIdentity() {
    this.blocked = true;
    this.generation++;
    this.primary?.dispose();
    this.primary = undefined;
    this.loading = undefined;
    this.usable = false;
  }
  retry() { this.blocked = false; this.warm(); }
  dispose() {
    this.disposed = true;
    this.generation++;
    this.primary?.dispose();
    this.primary = undefined;
    this.usable = false;
  }
}
