import Peer, { util, type DataConnection, type PeerJSOption } from "peerjs";
import {
  identityProtocol,
  relayProtocol,
  filesProtocol,
  newCode,
  validCode,
  isPermanent,
  randomHex,
  packet,
  type Identity,
  type Hello,
  type FileController,
  type FileOwner,
} from "./protocol";
import {
  RESUME_LABEL,
  RESUME_MS,
  isSecret,
  equalProof,
  resumeContext,
  resumeProof,
} from "./recovery";
import type {
  Contact,
  EngineSnapshot,
  IdentityView,
  SessionView,
  Mode,
  Presence,
  Route,
} from "./types";

type Link = {
  owner: FileOwner;
  close: () => void;
  open: boolean;
  generation: number;
  hello?: Hello;
  remoteHello?: Hello;
  verified: boolean;
  chain: Promise<void>;
  challenge?: string;
  resuming: boolean;
};
type Session = {
  view: SessionView;
  link?: Link;
  generation: number;
  files: FileController;
  timer?: ReturnType<typeof setTimeout>;
  retry?: ReturnType<typeof setTimeout>;
  expectedPub?: string;
  recovery?: { secret: string; until: number; attempt: number; local: boolean };
  resumeOffer?: string;
  resumeKey?: string;
  budget?: unknown;
  pings: Map<number, number>;
  lastPong: number;
  pingId: number;
  localSeek?: string;
};
const CONTACTS = "daak.contacts.v1";
const codeRoute = (code: string) => "vchat-" + code;
const routeName = (route: string) =>
  route.startsWith("vchat-") ? route.slice(6) : route.slice(4, 16);
const LIVE = new Set([
  "connecting",
  "verifying",
  "pending",
  "incoming",
  "connected",
  "reconnecting",
]);
const MAX_SESSIONS = 12;
const safeClose = (fn: () => void) => {
  try {
    fn();
  } catch {
    /* already closed */
  }
};

export class DaakEngine {
  private identity: IdentityView = {
    mode: "temporary",
    code: newCode(),
    status: "starting",
  };
  private privateIdentity?: Identity;
  private peer?: Peer;
  private bus?: BroadcastChannel;
  private sessions = new Map<string, Session>();
  private contacts: Contact[] = [];
  private presence: Record<string, Presence> = {};
  private listeners = new Set<(state: EngineSnapshot) => void>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private signalTimer?: ReturnType<typeof setTimeout>;
  private signalAttempts = 0;
  private disposed = false;
  private started = false;
  private turn?: RTCIceServer[];
  private presencePeer?: Peer;
  private presenceTimer?: ReturnType<typeof setInterval>;
  private probes = new Map<string, () => void>();
  private responders = new Set<() => void>();
  private presenceGeneration = 0;
  private presenceChecking = false;
  private notificationEnabled = false;
  private lastNotification = 0;
  constructor() {
    try {
      this.notificationEnabled =
        localStorage.getItem("daak.notifications") === "1";
    } catch {
      /* unavailable */
    }
  }
  subscribe(fn: (state: EngineSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }
  snapshot(): EngineSnapshot {
    return {
      identity: { ...this.identity },
      sessions: [...this.sessions.values()].map((s) => ({
        ...s.view,
        messages: [...s.view.messages],
      })),
      contacts: [...this.contacts],
      presence: { ...this.presence },
    };
  }
  private emit() {
    if (!this.disposed) {
      const snap = this.snapshot();
      for (const f of this.listeners) f(snap);
    }
  }
  private routeId() {
    return this.identity.mode === "permanent"
      ? this.privateIdentity?.id
      : codeRoute(this.identity.code);
  }
  private live() {
    return [...this.sessions.values()].filter((s) => LIVE.has(s.view.state));
  }
  private options(): PeerJSOption {
    const base = util.defaultConfig;
    const iceServers =
      this.turn ??
      base?.iceServers?.map((server) => {
        const urls =
          typeof server.urls === "string" ? [server.urls] : server.urls;
        return {
          ...server,
          urls: [
            ...new Set([
              ...urls,
              ...urls
                .filter((u) => /^turn:[^?]+$/i.test(u))
                .map((u) => u + "?transport=tcp"),
            ]),
          ],
        };
      });
    return {
      secure: true,
      config: {
        ...base,
        ...(iceServers ? { iceServers } : {}),
        iceTransportPolicy: "all",
      },
    };
  }
  async start() {
    if (this.started || this.disposed) return;
    this.started = true;
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(CONTACTS) || "[]");
      if (Array.isArray(raw)) {
        for (const c of raw.slice(0, 200)) {
          if (typeof c?.name !== "string" || typeof c?.pub !== "string")
            continue;
          try {
            const id = await identityProtocol.idFor(c.pub);
            if (!this.contacts.some((x) => x.id === id))
              this.contacts.push({ id, pub: c.pub, name: c.name.slice(0, 48) });
          } catch {
            /* invalid contact */
          }
        }
      }
    } catch {
      /* unavailable */
    }
    try {
      if (localStorage.getItem("daak.mode") === "permanent") {
        this.privateIdentity = await identityProtocol.identity();
        this.identity = {
          ...this.identity,
          mode: "permanent",
          pub: this.privateIdentity.pub,
          id: this.privateIdentity.id,
        };
      }
    } catch {
      /* temporary mode remains available */
    }
    if (this.disposed) return;
    try {
      this.bus = new BroadcastChannel("ghostlink-signaling-v1");
      this.bus.onmessage = (e) => this.receiveLocal(e.data);
    } catch {
      /* network only */
    }
    this.heartbeat = setInterval(() => this.tick(), 1000);
    document.addEventListener("visibilitychange", this.foreground);
    window.addEventListener("online", this.online);
    this.boot();
  }
  private foreground = () => {
    if (!document.hidden)
      for (const s of this.live()) s.lastPong = performance.now();
  };
  private online = () => {
    if (!this.peer?.open || this.peer.disconnected) this.scheduleSignal(true);
  };
  async setMode(mode: Mode) {
    if (mode === this.identity.mode) return;
    if (this.live().length)
      throw Error("End active sessions before changing your identity mode.");
    if (mode === "permanent") {
      this.privateIdentity = await identityProtocol.identity();
      if (this.disposed) return;
      if (this.live().length)
        throw Error("End active sessions before changing your identity mode.");
    } else this.identity.code = newCode();
    this.identity = {
      ...this.identity,
      mode,
      pub: mode === "permanent" ? this.privateIdentity?.pub : undefined,
      id: mode === "permanent" ? this.privateIdentity?.id : undefined,
      status: "starting",
      error: undefined,
    };
    try {
      localStorage.setItem("daak.mode", mode);
    } catch {
      /* unavailable */
    }
    this.boot();
  }
  setTurn(username: string, credential: string, region = "global") {
    if (this.live().length)
      throw Error("End active sessions before changing network settings.");
    this.turn = relayProtocol.meteredServers(username, credential, region);
    this.boot();
  }
  clearTurn() {
    if (this.live().length)
      throw Error("End active sessions before changing network settings.");
    this.turn = undefined;
    this.boot();
  }
  retrySignaling() {
    if (this.peer?.open && !this.peer.disconnected) return;
    this.scheduleSignal(true);
  }
  private boot() {
    if (this.disposed) return;
    clearTimeout(this.signalTimer);
    this.signalTimer = undefined;
    const old = this.peer;
    this.peer = undefined;
    safeClose(() => old?.destroy());
    this.closePresence();
    this.identity.status = "starting";
    this.identity.error = undefined;
    this.emit();
    const route = this.routeId();
    if (!route) return;
    try {
      const p = new Peer(route, this.options());
      this.peer = p;
      this.signalTimer = setTimeout(() => {
        if (this.peer === p && !p.open) {
          this.identity.status = "offline";
          this.identity.error =
            "Signaling unavailable. Same-browser temporary pairing may still work.";
          this.emit();
          this.scheduleSignal();
        }
      }, 8500);
      p.on("open", () => {
        if (this.peer !== p) return;
        clearTimeout(this.signalTimer);
        this.signalTimer = undefined;
        this.signalAttempts = 0;
        this.identity.status = "online";
        this.identity.error = undefined;
        this.emit();
        this.startPresence();
      });
      p.on("connection", (raw) => {
        if (this.peer !== p) {
          raw.close();
          return;
        }
        this.incoming(raw);
      });
      p.on("disconnected", () => {
        if (this.peer === p) {
          this.identity.status = "offline";
          this.emit();
          this.closePresence();
          this.scheduleSignal();
        }
      });
      p.on("close", () => {
        if (this.peer === p) {
          this.identity.status = "offline";
          this.emit();
          this.scheduleSignal();
        }
      });
      p.on("error", (e) => {
        if (this.peer !== p) return;
        const error = e as { type?: string; message: string; peer?: string };
        if (error.type === "unavailable-id") {
          if (this.identity.mode === "temporary" && !this.live().length) {
            this.identity.code = newCode();
            this.boot();
          } else {
            clearTimeout(this.signalTimer);
            this.signalTimer = undefined;
            this.identity.status = "offline";
            this.identity.error =
              "Identity already online or unavailable. Close the other tab, then retry.";
            this.emit();
          }
          return;
        }
        if (error.type === "peer-unavailable") {
          const target =
            error.peer ||
            error.message.match(/(?:gl2-[a-f0-9]{64}|vchat-[a-z]+\d{4})/)?.[0];
          for (const s of this.live())
            if (s.view.remoteId === target && !s.link?.open)
              this.lost(s, "Contact unavailable. Try again.");
          return;
        }
        if (!p.open) {
          this.identity.status = "offline";
          this.identity.error = "Network signaling unavailable.";
          this.emit();
          this.scheduleSignal();
        }
      });
    } catch {
      this.identity.status = "offline";
      this.identity.error = "Unable to start signaling.";
      this.emit();
      this.scheduleSignal();
    }
  }
  private scheduleSignal(immediate = false) {
    if (this.disposed) return;
    if (this.signalTimer && !immediate) {
      clearTimeout(this.signalTimer);
    }
    clearTimeout(this.signalTimer);
    this.signalTimer = setTimeout(
      () => {
        this.signalTimer = undefined;
        if (this.disposed || (this.peer?.open && !this.peer.disconnected))
          return;
        try {
          if (this.peer?.disconnected && !this.peer.destroyed) {
            this.peer.reconnect();
            this.scheduleSignal();
            return;
          }
        } catch {
          /* retry */
        }
        if (
          this.live().some(
            (s) =>
              s.link && !s.link.owner.local && s.view.state === "connected",
          )
        ) {
          this.scheduleSignal();
          return;
        }
        this.boot();
      },
      immediate
        ? 0
        : Math.min(1500 * 2 ** Math.min(this.signalAttempts++, 5), 30000),
    );
  }
  private persistContacts(next: Contact[]) {
    localStorage.setItem(CONTACTS, JSON.stringify(next));
    this.contacts = next;
    this.emit();
    this.refreshPresence();
  }
  async addContact(value: string, name: string) {
    const pub = identityProtocol.parse(value);
    const id = await identityProtocol.idFor(pub);
    let ownPub = this.privateIdentity?.pub;
    try {
      ownPub =
        ownPub ?? (await identityProtocol.storedPublicKey()) ?? undefined;
    } catch {
      /* storage unavailable */
    }
    if (id === this.privateIdentity?.id || pub === ownPub)
      throw Error("That is your own identity.");
    const n = name.trim().slice(0, 48);
    if (!n) throw Error("Enter a contact name.");
    if (this.contacts.length >= 200 && !this.contacts.some((c) => c.id === id))
      throw Error("Contact limit reached.");
    const item = { id, pub, name: n };
    this.persistContacts([...this.contacts.filter((c) => c.id !== id), item]);
    for (const s of this.sessions.values())
      if (s.view.remoteId === id) s.view.name = n;
    this.emit();
    return item;
  }
  removeContact(id: string) {
    this.persistContacts(this.contacts.filter((c) => c.id !== id));
    delete this.presence[id];
    this.emit();
  }
  private find(route: string) {
    return this.live().find((s) => s.view.remoteId === route);
  }
  private make(route: string, incoming: boolean, expectedPub?: string) {
    if (this.live().length >= MAX_SESSIONS)
      throw Error("Too many active chats. End a session first.");
    const id = randomHex();
    const s: Session = {
      view: {
        id,
        remoteId: route,
        name:
          this.contacts.find((c) => c.id === route)?.name || routeName(route),
        state: "connecting",
        verified: false,
        incoming,
        messages: [],
        route: "unknown",
      },
      generation: 0,
      expectedPub,
      pings: new Map(),
      lastPong: performance.now(),
      pingId: 0,
      files: undefined as unknown as FileController,
    };
    s.files = filesProtocol.create({
      send: (owner, data) => owner.send(data),
      change: (v) => {
        if (!this.sessions.has(id)) return;
        s.view.files = v;
        this.emit();
        if (v.state?.phase === "incoming") this.notify("Incoming file offer.");
      },
      notify: (message) => {
        if (!this.sessions.has(id)) return;
        s.view.error = message;
        this.emit();
      },
    });
    this.sessions.set(id, s);
    this.emit();
    return s;
  }
  async connect(target: string | Contact) {
    const route =
      typeof target === "string"
        ? codeRoute(target.trim().toLowerCase())
        : target.id;
    if (typeof target === "string") {
      if (this.identity.mode !== "temporary")
        throw Error("Switch to temporary mode first.");
      if (!validCode(target.trim().toLowerCase()))
        throw Error("Enter a modern code: a word and four digits.");
    } else {
      if (this.identity.mode !== "permanent") await this.setMode("permanent");
      if ((await identityProtocol.idFor(target.pub)) !== route)
        throw Error("Invalid contact.");
    }
    if (route === this.routeId())
      throw Error("You cannot connect to yourself.");
    const existing = this.find(route);
    if (existing) return existing.view.id;
    const s = this.make(
      route,
      false,
      typeof target === "string" ? undefined : target.pub,
    );
    this.dial(s, false);
    return s.view.id;
  }
  private dial(s: Session, resuming: boolean) {
    if (!this.sessions.has(s.view.id)) return;
    const local = resuming
      ? s.recovery?.local
      : this.identity.mode === "temporary";
    if (local && this.bus) {
      const seek = randomHex();
      s.localSeek = seek;
      this.bus.postMessage({
        to: routeName(s.view.remoteId),
        from: this.identity.code,
        id: seek,
        kind: resuming ? "resume-find" : "find",
      });
      clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        if (s.localSeek !== seek) return;
        s.localSeek = undefined;
        if (resuming && s.recovery?.local) {
          this.lost(s, "Local peer unavailable.");
          return;
        }
        this.dialNetwork(s, resuming);
      }, 400);
      return;
    }
    this.dialNetwork(s, resuming);
  }
  private dialNetwork(s: Session, resuming: boolean) {
    if (!this.peer?.open || this.peer.disconnected) {
      this.lost(s, "Signaling unavailable. Try again or use another network.");
      return;
    }
    try {
      this.attachRemote(
        s,
        this.peer.connect(s.view.remoteId, {
          reliable: true,
          ...(resuming ? { label: RESUME_LABEL } : {}),
        }),
        resuming,
      );
    } catch {
      this.lost(s, "Unable to connect.");
    }
  }
  private incoming(raw: DataConnection) {
    const route = raw.peer;
    const valid =
      this.identity.mode === "permanent"
        ? isPermanent(route)
        : route.startsWith("vchat-") && validCode(routeName(route));
    const retry = raw.label === RESUME_LABEL;
    const existing = this.find(route);
    if (
      !valid ||
      route === this.routeId() ||
      (retry && (!existing || !this.canResume(existing, false))) ||
      (!retry && existing) ||
      (!retry && this.live().length >= MAX_SESSIONS)
    ) {
      raw.on("open", () => {
        try {
          raw.send({ gl: "decline" });
        } finally {
          raw.close();
        }
      });
      return;
    }
    const s = retry ? existing! : this.make(route, true);
    this.attachRemote(s, raw, retry);
  }
  private canResume(s: Session, local: boolean) {
    return (
      s.view.incoming &&
      s.view.state === "reconnecting" &&
      !!s.recovery &&
      s.recovery.local === local &&
      Date.now() < s.recovery.until &&
      !s.link
    );
  }
  private receiveLocal(data: unknown) {
    if (this.identity.mode !== "temporary" || !data || typeof data !== "object")
      return;
    const m = data as {
      to?: string;
      from?: string;
      id?: string;
      kind?: string;
    };
    if (
      m.to !== this.identity.code ||
      !m.from ||
      !validCode(m.from) ||
      m.from === this.identity.code ||
      typeof m.id !== "string" ||
      m.id.length > 128 ||
      !/^[-a-f0-9]+$/i.test(m.id)
    )
      return;
    const route = codeRoute(m.from);
    const existing = this.find(route);
    if (m.kind === "find" || m.kind === "resume-find") {
      const retry = m.kind === "resume-find";
      if (
        (retry && (!existing || !this.canResume(existing, true))) ||
        (!retry && (existing || this.live().length >= MAX_SESSIONS))
      ) {
        this.bus?.postMessage({
          to: m.from,
          from: this.identity.code,
          id: m.id,
          kind: "busy",
        });
        return;
      }
      const s = retry ? existing! : this.make(route, true);
      this.attachLocal(s, m.id, retry);
      this.bus?.postMessage({
        to: m.from,
        from: this.identity.code,
        id: m.id,
        kind: "found",
      });
      return;
    }
    if (!existing || existing.localSeek !== m.id) return;
    if (m.kind === "found") {
      existing.localSeek = undefined;
      this.attachLocal(existing, m.id, !!existing.recovery);
    } else if (m.kind === "busy") {
      existing.localSeek = undefined;
      this.lost(existing, "Contact is busy.");
    }
  }
  private createLink(
    s: Session,
    owner: FileOwner,
    close: () => void,
    resuming: boolean,
  ) {
    clearTimeout(s.timer);
    clearTimeout(s.retry);
    const link: Link = {
      owner,
      close,
      open: false,
      generation: ++s.generation,
      verified: false,
      chain: Promise.resolve(),
      resuming,
    };
    s.link = link;
    s.view.verified = false;
    s.view.state = resuming ? "reconnecting" : "connecting";
    s.view.error = undefined;
    owner.fileBudget = s.budget;
    s.timer = setTimeout(
      () => {
        if (s.link === link)
          this.lost(s, "Connection timed out. Check both devices and retry.");
      },
      resuming ? 12000 : 30000,
    );
    this.emit();
    return link;
  }
  private attachRemote(s: Session, raw: DataConnection, resuming: boolean) {
    const owner: FileOwner = {
      id: raw.connectionId,
      local: false,
      pc: raw.peerConnection,
      send: (d) => raw.send(d),
    };
    const link = this.createLink(
      s,
      owner,
      () => {
        raw.close();
        raw.peerConnection?.close();
      },
      resuming,
    );
    raw.on("open", () => {
      owner.pc = raw.peerConnection;
      this.opened(s, link);
    });
    raw.on("data", (d) => this.queue(s, link, d));
    raw.on("close", () => {
      if (s.link === link) this.lost(s, "Connection closed.");
    });
    raw.on("error", () => {
      if (s.link === link) this.lost(s, "Network connection failed.");
    });
    if (raw.open) this.opened(s, link);
  }
  private attachLocal(s: Session, id: string, resuming: boolean) {
    const channel = new BroadcastChannel("ghostlink-pair-" + id);
    const owner: FileOwner = {
      id,
      local: true,
      send: (d) => channel.postMessage(d),
    };
    const link = this.createLink(
      s,
      owner,
      () => {
        channel.postMessage({ gl: "close" });
        channel.close();
      },
      resuming,
    );
    channel.onmessage = (e) => this.queue(s, link, e.data);
    this.opened(s, link);
  }
  private opened(s: Session, l: Link) {
    if (s.link !== l || l.open) return;
    l.open = true;
    clearTimeout(s.timer);
    s.timer = setTimeout(
      () => {
        if (s.link === l) this.lost(s, "Connection request expired.");
      },
      l.resuming ? 10000 : 45000,
    );
    if (isPermanent(s.view.remoteId)) {
      if (!this.privateIdentity || !l.owner.pc) {
        this.finish(s, "Identity unavailable.");
        return;
      }
      s.view.state = l.resuming ? "reconnecting" : "verifying";
      l.hello = identityProtocol.hello(this.privateIdentity);
      try {
        l.owner.send(l.hello);
      } catch {
        this.lost(s, "Identity handshake failed.");
      }
      this.emit();
      return;
    }
    this.afterAuth(s, l);
  }
  private afterAuth(s: Session, l: Link) {
    if (l.resuming) {
      if (!s.view.incoming) l.owner.send({ gl: "resume-start" });
      return;
    }
    s.view.state = s.view.incoming ? "incoming" : "pending";
    if (s.view.incoming) this.notify("Incoming connection request.");
    this.emit();
  }
  private queue(s: Session, l: Link, d: unknown) {
    l.chain = l.chain
      .then(() => this.handle(s, l, d))
      .catch(() => {
        if (s.link === l)
          this.finish(
            s,
            "Identity or session verification failed. No messages accepted.",
          );
      });
  }
  private async handle(s: Session, l: Link, d: unknown) {
    if (s.link !== l) return;
    if (
      packet(d) &&
      (d.gl === "bye" || d.gl === "decline" || d.gl === "close")
    ) {
      if (d.gl === "close") this.lost(s, "Connection interrupted.");
      else if (l.resuming && d.gl === "decline")
        this.lost(s, "Peer not ready for recovery.");
      else
        this.finish(
          s,
          d.gl === "decline" ? "Connection declined." : "Peer disconnected.",
          "closed",
        );
      return;
    }
    if (isPermanent(s.view.remoteId) && !l.verified) {
      if (!packet(d) || !l.hello || !l.owner.pc || !this.privateIdentity)
        throw Error("Unauthenticated packet");
      if (d.gl === "id-hello") {
        if (
          l.remoteHello ||
          typeof d.pub !== "string" ||
          typeof d.nonce !== "string" ||
          !identityProtocol.validPresenceNonce(d.nonce) ||
          (await identityProtocol.idFor(d.pub)) !== s.view.remoteId ||
          (s.expectedPub && s.expectedPub !== d.pub)
        )
          throw Error("Invalid hello");
        l.remoteHello = { gl: "id-hello", pub: d.pub, nonce: d.nonce };
        const proof = await identityProtocol.proof(
          this.privateIdentity,
          l.hello,
          l.remoteHello,
          l.owner.pc,
        );
        if (s.link === l) l.owner.send(proof);
        return;
      }
      if (
        d.gl === "id-proof" &&
        l.remoteHello &&
        (await identityProtocol.verify(
          l.hello,
          l.remoteHello,
          l.owner.pc,
          d.sig,
        ))
      ) {
        if (s.link !== l) return;
        l.verified = true;
        s.view.verified = true;
        s.view.pub = l.remoteHello.pub;
        s.expectedPub = l.remoteHello.pub;
        this.afterAuth(s, l);
        return;
      }
      throw Error("Unverified peer");
    }
    if (packet(d) && d.gl.startsWith("resume-")) {
      await this.handleResume(s, l, d);
      return;
    }
    if (
      packet(d) &&
      d.gl === "accept" &&
      !s.view.incoming &&
      !l.resuming &&
      s.view.state === "pending"
    ) {
      this.ready(s, l);
      return;
    }
    if (s.view.state !== "connected") return;
    if (s.files.message(l.owner, d)) return;
    if (packet(d) && d.gl === "ping" && Number.isSafeInteger(d.id)) {
      l.owner.send({ gl: "pong", id: d.id });
      return;
    }
    if (packet(d) && d.gl === "pong" && typeof d.id === "number") {
      const start = s.pings.get(d.id);
      s.pings.delete(d.id);
      if (start !== undefined && performance.now() - start <= 5000) {
        s.lastPong = performance.now();
        s.view.rtt = Math.round(s.lastPong - start);
        this.emit();
      }
      return;
    }
    if (typeof d === "string") {
      s.view.messages = [
        ...s.view.messages,
        {
          id: randomHex(),
          direction: "in" as const,
          at: Date.now(),
          text: d.slice(0, 2000),
        },
      ].slice(-400);
      this.notify("New message.");
      this.emit();
    }
  }
  accept(id: string) {
    const s = this.sessions.get(id),
      l = s?.link;
    if (
      !s ||
      !l ||
      s.view.state !== "incoming" ||
      (isPermanent(s.view.remoteId) && !l.verified)
    )
      return;
    try {
      l.owner.send({ gl: "accept" });
      this.ready(s, l);
    } catch {
      this.lost(s, "Unable to accept.");
    }
  }
  decline(id: string) {
    const s = this.sessions.get(id);
    if (!s) return;
    try {
      s.link?.owner.send({ gl: "decline" });
    } catch {
      /* closed */
    }
    this.finish(s, "Request declined.", "closed", 200);
  }
  private ready(s: Session, l: Link) {
    if (s.link !== l || (isPermanent(s.view.remoteId) && !l.verified)) return;
    clearTimeout(s.timer);
    clearTimeout(s.retry);
    s.view.state = "connected";
    s.view.verified = l.verified;
    s.view.error = undefined;
    s.view.route = l.owner.local ? "local" : "unknown";
    s.lastPong = performance.now();
    s.pings.clear();
    s.recovery = undefined;
    s.files.connect(l.owner);
    s.budget = l.owner.fileBudget;
    if (!l.resuming && !s.view.incoming) {
      s.resumeOffer = randomHex(32);
      try {
        l.owner.send({ gl: "resume-key", key: s.resumeOffer });
      } catch {
        /* recovery unavailable */
      }
    }
    this.refreshRoute(s, l);
    this.emit();
  }
  private async handleResume(
    s: Session,
    l: Link,
    d: { gl: string; [key: string]: unknown },
  ) {
    if (s.link !== l) return;
    if (
      d.gl === "resume-key" &&
      s.view.state === "connected" &&
      s.view.incoming &&
      !s.resumeKey &&
      isSecret(d.key)
    ) {
      s.resumeKey = d.key;
      l.owner.send({ gl: "resume-key-ok", key: d.key });
      return;
    }
    if (
      d.gl === "resume-key-ok" &&
      s.view.state === "connected" &&
      !s.view.incoming &&
      s.resumeOffer &&
      equalProof(s.resumeOffer, d.key)
    ) {
      s.resumeKey = s.resumeOffer;
      s.resumeOffer = undefined;
      return;
    }
    if (!l.resuming || !s.recovery || s.view.state === "connected") return;
    const secret = s.recovery.secret,
      context = () =>
        resumeContext(l.owner.local ? l.owner.id : undefined, l.owner.pc);
    if (d.gl === "resume-start" && s.view.incoming && !l.challenge) {
      l.challenge = randomHex(32);
      l.owner.send({ gl: "resume-challenge", nonce: l.challenge });
      return;
    }
    if (
      d.gl === "resume-challenge" &&
      !s.view.incoming &&
      !l.challenge &&
      isSecret(d.nonce)
    ) {
      l.challenge = d.nonce;
      const proof = await resumeProof(
        secret,
        "initiator",
        l.challenge,
        context(),
      );
      if (s.link === l) l.owner.send({ gl: "resume-proof", proof });
      return;
    }
    if (d.gl === "resume-proof" && s.view.incoming && l.challenge) {
      if (
        !equalProof(
          d.proof,
          await resumeProof(secret, "initiator", l.challenge, context()),
        )
      )
        throw Error("Invalid recovery proof");
      const proof = await resumeProof(
        secret,
        "receiver",
        l.challenge,
        context(),
      );
      if (s.link === l) {
        l.owner.send({ gl: "resume-ok", proof });
        this.ready(s, l);
      }
      return;
    }
    if (d.gl === "resume-ok" && !s.view.incoming && l.challenge) {
      if (
        !equalProof(
          d.proof,
          await resumeProof(secret, "receiver", l.challenge, context()),
        )
      )
        throw Error("Invalid recovery proof");
      if (s.link === l) this.ready(s, l);
    }
  }
  private detach(s: Session, delay = 0) {
    clearTimeout(s.timer);
    clearTimeout(s.retry);
    s.localSeek = undefined;
    const l = s.link;
    s.link = undefined;
    s.files.disconnect();
    s.pings.clear();
    if (l) {
      if (delay) setTimeout(() => safeClose(l.close), delay);
      else safeClose(l.close);
    }
  }
  private lost(s: Session, why: string) {
    if (!this.sessions.has(s.view.id) || !LIVE.has(s.view.state)) return;
    const l = s.link;
    if (s.view.state === "connected" && s.resumeKey && !s.recovery && l)
      s.recovery = {
        secret: s.resumeKey,
        until: Date.now() + RESUME_MS,
        attempt: 0,
        local: l.owner.local,
      };
    if (!s.recovery) {
      this.finish(s, why);
      return;
    }
    this.detach(s);
    s.view.state = "reconnecting";
    s.view.error = "Connection interrupted. Reconnecting…";
    s.view.route = "unknown";
    this.emit();
    this.scheduleRecovery(s);
  }
  private scheduleRecovery(s: Session) {
    const r = s.recovery;
    if (!r) return;
    const left = r.until - Date.now();
    if (left <= 0) {
      this.finish(s, "Reconnection expired. Connect again.");
      return;
    }
    clearTimeout(s.retry);
    s.retry = setTimeout(
      () => {
        if (s.recovery !== r || s.link) return;
        if (s.view.incoming || Date.now() >= r.until) {
          this.finish(s, "Reconnection expired. Connect again.");
          return;
        }
        r.attempt++;
        this.dial(s, true);
      },
      s.view.incoming
        ? left
        : Math.min(left, 1000 * 2 ** Math.min(r.attempt, 4), 15000),
    );
  }
  private finish(
    s: Session,
    why: string,
    state: "failed" | "closed" = "failed",
    delay = 0,
  ) {
    this.detach(s, delay);
    s.recovery = undefined;
    s.resumeKey = undefined;
    s.resumeOffer = undefined;
    s.budget = undefined;
    s.view = {
      ...s.view,
      state,
      error: why,
      messages: [],
      files: undefined,
      route: "unknown",
      rtt: undefined,
    };
    this.emit();
  }
  disconnect(id: string) {
    const s = this.sessions.get(id);
    if (!s) return;
    try {
      if (s.link?.open) s.link.owner.send({ gl: "bye" });
    } catch {
      /* closed */
    }
    this.finish(s, "Session ended. Messages cleared.", "closed", 200);
  }
  dismiss(id: string) {
    const s = this.sessions.get(id);
    if (s && !LIVE.has(s.view.state)) {
      this.sessions.delete(id);
      this.emit();
    }
  }
  sendMessage(id: string, text: string) {
    const s = this.sessions.get(id);
    const value = text.trim();
    if (
      !s ||
      s.view.state !== "connected" ||
      !s.link ||
      !value ||
      value.length > 2000
    )
      return false;
    try {
      s.link.owner.send(value);
      s.view.messages = [
        ...s.view.messages,
        {
          id: randomHex(),
          direction: "out" as const,
          text: value,
          at: Date.now(),
        },
      ].slice(-400);
      this.emit();
      return true;
    } catch {
      this.lost(s, "Message not sent.");
      return false;
    }
  }
  private async refreshRoute(s: Session, l: Link) {
    let route: Route = l.owner.local ? "local" : "unknown";
    try {
      if (
        l.owner.pc &&
        ["connected", "completed"].includes(l.owner.pc.iceConnectionState)
      )
        route = relayProtocol.selectedRoute(await l.owner.pc.getStats());
    } catch {
      /* conservative */
    }
    if (s.link !== l || s.view.state !== "connected") return;
    if (
      l.owner.pc &&
      !["connected", "completed"].includes(l.owner.pc.iceConnectionState)
    )
      route = "unknown";
    if (s.view.route !== route || s.files.view().budget?.route !== route) {
      s.view.route = route;
      s.files.setRoute(l.owner, route);
      this.emit();
    }
  }
  async offerFile(id: string, file: File) {
    const s = this.sessions.get(id),
      l = s?.link;
    if (!s || !l || s.view.state !== "connected") return;
    await this.refreshRoute(s, l);
    if (s.link !== l) return;
    s.view.error = undefined;
    if (s.files.view().available) s.files.offer(file);
    else s.view.error = "File sharing is unavailable or busy.";
    this.emit();
  }
  async fileAction(
    id: string,
    action: "accept" | "decline" | "cancel" | "dismiss",
  ) {
    const s = this.sessions.get(id),
      l = s?.link;
    if (!s || !l) return;
    if (action === "accept") await this.refreshRoute(s, l);
    if (s.link === l) s.files[action]();
  }
  private tick() {
    const now = performance.now();
    for (const s of this.live()) {
      const l = s.link;
      if (!l || s.view.state !== "connected") continue;
      if (!document.hidden && now - s.lastPong > 30000) {
        this.lost(s, "Peer stopped responding.");
        continue;
      }
      for (const [id, t] of s.pings) if (now - t > 5000) s.pings.delete(id);
      s.pings.set(++s.pingId, now);
      try {
        l.owner.send({ gl: "ping", id: s.pingId });
      } catch {
        this.lost(s, "Connection lost.");
        continue;
      }
      void this.refreshRoute(s, l);
    }
  }
  async setNotifications(enabled: boolean) {
    if (enabled) {
      if (!("Notification" in window))
        throw Error("Notifications are not supported.");
      if ((await Notification.requestPermission()) !== "granted")
        throw Error("Notification permission was denied.");
    }
    this.notificationEnabled = enabled;
    try {
      localStorage.setItem("daak.notifications", enabled ? "1" : "0");
    } catch {
      /* unavailable */
    }
  }
  private notify(body: string) {
    if (
      !this.notificationEnabled ||
      !("Notification" in window) ||
      Notification.permission !== "granted" ||
      (!document.hidden && document.hasFocus()) ||
      Date.now() - this.lastNotification < 2000
    )
      return;
    this.lastNotification = Date.now();
    try {
      const n = new Notification("Daak", { body });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {
      /* unsupported mobile browser */
    }
  }
  private closePresence() {
    this.presenceGeneration++;
    clearInterval(this.presenceTimer);
    for (const close of this.probes.values()) close();
    this.probes.clear();
    for (const close of this.responders) close();
    this.responders.clear();
    const old = this.presencePeer;
    this.presencePeer = undefined;
    safeClose(() => old?.destroy());
    for (const c of this.contacts) this.presence[c.id] = "unknown";
    this.emit();
  }
  private startPresence() {
    if (this.presencePeer || !this.peer?.open || this.disposed) return;
    const own =
      this.identity.mode === "permanent" ? this.privateIdentity : undefined;
    const route = own ? "glp-" + own.id.slice(4) : "glp-check-" + randomHex();
    try {
      const p = new Peer(route, this.options());
      this.presencePeer = p;
      p.on("open", () => {
        if (this.presencePeer === p) this.refreshPresence();
      });
      p.on("connection", (raw) => {
        if (
          !own ||
          raw.label !== "ghostlink-presence-v1" ||
          this.responders.size >= 6
        ) {
          raw.close();
          return;
        }
        let done = false,
          answered = false;
        const timer = setTimeout(close, 8000);
        const self = this;
        function close() {
          if (done) return;
          done = true;
          clearTimeout(timer);
          self.responders.delete(close);
          safeClose(() => raw.close());
        }
        this.responders.add(close);
        raw.on("data", async (d) => {
          if (
            done ||
            answered ||
            !packet(d) ||
            d.gl !== "presence-challenge" ||
            !identityProtocol.validPresenceNonce(d.nonce)
          ) {
            close();
            return;
          }
          answered = true;
          try {
            const sig = await identityProtocol.presenceProof(
              own,
              d.nonce as string,
              raw.peerConnection,
            );
            if (!done) raw.send({ gl: "presence-proof", pub: own.pub, sig });
          } catch {
            close();
          }
        });
        raw.on("error", close);
        raw.on("close", close);
      });
      p.on("error", () => {
        /* failed probes expire as unknown */
      });
      this.presenceTimer = setInterval(() => this.refreshPresence(), 30000);
    } catch {
      /* unknown */
    }
  }
  setPresenceVisible(value: boolean) {
    this.presenceChecking = value;
    if (value) this.refreshPresence();
    else {
      this.presenceGeneration++;
      for (const close of this.probes.values()) close();
      this.probes.clear();
    }
  }
  refreshPresence() {
    const p = this.presencePeer;
    if (!p?.open || !this.presenceChecking || this.probes.size) return;
    const gen = ++this.presenceGeneration;
    const queue = this.contacts.slice();
    const pump = () => {
      if (
        gen !== this.presenceGeneration ||
        !this.presenceChecking ||
        this.presencePeer !== p
      )
        return;
      while (this.probes.size < 3 && queue.length) {
        const c = queue.shift()!;
        if (this.find(c.id)?.view.state === "connected") {
          this.presence[c.id] = "online";
          continue;
        }
        this.presence[c.id] = "checking";
        const nonce = identityProtocol.presenceNonce();
        let raw: DataConnection | undefined,
          done = false;
        const timer = setTimeout(() => finish("unknown"), 8500);
        const finish = (state: Presence) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          this.probes.delete(c.id);
          safeClose(() => raw?.close());
          if (gen === this.presenceGeneration) {
            this.presence[c.id] = state;
            this.emit();
            pump();
          }
        };
        this.probes.set(c.id, () => finish("unknown"));
        try {
          raw = p.connect("glp-" + c.id.slice(4), {
            label: "ghostlink-presence-v1",
            reliable: true,
          });
          raw.on("open", () => raw?.send({ gl: "presence-challenge", nonce }));
          raw.on("data", async (d) => {
            try {
              if (
                !packet(d) ||
                d.gl !== "presence-proof" ||
                d.pub !== c.pub ||
                !raw
              ) {
                finish("unknown");
                return;
              }
              finish(
                (await identityProtocol.verifyPresence(
                  c.pub,
                  nonce,
                  raw.peerConnection,
                  d.sig,
                ))
                  ? "online"
                  : "unknown",
              );
            } catch {
              finish("unknown");
            }
          });
          raw.on("error", () => finish("unknown"));
          raw.on("close", () => finish("unknown"));
        } catch {
          finish("unknown");
        }
      }
      this.emit();
    };
    pump();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.heartbeat);
    clearTimeout(this.signalTimer);
    for (const s of this.sessions.values()) this.detach(s);
    this.sessions.clear();
    this.closePresence();
    safeClose(() => this.peer?.destroy());
    safeClose(() => this.bus?.close());
    document.removeEventListener("visibilitychange", this.foreground);
    window.removeEventListener("online", this.online);
    this.listeners.clear();
  }
}
