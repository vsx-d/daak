// Trystero 0.27 Nostr discovery. Rooms are invisible, scoped rendezvous inboxes,
// never chat groups. All GHOSTLINK data is targeted to a direct WebRTC peer.
import { joinRoom, getRelaySockets, type Room, type DataPayload, type JsonValue } from "@trystero-p2p/nostr";
import type { SignalConnection } from "./signaling";
import { LAN_MODE, LAN_RELAY } from "./lan";
import { PRESENCE_LABEL, DEFAULT_LABEL } from "./signaling";
import { RESUME_PRESENCE_LABEL } from "./recovery";
import { MAX_WARM_PAIRS, type PairCredential } from "./rendezvous";
const LABELS = new Set([DEFAULT_LABEL, PRESENCE_LABEL, "daak-auto-v1", "daak-auto-open-v1", "ghostlink-resume-v1", RESUME_PRESENCE_LABEL]);
const validRoute = (route: unknown): route is string =>
  typeof route === "string" && /^(?:gl2-[a-f0-9]{64}|vchat-[a-z]{3,7}\d{4})$/.test(route);
const inboxRoute = (route: string) => route.replace(/^glp-([a-f0-9]{64})$/, "gl2-$1");
const presenceRoute = (route: string, label: string) =>
  label === PRESENCE_LABEL ? route.replace(/^gl2-/, "glp-") : route;
const sidValid = (sid: unknown): sid is string => typeof sid === "string" && /^[a-f0-9]{32}$/.test(sid);
const newSid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
const MAX_ROOMS = 25; // own inbox + warm pairs + bounded outgoing discovery
const MAX_LINKS = 24;
const MAX_PACKET = 2 * 1024 * 1024;
type Frame = { kind: string; sid?: string; route?: string; label?: string };
const frame = (value: unknown): Frame | undefined =>
  value && typeof value === "object" && !Array.isArray(value) && typeof (value as Frame).kind === "string" ? value as Frame : undefined;

type EventName = "open" | "close" | "data" | "error" | "iceStateChanged";
type Handler = (value: any) => void;
class NostrConnection implements SignalConnection {
  readonly transport = "nostr" as const;
  open = false;
  private ended = false;
  private chain = Promise.resolve();
  private handlers = new Map<EventName, Handler[]>();
  private timeout: ReturnType<typeof setTimeout>;
  peerId?: string;
  private pc?: RTCPeerConnection;
  constructor(
    readonly peer: string,
    readonly label: string,
    readonly connectionId: string,
    readonly outgoing: boolean,
    private transmit: (data: DataPayload, metadata: Frame, target: string) => Promise<void>,
    private release: () => void,
  ) {
    this.timeout = setTimeout(() => this.fail(Error("Nostr discovery timed out")), 18000);
  }
  get peerConnection() { return this.pc!; } // only consumed after open
  get closed() { return this.ended; }
  bind(peerId: string, pc: RTCPeerConnection) {
    if (this.ended || this.peerId) return false;
    this.peerId = peerId;
    this.pc = pc;
    return true;
  }
  on(event: EventName, fn: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
    return this;
  }
  private emit(event: EventName, data?: unknown) {
    for (const fn of this.handlers.get(event) ?? []) fn(data);
  }
  markOpen() {
    if (this.ended || !this.pc || this.open) return;
    clearTimeout(this.timeout);
    this.open = true;
    this.emit("open");
  }
  receive(data: DataPayload) {
    if (this.open && !this.ended) this.emit("data", data instanceof Uint8Array ? data.slice().buffer : data);
  }
  private enqueue(data: DataPayload, metadata: Frame) {
    const target = this.peerId;
    if (!target) throw Error("Nostr peer not bound");
    this.chain = this.chain.then(() => this.transmit(data, metadata, target)).catch(e => {
      if (!this.ended) this.fail(e);
    });
  }
  control(kind: string, extra: Partial<Frame> = {}) {
    this.enqueue(null, { kind, sid: this.connectionId, ...extra });
  }
  send(data: unknown) {
    if (!this.open || this.ended) throw Error("Data channel closed");
    // GHOSTLINK only sends JSON, strings and binary frames. No base64 encoding.
    this.enqueue(data as DataPayload, { kind: "wire", sid: this.connectionId });
  }
  fail(error: unknown) {
    if (!this.ended) {
      this.emit("error", error);
      this.close();
    }
  }
  remoteClose() { this.end(false); }
  close() { this.end(true); }
  private end(notify: boolean) {
    if (this.ended) return;
    this.ended = true;
    this.open = false;
    clearTimeout(this.timeout);
    if (notify && this.peerId) this.control("close");
    // Flush queued terminal packets before allowing the outgoing room to leave.
    const deadline = setTimeout(this.release, 1500);
    void this.chain.finally(() => { clearTimeout(deadline); this.release(); });
    this.emit("close");
    this.handlers.clear();
  }
}
type Inbox = { room: Room; links: Map<string, NostrConnection>; listener: boolean;
  pair?: PairCredential; warm: boolean; candidates: Set<string>; available: boolean;
  idle?: ReturnType<typeof setTimeout> };
const pairKey = (id: string) => "pair:" + id;
export class NostrTransport {
  private rooms = new Map<string, Inbox>();
  private timer?: ReturnType<typeof setInterval>;
  private stopped = false;
  private ready = false;
  private roomReady = false;
  constructor(
    private route: string,
    private rtcConfig: RTCConfiguration | undefined,
    private incoming: (raw: SignalConnection) => void,
    private changed: (ready: boolean) => void,
    private pairChanged: (id: string, available: boolean) => void,
  ) {
    const own = this.inbox(route, true);
    void own.room.ready.then(() => { this.roomReady = true; this.check(); }).catch(() => {});
    this.timer = setInterval(() => this.check(), 2000);
  }
  private check() {
    if (this.stopped) return;
    const ready = this.roomReady && Object.values(getRelaySockets()).some(s => s.readyState === WebSocket.OPEN);
    if (ready !== this.ready) { this.ready = ready; this.changed(ready); }
    for (const entry of this.rooms.values()) if (entry.pair) this.updatePair(entry);
  }
  private updatePair(entry: Inbox) {
    if (!entry.pair) return;
    const peers = entry.room.getPeers();
    const available = entry.warm && [...entry.candidates].some(id => !!peers[id]?.direct && !!peers[id]?.connection);
    if (available === entry.available) return;
    entry.available = available;
    if (import.meta.env.MODE === "nostr-integration" || import.meta.env.MODE === "hybrid-integration" || import.meta.env.MODE === "hybrid-simulation")
      console.debug("Test pair available", available);
    const id = entry.pair.id;
    queueMicrotask(() => {
      if (this.stopped || entry.available !== available) return;
      const current = this.rooms.get(pairKey(id));
      if (current === entry || (!available && !current?.available)) this.pairChanged(id, available);
    });
  }
  pairManaged(id: string) { return !!this.rooms.get(pairKey(id))?.warm; }
  pairAvailable(id: string) {
    const entry = this.rooms.get(pairKey(id));
    return !!entry?.warm && entry.available && [...entry.candidates].some(peer => !!entry.room.getPeers()[peer]?.direct);
  }
  setPairs(pairs: PairCredential[]) {
    const selected = new Map(pairs.slice(0, MAX_WARM_PAIRS).map(p => [p.id, p]));
    for (const [key, entry] of this.rooms) {
      if (!entry.pair) continue;
      const wanted = selected.get(entry.pair.id);
      entry.warm = wanted?.secret === entry.pair.secret;
      this.updatePair(entry);
      if (!entry.warm && !entry.links.size) this.leave(key, entry);
    }
    for (const pair of selected.values()) {
      if (this.rooms.has(pairKey(pair.id))) continue;
      try { this.inbox(pair.id, false, pair); } catch { /* ordinary inbox remains available */ }
    }
  }
  private inbox(route: string, listener = false, pair?: PairCredential): Inbox {
    const key = pair ? pairKey(route) : route;
    const existing = this.rooms.get(key);
    if (existing) { clearTimeout(existing.idle); existing.idle = undefined; return existing; }
    if (this.rooms.size >= MAX_ROOMS) {
      const idle = [...this.rooms.entries()].find(([, entry]) => !entry.listener && !entry.warm && !entry.links.size);
      if (idle) this.leave(idle[0], idle[1]);
    }
    if (this.stopped || this.rooms.size >= MAX_ROOMS) throw Error("Too many discovery channels");
    const local = import.meta.env.MODE === "nostr-integration" || import.meta.env.MODE === "hybrid-integration" || import.meta.env.MODE === "hybrid-simulation";
    const room = joinRoom({
      appId: LAN_MODE ? "daak-ghostlink-lan-v1" : "daak-ghostlink-nostr-v1",
      // No separate persistent Trystero identity; GHOSTLINK authenticates its
      // own permanent key on the actual DTLS connection.
      identity: "none",
      maxUsers: pair ? 2 : 16,
      ...(pair ? { password: "daak-pair-password-v1:" + pair.secret } : {}),
      maxReceiveBytes: MAX_PACKET,
      relayConfig: LAN_RELAY ? {urls:[LAN_RELAY],redundancy:1} : local ? { urls: ["ws://127.0.0.1:9001"], redundancy: 1 } : { redundancy: 3 },
      rtcConfig: LAN_MODE || local ? { iceServers: [] } : this.rtcConfig,
      ...(local ? { rtcPolyfill: (window as Window & { __testRtcPolyfill?: typeof RTCPeerConnection }).__testRtcPolyfill } : {}),
    }, pair ? "daak-private-pair-v1:" + pair.secret : "inbox:" + route);
    if (local) room.onError(e => console.warn("Nostr room error:", e.code, e.message));
    const links = new Map<string, NostrConnection>();
    const action = room.makeAction<DataPayload>("gl-wire-v1");
    const tx = (data: DataPayload, metadata: Frame, target: string) =>
      action.send(data, { target, metadata: metadata as JsonValue });
    const entry: Inbox = { room, links, listener, pair, warm: !!pair, candidates: new Set(), available: false };
    this.rooms.set(key, entry);
    const direct = (id: string) => {
      const info = room.getPeers()[id];
      return info?.direct && info.connection ? info.connection : undefined;
    };
    const release = (sid: string) => {
      links.delete(sid);
      if (!listener && !entry.warm && !links.size && this.rooms.get(key) === entry) {
        // Reuse the physical connection for a chat immediately after a
        // successful presence probe. Idle rooms are short-lived and bounded.
        clearTimeout(entry.idle);
        entry.idle = setTimeout(() => { if (!links.size && !entry.warm) this.leave(key, entry); }, 5000);
      }
    };
    const tell = (id: string, metadata: Frame) => { void tx(null, metadata, id).catch(() => {}); };
    // Never deliver payloads through relayed/multi-hop Trystero peers.
    action.onReceive(ctx => {
      const m = frame(ctx.metadata);
      if (!m || !direct(ctx.peerId) || ctx.byteLength > MAX_PACKET) return false;
      if (m.kind === "wire") return sidValid(m.sid) && links.get(m.sid)?.peerId === ctx.peerId && !!links.get(m.sid)?.open;
      return ctx.byteLength <= 1024;
    });
    action.onMessage((data, ctx) => {
      const m = frame(ctx.metadata), pc = direct(ctx.peerId);
      if (local) console.debug("Nostr frame", m?.kind, !!pc);
      if (!m || !pc || this.stopped) return;
      if (m.kind === "probe" && (listener || pair)) {
        tell(ctx.peerId, { kind: "listener", route: this.route }); return;
      }
      if (m.kind === "listener" && !listener && m.route === route) {
        if (pair) { entry.candidates.add(ctx.peerId); this.updatePair(entry); }
        for (const link of links.values()) {
          if (link.outgoing && link.bind(ctx.peerId, pc)) link.control("dial", { route: this.route, label: link.label });
        }
        return;
      }
      if (!sidValid(m.sid)) return;
      let link = links.get(m.sid);
      if (m.kind === "dial" && (listener || (pair && entry.warm && m.route === pair.id)) && !link && validRoute(m.route) &&
          m.route !== this.route && typeof m.label === "string" && LABELS.has(m.label) && links.size < MAX_LINKS) {
        const sid = m.sid;
        link = new NostrConnection(presenceRoute(m.route, m.label), m.label, sid, false, tx, () => release(sid));
        link.bind(ctx.peerId, pc);
        links.set(sid, link);
        this.incoming(link);
        if (!link.closed) link.control("ack");
        return;
      }
      if (!link || link.peerId !== ctx.peerId || link.closed) return;
      switch (m.kind) {
        case "ack": if (link.outgoing && !link.open) { link.control("ready"); link.markOpen(); } break;
        case "ready": if (!link.outgoing) link.markOpen(); break;
        case "wire": link.receive(data); break;
        case "close": link.remoteClose(); break;
      }
    });
    room.onPeerJoin(({peerId}) => {
      if (local) console.debug("Nostr peer join", !!direct(peerId));
      if (direct(peerId)) {
        if (listener || pair) tell(peerId, { kind: "listener", route: this.route });
        if (!listener) tell(peerId, { kind: "probe" });
      }
    }, { replay: true });
    room.onPeerLeave(({peerId}) => {
      entry.candidates.delete(peerId); this.updatePair(entry);
      for (const link of links.values()) if (link.peerId === peerId) link.remoteClose();
    });
    // Store a targeted discovery function for links added to an existing room.
    this.probes.set(entry, () => {
      for (const id of Object.keys(room.getPeers())) if (direct(id)) tell(id, { kind: "probe" });
    });
    // Outgoing factory uses exactly the same packet and release path.
    this.factories.set(entry, (target, label) => {
      if (links.size >= MAX_LINKS) throw Error("Too many peer channels");
      const sid = newSid();
      const link = new NostrConnection(presenceRoute(target, label), label, sid, true, tx, () => release(sid));
      links.set(sid, link);
      return link;
    });
    return entry;
  }
  private probes = new WeakMap<Inbox, () => void>();
  private factories = new WeakMap<Inbox, (target: string, label: string) => NostrConnection>();
  dial(target: string, label: string): SignalConnection {
    if (import.meta.env.MODE === "nostr-integration" || import.meta.env.MODE === "hybrid-integration" || import.meta.env.MODE === "hybrid-simulation")
      console.debug("Test logical dial", label);
    const route = inboxRoute(target);
    if (!validRoute(route) || route === this.route || !LABELS.has(label)) throw Error("Invalid rendezvous target");
    const warm = this.pairAvailable(route);
    const entry = warm ? this.rooms.get(pairKey(route))! : this.inbox(route);
    if (import.meta.env.MODE === "nostr-integration" || import.meta.env.MODE === "hybrid-integration" || import.meta.env.MODE === "hybrid-simulation")
      console.debug(warm ? "Test pair dial" : "Test inbox dial", label);
    const link = this.factories.get(entry)!(route, label);
    // Allow the engine to register handlers before discovery can complete.
    queueMicrotask(() => {
      // A known direct pair has already exchanged its listener advertisement.
      // Bind immediately instead of performing another discovery round trip.
      if (warm && entry.warm && !link.closed) {
        for (const id of entry.candidates) {
          const peer = entry.room.getPeers()[id];
          if (peer?.direct && peer.connection && link.bind(id,peer.connection)) {
            link.control("dial",{route:this.route,label});
            return;
          }
        }
      }
      if (!link.closed) this.probes.get(entry)?.();
    });
    return link;
  }
  private leave(route: string, entry: Inbox) {
    if (this.rooms.get(route) !== entry) return;
    clearTimeout(entry.idle);
    if (entry.pair && entry.available && !this.stopped) this.pairChanged(entry.pair.id, false);
    this.rooms.delete(route);
    void entry.room.leave().catch(() => {});
  }
  dispose() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    for (const [route, entry] of this.rooms) {
      for (const link of entry.links.values()) link.remoteClose();
      this.leave(route, entry);
    }
    this.rooms.clear();
  }
}
