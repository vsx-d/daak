import { VoiceCallController } from "./voice";
import { NotificationCenter } from "../notifications";
import { LAN_MODE, LanDiscovery, type NearbyPeer } from "./lan";
import { parseContactCard, signedContactLink } from "./contact-card";
import { INLINE_MAX, rasterImage } from "./images";
import {
  readProfile,
  writeProfile,
  loadHistory,
  updateHistory,
  saveImage,
  removeImage,
  cleanName,
  validAvatar,
  cleanMessage,
  type History,
} from "./local-data";
import { util, type Peer, type PeerJSOption } from "peerjs";
import { SignalingManager, PRESENCE_LABEL, type SignalConnection } from "./signaling";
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
  RESUME_PRESENCE_LABEL,
  RESUME_MS,
  isSecret,
  equalProof,
  resumeContext,
  resumeProof,
} from "./recovery";
import { loadPairs, storePairs, type PairCredential } from "./rendezvous";
import type {
  Contact,
  Message,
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
  transport?: "peerjs" | "nostr";
  remoteSaved?: boolean;
  remotePair?: boolean;
  remotePairAuto?: boolean;
  pairOffered?: string;
  remoteAutoEligible?: boolean;
  inlineSupported?: boolean;
  gifSupported?: boolean;
  seenSent?: Set<string>;
  photo?: {id:string; size:number; mime:string; bytes:Uint8Array; offset:number; timer:ReturnType<typeof setTimeout>};
  photoSending?: string;
  pendingPhoto?: Message;
  photoTimer?: ReturnType<typeof setTimeout>;

};
type SignalSlot = {route:string;signal:SignalingManager;peer?:Peer;timer?:ReturnType<typeof setTimeout>;attempts:number;idleSince?:number};
type Session = {
  view: SessionView;
  link?: Link;
  generation: number;
  files: FileController;
  timer?: ReturnType<typeof setTimeout>;
  retry?: ReturnType<typeof setTimeout>;
  recoveryProbe?: () => void;
  expectedPub?: string;
  recovery?: { secret: string; until: number; attempt: number; local: boolean };
  resumeOffer?: string;
  resumeKey?: string;
  budget?: unknown;
  pings: Map<number, number>;
  lastPong: number;
  pingId: number;
  lastStats?: number;
  lastPing?: number;
  lastRtt?: number;
  pendingMessages?: Map<string,{message:Message;attempts:number;last:number}>;
  localSeek?: string;
  owner: string;
  typingAt?: number;
  typingTimer?: ReturnType<typeof setTimeout>;
  historyOutgoing?: string;
  automatic?: boolean;
  autoOpen?: boolean;
  fallbackTried?: boolean;
  nostrPending?: boolean;
};
const AUTO_LABEL = "daak-auto-v1";
const AUTO_OPEN_LABEL = "daak-auto-open-v1";
const CONTACTS = "daak.contacts.v1";
const AUTO_PAUSED = "daak.autoPaused.v1";
const presenceInterval = () => document.hidden ? 60000 : 15000;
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
  // Active discovery is independent of established session identity.
  // Inactive slots retain only existing sessions and authenticated recovery.
  private slots = new Map<string, SignalSlot>();
  private activeSlot = this.createSlot(codeRoute(this.identity.code));
  private modeGeneration = 0;
  private get peer() { return this.activeSlot.peer; }
  private get signal() { return this.activeSlot.signal; }
  private createSlot(route: string): SignalSlot {
    const slot:SignalSlot = {
      route, attempts:0,
      signal:new SignalingManager(
        raw => {
          if(this.disposed || this.slots.get(route)!==slot){raw.close();return;}
          if(raw.label===PRESENCE_LABEL) {
            if(slot!==this.activeSlot){raw.close();return;}
            this.respondPresence(raw,isPermanent(route)?this.privateIdentity:undefined);
          } else this.incoming(raw,slot);
        },
        () => {
          if(this.disposed || slot!==this.activeSlot)return;
          if(!slot.peer?.open||slot.peer.disconnected){
            this.identity.status=slot.signal.ready?"online":"offline";
            this.identity.error=slot.signal.ready?undefined:"Network signaling unavailable.";
            this.emit();
          }
          if(slot.signal.ready)this.startPresence();
        },
        (id,available)=>{if(slot===this.activeSlot)this.pairPresenceChanged(id,available);},
      ),
    };
    this.slots.set(route,slot);
    return slot;
  }
  private sessionMode(s:Session):Mode{return s.owner==="permanent"?"permanent":"temporary";}
  private sessionRoute(s:Session):string|undefined{return s.owner==="permanent"?this.privateIdentity?.id:codeRoute(s.owner);}
  private slotFor(s:Session){const route=this.sessionRoute(s);return route?this.slots.get(route):undefined;}
  private slotInUse(slot:SignalSlot){return this.live().some(s=>this.sessionRoute(s)===slot.route);}
  private closeSlotPeer(slot:SignalSlot){
    clearTimeout(slot.timer);slot.timer=undefined;
    const old=slot.peer;slot.peer=undefined;safeClose(()=>old?.destroy());
  }
  private destroySlot(slot:SignalSlot){
    if(this.slots.get(slot.route)!==slot)return;
    this.slots.delete(slot.route);this.closeSlotPeer(slot);slot.signal.dispose();
  }
  private pruneSlots(){
    const now=Date.now();
    for(const slot of this.slots.values()){
      if(slot===this.activeSlot||this.slotInUse(slot)){slot.idleSince=undefined;continue;}
      slot.idleSince??=now;
      // Leave time for the existing bye packet and logical-room release.
      if(now-slot.idleSince>2000)this.destroySlot(slot);
    }
  }
  private voice = new VoiceCallController(
    (id,data)=>{const s=this.sessions.get(id);return !!s&&this.sendExtension(s,data);},
    ()=>this.options().config,
    ()=>{this.notifications.syncCall(this.voice.view);this.emit();},
    id=>{const call=this.voice.view;if(call?.phase==="incoming")this.notifications.incomingCall(id,call.id);},
    (id,message)=>{
      const s=this.sessions.get(id);
      if(!s||s.view.messages.some(m=>m.id===message.id))return;
      s.view.messages=[...s.view.messages,message].slice(-400);
      this.persistHistory();
    },
  );
  startVoiceCall(id:string) {
    const s=this.sessions.get(id);
    if(!s||s.view.state!=="connected"||!s.link?.open||!s.view.voiceSupported)return;
    void this.voice.start({sessionId:id,name:s.view.name,avatar:s.view.avatar});
  }
  acceptVoiceCall(){void this.voice.accept();}
  declineVoiceCall(){this.voice.decline();}
  endVoiceCall(){this.voice.hangup();}
  dismissVoiceCall(){this.voice.dismiss();}
  muteVoiceCall(){this.voice.toggleMute();}
  private nostrProbeMissAt = new Map<string, number>();
  private bus?: BroadcastChannel;
  private sessions = new Map<string, Session>();
  private contacts: Contact[] = [];
  private profile = readProfile();
  private storageError?: string;
  private savedRows = new Map<string, History>();
  private readReceipts = true;
  private refreshAt = 0;
  private lastPresenceAt=0;
  private shareCache?: {name:string;link:Promise<string>};
  private cardPreviews=new Map<string,{avatar?:string;at:number}>();
  private deletedRows = new Set<string>();
  private presence: Record<string, Presence> = {};
  private listeners = new Set<(state: EngineSnapshot) => void>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private disposed = false;
  private started = false;
  private turn?: RTCIceServer[];
  private presencePeer?: Peer;
  private presenceTimer?: ReturnType<typeof setInterval>;
  private probes = new Map<string, (state?: Presence) => void>();
  private autoPaused = new Set<string>();
  private autoAttempt = new Map<string, number>();
  private openingTrusted = new Set<string>();
  private openIntents = new Set<string>();
  private presenceRefreshPending = false;
  private presenceTargets = new Set<string>();
  private pairOwner?: string;
  private pairs = new Map<string, PairCredential>();
  private pairCheckedAt = new Map<string, number>();
  private responders = new Set<() => void>();
  private presenceGeneration = 0;
  private presenceChecking = false;
  private notifications = new NotificationCenter(()=>this.emit());
  private lanDiscovery=LAN_MODE?new LanDiscovery():undefined;
  private nearby:NearbyPeer[]=[];
  private lanLast=0;
  private lanChecking=false;
  private refreshNearby(){
    const route=this.routeId(),name=this.profile.name;
    if(!this.lanDiscovery||!route||!name||this.disposed||this.lanChecking||Date.now()-this.lanLast<2000)return;
    this.lanChecking=true;this.lanLast=Date.now();
    void this.lanDiscovery.list(route,name).catch(()=>[]).then(peers=>{
      if(this.disposed||route!==this.routeId())return;
      if(JSON.stringify(this.nearby)!==JSON.stringify(peers)){this.nearby=peers;this.emit();}
    }).finally(()=>{this.lanChecking=false;});
  }
  async connectNearby(route:string){
    if(!LAN_MODE||!this.nearby.some(p=>p.route===route)||route===this.routeId())throw Error("Nearby device is no longer available.");
    if(isPermanent(route)!==(this.identity.mode==="permanent"))await this.setMode(isPermanent(route)?"permanent":"temporary");
    if(route===this.routeId()||isPermanent(route)!==(this.identity.mode==="permanent"))throw Error("Identity changed. Select the contact again.");
    const existing=this.find(route);
    if(existing)return existing.view.id;
    const saved=this.contacts.find(c=>c.id===route);
    const s=this.make(route,false,saved?.pub);
    this.resumeAuto(route);this.dial(s,false);return s.view.id;
  }
  constructor() {
    try {
      const paused: unknown = JSON.parse(localStorage.getItem(AUTO_PAUSED) || "[]");
      if (Array.isArray(paused)) this.autoPaused = new Set(paused.filter(x => typeof x === "string" && isPermanent(x)).slice(-400));
    } catch { /* ignore malformed pause data */ }
    try {
      this.readReceipts = localStorage.getItem("daak.readReceipts") !== "0";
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
      call: this.voice.view,
      notifications: this.notifications.state,
      lan:LAN_MODE,nearby:[...this.nearby],
      identity: { ...this.identity },
      profile: { ...this.profile },
      storageError: this.storageError,
      sessions: [...this.sessions.values()].map((s) => ({
        ...s.view,
        messages: s.view.messages,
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
    if(LAN_MODE)return {config:{iceServers:[],iceTransportPolicy:"all"}};
    // The integration build uses a loopback-only PeerServer and actual WebRTC.
    // Normal builds continue to use the public PeerJS signaling service.
    if (import.meta.env.MODE === "integration" || import.meta.env.MODE === "nostr-integration" || import.meta.env.MODE === "hybrid-integration" || import.meta.env.MODE === "hybrid-simulation") {
      return {
        host: "127.0.0.1",
        port: 9000,
        path: "/daak",
        secure: false,
        config: { ...base, iceServers: [], iceTransportPolicy: "all" },
      };
    }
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
              this.contacts.push({
                id,
                pub: c.pub,
                name: c.name.slice(0, 48),
                avatar: validAvatar(c.avatar) ? c.avatar : undefined,
                profileName: cleanName(c.profileName),
                autoConnect: c.autoConnect !== false,
                useProfileName: c.useProfileName === true,
              });
          } catch {
            /* invalid contact */
          }
        }
      }
    } catch {
      /* unavailable */
    }
    try {
      if (localStorage.getItem("daak.mode") === "permanent" ||
          (localStorage.getItem("daak.temporaryExplicit") !== "true" && this.contacts.some(c=>c.autoConnect!==false))) {
        this.privateIdentity = await identityProtocol.identity();
        this.identity = {
          ...this.identity,
          mode: "permanent",
          pub: this.privateIdentity.pub,
          id: this.privateIdentity.id,
        };
        localStorage.setItem("daak.mode", "permanent");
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
    for (const row of await loadHistory()) {
      const s = this.make(row.remoteId, false, row.pub, row);
      s.view.state = "closed";
      s.view.archived = !isPermanent(row.remoteId);
      this.savedRows.set(row.id, this.historyRow(s));
    }
    this.emit();
    this.heartbeat = setInterval(() => this.tick(), 1000);
    document.addEventListener("visibilitychange", this.foreground);
    window.addEventListener("online", this.online);
    window.addEventListener("offline",this.offline);
    this.boot();
  }
  private foreground = () => {
    if (!document.hidden) {
      for (const s of this.live()) s.lastPong = performance.now();
      this.online();
    }
  };
  private offline=()=>{
    if(LAN_MODE){this.refreshNearby();return;}
    this.identity.status="offline";
    this.presenceGeneration++;
    for (const close of this.probes.values()) close();
    for (const c of this.contacts) if (this.find(c.id)?.view.state !== "connected") this.presence[c.id]="unknown";
    for (const s of this.live()) if (s.recoveryProbe) { s.recoveryProbe(); this.scheduleRecovery(s); }
    this.emit();
  };
  private online = () => {
    if ((!LAN_MODE && navigator.onLine === false)) return;
    if((this.peer?.open&&!this.peer.disconnected)||this.signal.ready){this.identity.status="online";this.identity.error=undefined;this.emit();}
    for(const slot of this.slots.values()){
      if(slot!==this.activeSlot&&!this.slotInUse(slot))continue;
      if(this.profile.name)slot.signal.warm();
      if((!slot.peer?.open||slot.peer.disconnected)&&!slot.signal.nostrOnly)this.scheduleSignal(true,slot);
    }
    this.refreshPresence(true);
    this.wakeRecoveries();
  };
  // Sharing a contact card never disconnects temporary sessions or changes signaling mode.
  async shareContactLink() {
    const name=this.profile.name;
    if(this.shareCache?.name!==name) this.shareCache={name,link:identityProtocol.identity().then(i=>signedContactLink(i,name)).catch(e=>{this.shareCache=undefined;throw e;})};
    return this.shareCache.link;
  }
  // A signed contact link authorizes a small public profile preview, not a chat.
  // The responder proves its key on the exact WebRTC connection before display.
  async previewContactCard(value:string):Promise<string|undefined> {
    const card=await parseContactCard(value);
    if(!card.signed)return;
    const cached=this.cardPreviews.get(card.id);
    if(cached && Date.now()-cached.at<60000)return cached.avatar;
    const route="glp-"+card.id.slice(4);
    const probe=async(raw:SignalConnection,timeout:number)=>new Promise<{complete:boolean;avatar?:string}>(resolve=>{
      let ended=false,opened=false;
      const nonce=identityProtocol.presenceNonce();
      const finish=(complete=false,avatar?:string)=>{if(ended)return;ended=true;clearTimeout(timer);safeClose(()=>raw.close());resolve({complete,avatar});};
      const timer=setTimeout(()=>finish(),timeout);
      const send=()=>{if(opened||ended)return;opened=true;try{raw.send({gl:"presence-challenge",nonce,card:value});}catch{finish();}};
      raw.on("open",send);raw.on("close",()=>finish());raw.on("error",()=>finish());
      raw.on("data",async d=>{try{
        if(!packet(d)||d.gl!=="presence-proof"||d.pub!==card.pub||!await identityProtocol.verifyPresence(card.pub,nonce,raw.peerConnection,d.sig))return finish(true);
        finish(true,validAvatar(d.avatar)?d.avatar:undefined);
      }catch{finish(true);}});
      if(raw.open)send();
    });
    let result:{complete:boolean;avatar?:string}={complete:false};
    if(this.signal.enabled&&this.signal.ready)try{result=await probe(await this.signal.dial(route,PRESENCE_LABEL),10000);}catch{/* standby below */}
    if(!result.complete&&this.presencePeer?.open)try{result=await probe(this.presencePeer.connect(route,{label:PRESENCE_LABEL,reliable:true}) as SignalConnection,4500);}catch{/* offline */}
    const avatar=result.avatar;
    if(this.cardPreviews.size>=32)this.cardPreviews.delete(this.cardPreviews.keys().next().value!);
    this.cardPreviews.set(card.id,{avatar,at:Date.now()});
    if(avatar&&this.contacts.some(c=>c.id===card.id&&c.pub===card.pub))try{this.persistContacts(this.contacts.map(c=>c.id===card.id?{...c,avatar}:c));}catch{/* preview still usable */}
    return avatar;
  }
  async sharePublicKey() {
    return (
      this.privateIdentity?.pub ??
      (await identityProtocol.storedPublicKey()) ??
      (await identityProtocol.identity()).pub
    );
  }
  async setMode(mode: Mode) {
    const generation=++this.modeGeneration;
    if (mode === this.identity.mode) {
      if(mode === "temporary") try { localStorage.setItem("daak.temporaryExplicit", "true"); } catch { /* unavailable */ }
      return;
    }
    if (mode === "permanent") {
      const identity=this.privateIdentity??await identityProtocol.identity();
      if(this.disposed||generation!==this.modeGeneration)return;
      this.privateIdentity=identity;
    } else {
      // Never rotate a temporary identity which still owns a live chat.
      const parked=[...this.slots.values()].find(slot=>slot.route.startsWith("vchat-")&&this.slotInUse(slot));
      this.identity.code=parked?routeName(parked.route):newCode();
    }
    this.identity = {
      ...this.identity, mode,
      pub: mode === "permanent" ? this.privateIdentity?.pub : undefined,
      id: mode === "permanent" ? this.privateIdentity?.id : undefined,
      status: "starting", error: undefined,
    };
    try {
      localStorage.setItem("daak.mode", mode);
      if(mode==="temporary") localStorage.setItem("daak.temporaryExplicit","true");
      else localStorage.removeItem("daak.temporaryExplicit");
    } catch { /* unavailable */ }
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
    if (Date.now() - this.refreshAt < 3000) return;
    this.refreshAt = Date.now();
    this.nostrProbeMissAt.clear();
    this.lastPresenceAt=0;
    this.autoAttempt.clear();
    this.lanLast=0;this.refreshNearby();
    if(this.profile.name)for(const slot of this.slots.values())if(slot===this.activeSlot||this.slotInUse(slot))slot.signal.retry();
    if(this.presencePeer?.disconnected&&!this.presencePeer.destroyed)try{this.presencePeer.reconnect();}catch{/* retry on main reopen */}
    this.refreshPresence(true);
    this.wakeRecoveries();
    if (this.signal.nostrOnly || (this.peer?.open && !this.peer.disconnected)) return;
    this.scheduleSignal(true);
  }
  private boot() {
    if(this.disposed)return;
    const route=this.routeId();if(!route)return;
    const previous=this.activeSlot;
    if(previous.route!==route){
      this.activeSlot=this.slots.get(route)??this.createSlot(route);
      // Park the previous transport and its live links. New inbound requests
      // will be rejected on it; only existing session recovery is allowed.
      previous.signal.setPairs([]);
      previous.idleSince=this.slotInUse(previous)?undefined:Date.now();
    } else if(!this.slotInUse(previous)) {
      this.closeSlotPeer(previous);
    }
    const slot=this.activeSlot;
    slot.idleSince=undefined;
    this.closePresence();
    this.identity.status="starting";this.identity.error=undefined;
    slot.signal.configure(route,this.options().config);
    this.lanLast=0;this.refreshNearby();this.syncPairs();
    if(this.profile.name)slot.signal.warm();
    if(slot.signal.ready||(slot.peer?.open&&!slot.peer.disconnected))this.identity.status="online";
    this.emit();this.startPresence();
    if(!slot.signal.nostrOnly && (!slot.peer||slot.peer.destroyed))this.startStandby(slot);
    else if(slot.peer&&!slot.peer.open&&!slot.timer)this.scheduleSignal(true,slot);
    // Re-advertise authenticated mutual-save eligibility for live permanent
    // chats without rewriting their identity or closing their channels.
    for(const s of this.live())if(s.view.state==="connected")this.sendCapabilities(s);
    this.pruneSlots();
  }
  private slotStatus(slot:SignalSlot,error?:string){
    if(slot!==this.activeSlot||this.disposed)return;
    const ready=slot.signal.ready||!!slot.peer?.open&&!slot.peer.disconnected;
    this.identity.status=ready?"online":"offline";
    this.identity.error=ready?undefined:error;
    this.emit();this.startPresence();
  }
  private startStandby(slot:SignalSlot){
    if(this.disposed || slot.signal.nostrOnly || this.slots.get(slot.route)!==slot ||
        (slot!==this.activeSlot&&!this.slotInUse(slot)))return;
    if(this.profile.name)slot.signal.warm();
    this.closeSlotPeer(slot);
    const route=slot.route;
    try{
      const p=slot.signal.createPeer(route,this.options());
      slot.peer=p;
      slot.timer=setTimeout(()=>{
        if(slot.peer===p&&!p.open){
          this.slotStatus(slot,"Signaling unavailable. Same-browser temporary pairing may still work.");
          this.scheduleSignal(false,slot);
        }
      },8500);
      p.on("open",()=>{
        if(slot.peer!==p)return;
        clearTimeout(slot.timer);slot.timer=undefined;slot.attempts=0;
        this.slotStatus(slot);
      });
      p.on("connection",raw=>{
        if(slot.peer!==p||this.slots.get(route)!==slot){raw.close();return;}
        this.incoming(raw,slot);
      });
      const interrupted=()=>{
        if(slot.peer!==p)return;
        this.slotStatus(slot,"Network signaling unavailable.");
        this.scheduleSignal(false,slot);
      };
      p.on("disconnected",interrupted);p.on("close",interrupted);
      p.on("error",e=>{
        if(slot.peer!==p)return;
        const error=e as {type?:string;message:string;peer?:string};
        if(error.type==="unavailable-id"){
          if(slot===this.activeSlot&&!isPermanent(route)&&!this.slotInUse(slot)){
            this.identity.code=newCode();this.boot();
          }else{
            // Preserve the original duplicate-ID protection.
            slot.signal.blockIdentity();
            clearTimeout(slot.timer);slot.timer=undefined;
            this.slotStatus(slot,"Identity already online or unavailable. Close the other tab, then retry.");
          }
          return;
        }
        if(error.type==="peer-unavailable"){
          const target=error.peer||error.message.match(/(?:gl2-[a-f0-9]{64}|vchat-[a-z]+\d{4})/)?.[0];
          for(const s of this.live())
            if(this.slotFor(s)===slot&&s.view.remoteId===target&&!s.link?.open&&s.link?.transport==="peerjs")
              this.transportFailed(s,"Contact unavailable. Try again.");
          return;
        }
        if(!p.open){this.slotStatus(slot,"Network signaling unavailable.");this.scheduleSignal(false,slot);}
      });
    }catch{this.slotStatus(slot,"Unable to start signaling.");this.scheduleSignal(false,slot);}
  }
  private scheduleSignal(immediate=false,slot=this.activeSlot){
    if(this.disposed||slot.signal.nostrOnly||this.slots.get(slot.route)!==slot||
        (slot!==this.activeSlot&&!this.slotInUse(slot)))return;
    clearTimeout(slot.timer);
    slot.timer=setTimeout(()=>{
      slot.timer=undefined;
      if(this.disposed||(slot.peer?.open&&!slot.peer.disconnected)||
         (slot!==this.activeSlot&&!this.slotInUse(slot)))return;
      try{
        if(slot.peer?.disconnected&&!slot.peer.destroyed){
          slot.peer.reconnect();this.scheduleSignal(false,slot);return;
        }
      }catch{/* retry */}
      if(this.live().some(s=>this.slotFor(s)===slot&&s.link?.transport==="peerjs"&&s.view.state==="connected")){
        this.scheduleSignal(false,slot);return;
      }
      this.startStandby(slot);
    },immediate?0:Math.min(1500*2**Math.min(slot.attempts++,5),30000));
  }
  private persistContacts(next: Contact[]) {
    localStorage.setItem(CONTACTS, JSON.stringify(next));
    const changed = next.length !== this.contacts.length || next.some(c =>
      !this.contacts.some(old => old.id === c.id && old.autoConnect === c.autoConnect));
    this.contacts = next;
    this.syncPairs();
    for (const s of this.live()) {
      if (s.view.state === "connected") this.sendCapabilities(s);
      else if (s.link?.verified && !s.automatic && !s.link.resuming) {
        try { s.link.owner.send({gl:"daak-trust-v1",eligible:this.canTrust(s.view.remoteId,s.link.remoteHello?.pub,this.sessionMode(s))}); } catch { /* disconnected */ }
        if (s.view.state === "incoming") this.acceptMutual(s, s.link);
      }
    }
    this.emit();
    this.refreshPresence(changed);
  }
  async addContact(value: string, name: string) {
    const card = await parseContactCard(value);
    const {pub,id} = card;
    let ownPub = this.privateIdentity?.pub;
    try {
      ownPub =
        ownPub ?? (await identityProtocol.storedPublicKey()) ?? undefined;
    } catch {
      /* storage unavailable */
    }
    if (id === this.privateIdentity?.id || pub === ownPub)
      throw Error("That is your own identity.");
    const n = card.shared ? card.name : name.trim().slice(0, 48);
    if (!n) throw Error("Enter a contact name.");
    if (this.contacts.length >= 200 && !this.contacts.some((c) => c.id === id))
      throw Error("Contact limit reached.");
    const prior = this.contacts.find((c) => c.id === id);
    const view = [...this.sessions.values()].find(
      (s) => s.view.remoteId === id,
    )?.view;
    const item = {
      id,
      pub,
      name: card.shared && !card.signed ? view?.profileName || prior?.profileName || n : n,
      useProfileName: card.shared || prior?.useProfileName === true,
      avatar: view?.avatar ?? prior?.avatar ?? this.cardPreviews.get(id)?.avatar,
      profileName: card.signed ? card.name : view?.profileName ?? prior?.profileName,
      autoConnect: prior?.autoConnect !== false,
    };
    this.persistContacts([...this.contacts.filter((c) => c.id !== id), item]);
    if (item.autoConnect && this.identity.mode === "temporary" && !this.live().length) {
      try { await this.setMode("permanent"); } catch { /* contact remains saved */ }
    }
    for (const s of this.sessions.values())
      if (s.view.remoteId === id) s.view.name = item.name;
    this.persistHistory();
    this.emit();
    return item;
  }
  setAutoConnect(id: string, enabled: boolean) {
    if (enabled) {
      this.resumeAuto(id);
      this.autoAttempt.delete(id);
    } else this.openIntents.delete(id);
    try {
      this.persistContacts(this.contacts.map(c => c.id === id ? { ...c, autoConnect: enabled } : c));
    } catch {
      this.storageError = "Could not save automatic connection preference.";
      this.emit();
    }
  }
  private canTrust(id: string, pub?: string, mode=this.identity.mode) {
    return mode === "permanent" && !!this.profile.name &&
      this.contacts.some(c => c.id === id && (!pub || c.pub === pub) && c.autoConnect !== false);
  }
  private canAuto(id: string,mode=this.identity.mode) {
    return !this.autoPaused.has(id) && this.canTrust(id,undefined,mode);
  }
  private acceptMutual(s: Session, l: Link) {
    if (!s.view.incoming || !l.verified || !l.remoteAutoEligible ||
        !this.canTrust(s.view.remoteId, l.remoteHello?.pub,this.sessionMode(s))) return false;
    s.view.state = "incoming";
    this.accept(s.view.id);
    return true;
  }
  private permitsAutomatic(s: Session) {
    return s.autoOpen ? this.canTrust(s.view.remoteId,s.expectedPub,this.sessionMode(s)) : this.canAuto(s.view.remoteId,this.sessionMode(s));
  }
  private persistAutoPause() {
    try { localStorage.setItem(AUTO_PAUSED, JSON.stringify([...this.autoPaused].filter(isPermanent).slice(-400))); } catch { /* browser storage unavailable */ }
  }
  private pauseAuto(id: string) {
    this.openIntents.delete(id);
    this.autoPaused.add(id);
    this.persistAutoPause();
  }
  private resumeAuto(id: string) {
    if (this.autoPaused.delete(id)) this.persistAutoPause();
  }
  async openTrustedContact(id: string) {
    const c=this.contacts.find(c=>c.id===id&&c.autoConnect!==false);
    if(!c||this.find(id)||this.openingTrusted.has(id)||this.openIntents.has(id)||!this.profile.name)return;
    this.openingTrusted.add(id);
    try {
      if(this.identity.mode!=="permanent")await this.setMode("permanent");
      if(this.disposed||this.find(id)||!this.canTrust(id,c.pub)||this.live().length>=MAX_SESSIONS)return;
      // Opening a row grants permission to try, not evidence that the peer is online.
      // Retain the intent until a fresh mutual presence proof or explicit cancellation.
      this.openIntents.add(id);
      this.autoAttempt.delete(id);
      this.refreshPresence(true, id);
    } finally {this.openingTrusted.delete(id);}
  }
  private maybeAuto(id: string, explicit = false) {
    const own = this.privateIdentity?.id;
    const c = this.contacts.find(c => c.id === id);
    if (!own || !c || (!LAN_MODE && navigator.onLine === false) ||
        (explicit ? !this.openIntents.has(id) || !this.canTrust(id,c.pub) : own >= id || !this.canAuto(id)) ||
        ((!this.peer?.open || this.peer.disconnected) && !this.signal.ready && !this.signal.pairAvailable(id)) ||
        this.live().length >= MAX_SESSIONS ||
        Date.now() - (this.autoAttempt.get(id) ?? 0) < 10000 ||
        this.find(id)) return;
    // Only called from a newly verified presence response/request. Never replace
    // a live recovery, and never treat cached UI status as permission to dial.
    this.autoAttempt.set(id, Date.now());
    const s = this.make(id, false, c.pub);
    s.automatic = true;
    s.autoOpen = explicit;
    this.dial(s, false);
  }
  removeContact(id: string) {
    this.pauseAuto(id);
    this.persistContacts(this.contacts.filter((c) => c.id !== id));
    delete this.presence[id];
    this.emit();
  }
  private find(route: string) {
    return this.live().find((s) => s.view.remoteId === route);
  }
  private make(
    route: string,
    incoming: boolean,
    expectedPub?: string,
    restored?: History,
  ) {
    if (!restored && this.live().length >= MAX_SESSIONS)
      throw Error("Too many active chats. End a session first.");
    const saved = this.contacts.find((c) => c.id === route);
    // A conversation row belongs to a peer, not to an individual transport.
    // A fresh connection still needs consent. Temporary archives are never reused.
    const previous = [...this.sessions.values()].find(
      (s) =>
        !restored &&
        s.view.remoteId === route &&
        !s.view.archived &&
        (isPermanent(route) || s.owner === this.identity.code) &&
        !LIVE.has(s.view.state),
    );
    if (previous) {
      previous.expectedPub = expectedPub ?? saved?.pub ?? previous.expectedPub;
      previous.automatic = false;
      previous.autoOpen = false;
      previous.view = {
        id: previous.view.id,
        remoteId: route,
        name: saved?.name ?? previous.view.name,
        state: "connecting",
        verified: false,
        pub: previous.view.pub,
        incoming,
        messages: previous.view.messages,
        avatar: previous.view.avatar,
        profileName: previous.view.profileName,
        route: "unknown",
      };
      previous.lastPong = performance.now();
      this.emit();
      return previous;
    }
    const id = restored?.id ?? randomHex();
    const s: Session = {
      owner:
        restored?.owner ??
        (isPermanent(route) ? "permanent" : this.identity.code),
      view: {
        id,
        remoteId: route,
        name: saved?.name || restored?.name || routeName(route),
        state: restored ? "closed" : "connecting",
        verified: false,
        incoming,
        pub: restored?.pub,
        avatar: restored?.avatar ?? saved?.avatar,
        profileName: restored?.profileName ?? saved?.profileName,
        messages: restored?.messages ?? [],
        route: "unknown",
      },
      generation: 0,
      expectedPub: expectedPub ?? saved?.pub,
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
        if (v.state?.phase === "incoming") this.notifications.notify("file",id);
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
      if(this.identity.mode!=="permanent")throw Error("Identity changed. Select the contact again.");
      if ((await identityProtocol.idFor(target.pub)) !== route)
        throw Error("Invalid contact.");
      if(this.identity.mode!=="permanent")throw Error("Identity changed. Select the contact again.");
    }
    if (route === this.routeId())
      throw Error("You cannot connect to yourself.");
    this.openIntents.delete(route);
    this.resumeAuto(route);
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
    s.fallbackTried = false;
    s.nostrPending = false;
    const local = resuming
      ? s.recovery?.local
      : this.sessionMode(s) === "temporary";
    if (local && this.bus) {
      const seek = randomHex();
      s.localSeek = seek;
      this.bus.postMessage({
        to: routeName(s.view.remoteId),
        from: s.owner,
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
    if (!this.sessions.has(s.view.id) || !LIVE.has(s.view.state) || s.link || s.nostrPending) return;
    const slot=this.slotFor(s);if(!slot){this.lost(s,"Original identity unavailable.");return;}
    if (slot.signal.enabled) this.dialNostr(s, resuming);
    else this.dialPeer(s, resuming);
  }
  private dialPeer(
    s: Session,
    resuming: boolean,
    deadline = Math.min(
      Date.now() + (this.slotFor(s)?.signal.enabled ? 5000 : 10000),
      resuming ? (s.recovery?.until ?? Infinity) : Infinity,
    ),
  ) {
    if (!this.sessions.has(s.view.id) || !LIVE.has(s.view.state) || s.link || s.nostrPending) return;
    const peer=this.slotFor(s)?.peer;
    if (!peer?.open || peer.disconnected) {
      if (Date.now() >= deadline) {
        this.lost(s, "Signaling unavailable. Check both networks and retry.");
        return;
      }
      if (!resuming && s.view.error !== "Waiting for PeerJS signaling…") {
        s.view.error = "Waiting for PeerJS signaling…";
        this.emit();
      }
      clearTimeout(s.timer);
      s.timer = setTimeout(() => this.dialPeer(s, resuming, deadline), 150);
      return;
    }
    try {
      this.attachRemote(s, peer.connect(s.view.remoteId, {
        reliable: true,
        ...(resuming ? { label: RESUME_LABEL } : s.automatic ? { label: s.autoOpen ? AUTO_OPEN_LABEL : AUTO_LABEL } : {}),
      }), resuming);
    } catch {
      this.lost(s, "Unable to connect via PeerJS.");
    }
  }
  private transportFailed(s: Session, why: string) {
    // Only pre-open transport failures qualify for switching signaling.
    // Consent, verification and recovery proofs are never bypassed.
    const signal=this.slotFor(s)?.signal;
    if (!s.view.incoming && signal?.enabled && !signal.nostrOnly &&
        !s.fallbackTried && !s.nostrPending && s.link?.transport === "nostr" &&
        !s.link.open && !s.recovery?.local && LIVE.has(s.view.state)) {
      this.dialFallback(s, !!s.recovery);
      return;
    }
    this.lost(s, why);
  }
  private dialFallback(s: Session, resuming: boolean) {
    if (!this.slotFor(s)||this.slotFor(s)!.signal.nostrOnly || s.fallbackTried) {
      this.lost(s, "Trystero discovery unavailable. Try again.");
      return;
    }
    this.detach(s);
    s.fallbackTried = true;
    s.view.error = "Trystero unavailable. Trying PeerJS…";
    this.emit();
    this.dialPeer(s, resuming);
  }
  private dialNostr(s: Session, resuming: boolean) {
    const slot=this.slotFor(s);if(!slot){this.lost(s,"Original identity unavailable.");return;}
    this.detach(s);
    s.nostrPending = true;
    const generation = ++s.generation;
    const current = () => s.generation === generation && s.nostrPending &&
      LIVE.has(s.view.state) && this.sessions.get(s.view.id) === s;
    const timeout = slot.signal.nostrOnly || !slot.peer?.open ? 18000 : 12000;
    const deadline = Math.min(Date.now() + timeout, resuming ? s.recovery?.until ?? Infinity : Infinity);
    s.view.error = "Discovering via Trystero…";
    this.emit();
    // Bound module loading as well as rendezvous. A late result is closed.
    s.timer = setTimeout(() => { if (current()) this.dialFallback(s, resuming); }, Math.max(0,deadline-Date.now()));
    const label = resuming ? RESUME_LABEL : s.automatic ? (s.autoOpen ? AUTO_OPEN_LABEL : AUTO_LABEL) : undefined;
    void slot.signal.dial(s.view.remoteId, label).then(raw => {
      if (!current()) { raw.close(); return; }
      s.nostrPending = false;
      this.attachRemote(s, raw, resuming, deadline);
    }).catch(() => {
      if (current()) this.dialFallback(s, resuming);
    });
  }
  private incoming(raw: SignalConnection,slot:SignalSlot) {
    // The old inbox is retained for recovery, not for fresh contact requests.
    if(slot!==this.activeSlot && raw.label!==RESUME_LABEL && raw.label!==RESUME_PRESENCE_LABEL){raw.close();return;}
    if (raw.label === RESUME_PRESENCE_LABEL) { this.respondRecoveryPresence(raw,slot); return; }
    const route = raw.peer;
    const valid =
      isPermanent(slot.route)
        ? isPermanent(route)
        : route.startsWith("vchat-") && validCode(routeName(route));
    const retry = raw.label === RESUME_LABEL;
    const autoOpen = raw.label === AUTO_OPEN_LABEL;
    const automatic = raw.label === AUTO_LABEL || autoOpen;
    let existing = this.find(route);
    if(existing&&this.slotFor(existing)!==slot){raw.close();return;}
    const autoAllowed = automatic && !!this.privateIdentity &&
      (autoOpen ? this.canTrust(route) : this.canAuto(route) && route < this.privateIdentity.id);
    // If both peers dial simultaneously, retain the lower-ID caller's link.
    const collision = !retry && existing && !existing.view.incoming &&
      ["connecting", "verifying", "pending"].includes(existing.view.state) &&
      isPermanent(route) && this.privateIdentity;
    if (collision && route < this.privateIdentity!.id && (!automatic || autoAllowed)) {
      this.finish(existing!, "Switching to the incoming connection.", "closed");
      existing = undefined;
    } else if (collision) {
      const reject = () => raw.close();
      raw.on("open", reject);
      if (raw.open) reject();
      return;
    }
    if (
      (automatic && !autoAllowed) ||
      !valid ||
      route === slot.route ||
      (retry && (!existing || !this.canResume(existing, false))) ||
      (!retry && existing) ||
      (!retry && this.live().length >= MAX_SESSIONS)
    ) {
      const reject = () => {
        try { raw.send({ gl: "decline" }); } finally { raw.close(); }
      };
      if (raw.open) reject(); else raw.on("open", reject);
      return;
    }
    const s = retry ? existing! : this.make(route, true);
    if (!retry) { s.automatic = automatic; s.autoOpen = autoOpen; }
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
    if (!data || typeof data !== "object")
      return;
    const m = data as {
      to?: string;
      from?: string;
      id?: string;
      kind?: string;
    };
    if (
      !m.to || !validCode(m.to) ||
      !m.from ||
      !validCode(m.from) ||
      m.from === m.to ||
      typeof m.id !== "string" ||
      m.id.length > 128 ||
      !/^[-a-f0-9]+$/i.test(m.id)
    )
      return;
    const slot=this.slots.get(codeRoute(m.to));if(!slot)return;
    const route = codeRoute(m.from);
    const existing = this.find(route);
    if(existing&&this.slotFor(existing)!==slot)return;
    if(slot!==this.activeSlot&&(!existing||m.kind==="find"))return;
    if (m.kind === "find" || m.kind === "resume-find") {
      const retry = m.kind === "resume-find";
      if (
        (retry && (!existing || !this.canResume(existing, true))) ||
        (!retry && (existing || this.live().length >= MAX_SESSIONS))
      ) {
        this.bus?.postMessage({
          to: m.from,
          from: m.to,
          id: m.id,
          kind: "busy",
        });
        return;
      }
      const s = retry ? existing! : this.make(route, true);
      this.attachLocal(s, m.id, retry);
      this.bus?.postMessage({
        to: m.from,
        from: m.to,
        id: m.id,
        kind: "found",
      });
      return;
    }
    if (
      m.kind === "daak-local-ready" &&
      existing?.view.incoming &&
      existing.link?.owner.local &&
      existing.link.owner.id === m.id &&
      existing.view.state === "connecting"
    ) {
      this.afterAuth(existing, existing.link);
      return;
    }
    if (!existing || existing.localSeek !== m.id) return;
    if (m.kind === "found") {
      existing.localSeek = undefined;
      this.attachLocal(existing, m.id, !!existing.recovery);
      this.bus?.postMessage({
        to: m.from,
        from: m.to,
        id: m.id,
        kind: "daak-local-ready",
      });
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
    s.view.waitingForPeer = false;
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
  private attachRemote(s: Session, raw: SignalConnection, resuming: boolean, deadline?: number) {
    const owner: FileOwner = {
      id: raw.connectionId,
      local: false,
      lan: LAN_MODE && raw.transport==="nostr",
      pc: raw.peerConnection,
      send: (d) => raw.send(d),
    };
    const link = this.createLink(
      s,
      owner,
      () => {
        raw.close();
        // Trystero multiplexes logical links on one direct peer connection.
        if (raw.transport !== "nostr") raw.peerConnection?.close();
      },
      resuming,
    );
    link.transport = raw.transport ?? "peerjs";
    if (link.transport === "peerjs" && this.slotFor(s)?.signal.enabled && !s.view.incoming) {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => { if (s.link === link && !link.open) this.transportFailed(s, "PeerJS connection timed out."); }, 8000);
    } else if (link.transport === "nostr") {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => { if (s.link === link && !link.open) this.transportFailed(s, "Trystero discovery timed out."); }, Math.max(0, (deadline ?? Date.now() + 20000) - Date.now()));
    }
    raw.on("open", () => {
      owner.pc = raw.peerConnection;
      this.opened(s, link);
    });
    raw.on("data", (d) => this.queue(s, link, d));
    raw.on("close", () => {
      // Process already-received terminal packets before attempting recovery.
      void link.chain.then(() => {
      if (s.link === link)
        this.transportFailed(
          s,
          link.open
            ? "Connection closed."
            : "Could not open a secure data channel. Check both networks and try again.",
        );
      });
    });
    raw.on("error", () => {
      void link.chain.then(() => { if (s.link === link) this.transportFailed(s, "Network connection failed."); });
    });
    raw.on("iceStateChanged", (state) => {
      void link.chain.then(() => { if (s.link === link && state === "failed") {
        this.transportFailed(
          s,
          "No direct or relay network route. Check both networks and try again.",
        );
      } });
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
        l.owner.send({ ...l.hello, autoEligible: this.canTrust(s.view.remoteId, s.expectedPub,this.sessionMode(s)) });
      } catch {
        this.lost(s, "Identity handshake failed.");
      }
      this.emit();
      return;
    }
    if (s.view.incoming && l.owner.local && !l.resuming) {
      // Wait for the caller to subscribe to the pair channel before showing
      // Accept. The fallback preserves compatibility with original clients.
      clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        if (s.link === l && s.view.state === "connecting") this.afterAuth(s, l);
      }, 1000);
    } else this.afterAuth(s, l);
  }
  private afterAuth(s: Session, l: Link) {
    if (l.resuming) {
      if (!s.view.incoming) l.owner.send({ gl: "resume-start" });
      return;
    }
    if (s.view.state === "incoming" || s.view.state === "connected") return;
    // Give the receiver a full consent window after identity verification.
    clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      if (s.link === l) this.lost(s, "Connection request expired.");
    }, 45000);
    if (s.automatic) {
      if (!l.verified || !l.remoteAutoEligible || !this.permitsAutomatic(s)) {
        try { l.owner.send({ gl: "decline" }); } catch { /* closed */ }
        this.finish(s, "Automatic connection not permitted.", "closed", 200);
        return;
      }
      s.view.state = s.view.incoming ? "incoming" : "pending";
      // Recheck the saved key after authenticating the actual messaging channel.
      if (s.view.incoming) this.accept(s.view.id);
      else this.emit();
      return;
    }
    if (!s.view.incoming) {
      s.view.state = "pending";
      try {
        if (this.profile.name) l.owner.send({ gl: "daak-request-profile-v1", ...this.profile });
      } catch { /* fallback to peer code */ }
      this.emit();
      return;
    }
    if (this.acceptMutual(s, l)) return;
    // Allow the caller's profile to arrive before presenting consent. Older
    // GHOSTLINK clients send no profile and keep the original code fallback.
    setTimeout(() => this.showRequest(s, l), 800);
  }
  private showRequest(s: Session, l: Link) {
    if (s.link !== l || !s.view.incoming || l.resuming || s.automatic ||
        !["connecting", "verifying"].includes(s.view.state) ||
        (isPermanent(s.view.remoteId) && !l.verified)) return;
    clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      if (s.link === l && s.view.state === "incoming") this.lost(s, "Connection request expired.");
    }, 45000);
    s.view.state = "incoming";
    this.notifications.notify("request",s.view.id);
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
      else {
        if ((!isPermanent(s.view.remoteId) || l.verified) &&
            (d.gl === "bye" || (d.gl === "decline" && !s.automatic)))
          this.pauseAuto(s.view.remoteId);
        this.finish(
          s,
          d.gl === "decline" ? (s.automatic ? "Automatic connection unavailable. Both people must save each other and enable automatic connections." : "Connection declined.") : "Peer disconnected.",
          "closed",
        );
      }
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
        l.remoteAutoEligible = d.autoEligible === true;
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
    if (packet(d) && d.gl === "daak-trust-v1" && l.verified && !l.resuming && !s.automatic) {
      l.remoteAutoEligible = d.eligible === true;
      if (s.view.state === "incoming") this.acceptMutual(s,l);
      return;
    }
    if (packet(d) && d.gl.startsWith("resume-")) {
      await this.handleResume(s, l, d);
      return;
    }
    if (packet(d) && d.gl === "daak-request-profile-v1" &&
        s.view.incoming && !l.resuming && !s.automatic &&
        ["connecting", "verifying", "incoming"].includes(s.view.state)) {
      const name = cleanName(d.name);
      if (name) {
        s.view.profileName = name;
        s.view.name = this.contacts.find(c => c.id === s.view.remoteId)?.name ?? name;
        s.view.avatar = validAvatar(d.avatar) ? d.avatar : undefined;
        this.showRequest(s, l);
        this.emit();
      }
      return;
    }
    if (
      packet(d) &&
      d.gl === "accept" &&
      !s.view.incoming &&
      !l.resuming &&
      s.view.state === "pending"
    ) {
      if (s.automatic && (!l.remoteAutoEligible || !this.permitsAutomatic(s))) {
        try { l.owner.send({ gl: "bye" }); } catch { /* closed */ }
        this.finish(s, "Automatic connection disabled.", "closed", 200);
      } else this.ready(s, l);
      return;
    }
    if (s.view.state !== "connected") return;
    if (packet(d) && d.gl === "daak-away-v1" && (l.verified || !isPermanent(s.view.remoteId))) {
      this.finish(s, "Contact left Daak. History stays on this device.", "closed");
      this.presence[s.view.remoteId] = "unknown";
      this.emit();
      this.refreshPresence();
      return;
    }
    if (packet(d) && d.gl.startsWith("daak-") && await this.extension(s, l, d))
      return;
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
        if (!s.lastRtt || s.lastPong - s.lastRtt >= 5000) {
          s.lastRtt = s.lastPong;
          s.view.rtt = Math.round(s.lastPong - start);
          this.emit();
        }
      }
      return;
    }
    if (typeof d === "string") {
      s.view.typing = false;
      s.view.messages = [
        ...s.view.messages,
        {
          id: randomHex(),
          direction: "in" as const,
          at: Date.now(),
          text: d.slice(0, 2000),
        },
      ].slice(-400);
      this.persistHistory();
      this.notifications.notify("message",s.view.id);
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
      if (!s.automatic || s.autoOpen) this.resumeAuto(s.view.remoteId);
      l.owner.send({ gl: "accept" });
      this.ready(s, l);
      if (l.owner.local)
        setTimeout(() => {
          if (
            s.link === l &&
            s.view.state === "connected" &&
            !s.view.historySupported
          ) {
            try {
              l.owner.send({ gl: "accept" });
              this.sendProfile(s);
            } catch {
              /* connection closed */
            }
          }
        }, 500);
    } catch {
      this.lost(s, "Unable to accept.");
    }
  }
  decline(id: string) {
    const s = this.sessions.get(id);
    if (!s) return;
    this.pauseAuto(s.view.remoteId);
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
    s.view.waitingForPeer = false;
    this.openIntents.delete(s.view.remoteId);
    if (s.autoOpen) this.resumeAuto(s.view.remoteId);
    if (isPermanent(s.view.remoteId)) this.presence[s.view.remoteId] = "online";
    s.view.typing = false;
    s.view.historyRequest = undefined;
    s.view.historyStatus = undefined;
    s.historyOutgoing = undefined;
    s.view.historySupported = false;
    s.view.voiceSupported = false;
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
    this.sendProfile(s);
    this.sendCapabilities(s);
    this.persistHistory();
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
    this.voice.closeSession(s.view.id);
    s.view.voiceSupported=false;
    clearTimeout(s.timer);
    clearTimeout(s.retry);
    s.recoveryProbe?.();
    s.recoveryProbe = undefined;
    s.localSeek = undefined;
    s.nostrPending = false;
    clearTimeout(s.typingTimer);
    s.view.typing = false;
    s.view.historyRequest = undefined;
    s.view.historySupported = false;
    s.view.historyStatus = undefined;
    s.historyOutgoing = undefined;
    const l = s.link;
    s.link = undefined;
    s.files.disconnect();
    s.pings.clear();
    if (l) {
      clearTimeout(l.photo?.timer);
      clearTimeout(l.photoTimer);
      if(l.photoSending)void removeImage(s.view.id,l.photoSending);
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
    s.view.waitingForPeer = true;
    s.view.error = "Waiting for the other device to come online.";
    if (isPermanent(s.view.remoteId)) this.presence[s.view.remoteId] = "unknown";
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
        if (r.local) this.dial(s, true); // BroadcastChannel discovery precedes local recovery.
        else if ((!LAN_MODE && navigator.onLine === false)) this.scheduleRecovery(s);
        else this.probeRecovery(s, r);
      },
      s.view.incoming
        ? left
        : Math.min(left, r.attempt === 0 ? 1000 : presenceInterval()),
    );
  }
  private wakeRecoveries(target?: string) {
    for (const s of this.live()) {
      if (target && s.view.remoteId !== target) continue;
      if (!s.view.incoming && s.view.waitingForPeer && s.recovery && !s.link &&
          !s.recoveryProbe && !s.localSeek && !s.nostrPending) {
        clearTimeout(s.retry);
        if (s.recovery.local) this.dial(s,true);
        else if (LAN_MODE || navigator.onLine !== false) this.probeRecovery(s,s.recovery);
        else this.scheduleRecovery(s);
      }
    }
  }
  // A short-lived control link proves possession of the existing session key.
  // No chat, file or profile traffic is accepted on this channel.
  private respondRecoveryPresence(raw: SignalConnection,slot:SignalSlot) {
    const s = this.find(raw.peer);
    if (!s || this.slotFor(s)!==slot || !this.canResume(s,false) || this.responders.size >= 6) {
      safeClose(() => raw.close());
      return;
    }
    const r = s.recovery!;
    let done = false, answered = false;
    const close = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      this.responders.delete(close);
      safeClose(() => raw.close());
    };
    const timer = setTimeout(close,8000);
    this.responders.add(close);
    raw.on("close",close);
    raw.on("error",close);
    raw.on("data",async d => {
      if (done || answered || !packet(d) || d.gl !== "daak-resume-presence-probe-v1" ||
          !isSecret(d.nonce)) { close(); return; }
      answered = true;
      try {
        const context = resumeContext(undefined,raw.peerConnection);
        if (!equalProof(d.proof,await resumeProof(r.secret,"initiator",d.nonce,context,RESUME_PRESENCE_LABEL))) {
          close(); return;
        }
        const proof = await resumeProof(r.secret,"receiver",d.nonce,context,RESUME_PRESENCE_LABEL);
        if (!done && s.recovery === r && this.canResume(s,false)) {
          raw.send({gl:"daak-resume-presence-ok-v1",nonce:d.nonce,proof});
        } else close();
      } catch { close(); }
    });
  }
  private probeRecovery(s: Session, r: NonNullable<Session["recovery"]>) {
    if (s.recoveryProbe || s.view.incoming || s.link || s.recovery !== r) return;
    if (Date.now() >= r.until || (!LAN_MODE && navigator.onLine === false)) { this.scheduleRecovery(s); return; }
    const slot=this.slotFor(s);if(!slot){this.scheduleRecovery(s);return;}
    let raw: SignalConnection | undefined;
    let done = false, token = 0;
    let timer: ReturnType<typeof setTimeout>;
    const current = () => !done && !this.disposed && this.sessions.get(s.view.id) === s &&
      s.recovery === r && s.view.state === "reconnecting" && !s.link && Date.now() < r.until;
    const cancel = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (s.recoveryProbe === cancel) s.recoveryProbe = undefined;
      safeClose(() => raw?.close());
    };
    const finish = (verified: boolean, peerjs = false) => {
      if (done) return;
      const valid = current();
      cancel();
      if (!valid) {
        if (s.recovery === r && !s.link && !this.disposed) this.scheduleRecovery(s);
        return;
      }
      if (!verified || (!LAN_MODE && navigator.onLine === false)) {
        this.scheduleRecovery(s);
        return;
      }
      s.view.waitingForPeer = false;
      s.view.error = "Restoring your existing conversation.";
      this.emit();
      // Use the path that actually reached the peer. An unreachable primary
      // must not introduce a second long discovery delay after a standby proof.
      if (peerjs) { s.fallbackTried = true; this.dialPeer(s,true); }
      else this.dial(s,true);
    };
    const bind = (connection: SignalConnection, attempt: number, peerjs: boolean) => {
      if (!current() || token !== attempt) { safeClose(() => connection.close()); return; }
      raw = connection;
      const nonce = randomHex(32);
      let opened = false;
      const fail = () => {
        if (!done && token === attempt) {
          if (peerjs) finish(false);
          else startPeer();
        }
      };
      const send = async () => {
        if (opened || !current() || token !== attempt) return;
        opened = true;
        try {
          const proof = await resumeProof(r.secret,"initiator",nonce,resumeContext(undefined,connection.peerConnection),RESUME_PRESENCE_LABEL);
          if (current() && token === attempt) connection.send({gl:"daak-resume-presence-probe-v1",nonce,proof});
        } catch { fail(); }
      };
      connection.on("open",send);
      connection.on("data",async d => {
        if (!current() || token !== attempt) return;
        try {
          const verified = packet(d) && d.gl === "daak-resume-presence-ok-v1" && d.nonce === nonce &&
            equalProof(d.proof,await resumeProof(r.secret,"receiver",nonce,resumeContext(undefined,connection.peerConnection),RESUME_PRESENCE_LABEL));
          if (current() && token === attempt) finish(verified,peerjs);
        } catch { if (current() && token === attempt) finish(false); }
      });
      connection.on("close",fail);
      connection.on("error",fail);
      if (connection.open) void send();
    };
    const startPeer = () => {
      if (done) return;
      const attempt = ++token;
      clearTimeout(timer);
      safeClose(() => raw?.close());
      raw = undefined;
      const p = slot.peer;
      if (!current() || !p?.open || p.disconnected || slot.signal.nostrOnly) { finish(false); return; }
      timer = setTimeout(() => finish(false),Math.min(6000,Math.max(0,r.until-Date.now())));
      try { bind(p.connect(s.view.remoteId,{label:RESUME_PRESENCE_LABEL,reliable:true}),attempt,true); }
      catch { finish(false); }
    };
    s.recoveryProbe = cancel;
    if (slot.signal.ready || slot.signal.pairAvailable(s.view.remoteId)) {
      const attempt = ++token;
      const standby = !!slot.peer?.open && !slot.peer.disconnected;
      timer = setTimeout(startPeer,Math.min(standby ? 10000 : 18000,Math.max(0,r.until-Date.now())));
      void slot.signal.dial(s.view.remoteId,RESUME_PRESENCE_LABEL).then(connection => bind(connection,attempt,false))
        .catch(() => { if (!done && token === attempt) startPeer(); });
    } else startPeer();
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
      waitingForPeer: false,
      error: why,
      verified: false,
      typing: false,
      historyRequest: undefined,
      historyStatus: undefined,
      historySupported: false,
      files: undefined,
      route: "unknown",
      rtt: undefined,
    };
    clearTimeout(s.typingTimer);
    s.historyOutgoing = undefined;
    this.persistHistory();
    this.emit();
  }
  disconnect(id: string) {
    const s = this.sessions.get(id);
    if (!s) return;
    this.pauseAuto(s.view.remoteId);
    s.pendingMessages?.clear();
    try {
      if (s.link?.open) s.link.owner.send({ gl: "bye" });
    } catch {
      /* closed */
    }
    this.finish(
      s,
      "Session ended. History stays on this device.",
      "closed",
      900,
    );
  }
  dismiss(id: string) {
    const s = this.sessions.get(id);
    if (s) {
      this.pauseAuto(s.view.remoteId);
      if (LIVE.has(s.view.state)) this.disconnect(id);
      clearTimeout(s.typingTimer);
      s.files.dismiss();
      this.sessions.delete(id);
      this.deletedRows.add(id);
      this.persistHistory();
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
      const m: Message = {
        id: randomHex(),
        direction: "out",
        text: value,
        at: Date.now(),
      };
      s.link.owner.send(
        s.view.historySupported ? { gl: "daak-message-v1", message: m } : value,
      );
      if(s.link.inlineSupported) {
        const pending=s.pendingMessages??=new Map();
        if(pending.size<80) pending.set(m.id,{message:m,attempts:1,last:Date.now()});
      }
      this.typing(id, false);
      s.view.messages = [...s.view.messages, m].slice(-400);
      this.persistHistory();
      this.emit();
      return true;
    } catch {
      this.lost(s, "Message not sent.");
      return false;
    }
  }
  private historyRow(s: Session): History {
    const { id, remoteId, name, pub, avatar, profileName, messages } = s.view;
    return {
      id,
      remoteId,
      name,
      pub,
      avatar,
      profileName,
      messages,
      owner: s.owner,
    };
  }
  private persistHistory() {
    const changed: History[] = [];
    const before = new Map<string,History|undefined>();
    for (const s of this.sessions.values()) {
      if (!s.view.messages.length && !s.view.avatar && !s.view.pub && !s.view.profileName) continue;
      const row=this.historyRow(s), old=this.savedRows.get(row.id);
      if (!old || (Object.keys(row) as (keyof History)[]).some(k=>row[k]!==old[k])) {
        before.set(row.id,old);
        changed.push(row); this.savedRows.set(row.id,row);
      }
    }
    const deleted=[...this.deletedRows];
    for(const id of deleted) this.savedRows.delete(id);
    this.deletedRows.clear();
    if (!changed.length && !deleted.length) return;
    try {
      void updateHistory(changed,deleted).catch(()=> {
        for(const [id,raw] of before) {
          const row=changed.find(r=>r.id===id)!;
          if(this.savedRows.get(id)===row) {
            if(raw===undefined) this.savedRows.delete(id); else this.savedRows.set(id,raw);
          }
        }
        for(const id of deleted) this.deletedRows.add(id);
        this.storageError="Local storage is full or unavailable. Recent changes may not survive reload.";
        this.emit();
      });
    } catch {
      for (const id of before.keys()) this.savedRows.delete(id);
      for(const id of deleted) this.deletedRows.add(id);
      this.storageError="Local storage is full or unavailable. Recent changes may not survive reload.";
    }
  }
  setProfile(name: string, avatar?: string) {
    const n = cleanName(name);
    if (!n) throw Error("Enter a username.");
    if (avatar && !validAvatar(avatar))
      throw Error("Choose a smaller profile image.");
    const p = { name: n, avatar };
    writeProfile(p);
    this.profile = p;
    this.syncPairs();
    this.signal.warm();
    this.refreshPresence();
    for (const s of this.live())
      if (s.view.state === "connected") this.sendProfile(s);
    this.emit();
  }
  private sendExtension(s: Session, d: object) {
    if (s.view.state !== "connected" || !s.link?.open) return false;
    try {
      s.link.owner.send(d);
      return true;
    } catch {
      return false;
    }
  }
  setReadReceipts(enabled: boolean) {
    localStorage.setItem("daak.readReceipts",enabled?"1":"0");
    this.readReceipts=enabled;
    if (!enabled) for(const s of this.sessions.values()) s.link?.seenSent?.clear();
  }
  markSeen(id: string, ids: string[]) {
    const s=this.sessions.get(id), l=s?.link;
    if(!s || !l || !this.readReceipts || document.hidden || !document.hasFocus() || !s.view.historySupported || s.view.state!=="connected") return;
    const sent=l.seenSent??=new Set();
    const allowed=new Set(s.view.messages.filter(m=>m.direction==="in"&&!m.callEvent).map(m=>m.id));
    const fresh=ids.filter(id=>allowed.has(id)&&!sent.has(id)).slice(0,64);
    if(fresh.length && this.sendExtension(s,{gl:"daak-seen-v1",ids:fresh})) for(const id of fresh) sent.add(id);
  }
  private saved(s: Session,l: Link) {
    return l.verified && this.contacts.some(c=>c.id===s.view.remoteId && c.pub===s.view.pub);
  }
  private syncPairs() {
    const owner = this.privateIdentity?.id;
    if (owner && owner !== this.pairOwner) {
      this.pairOwner = owner;
      this.pairs = loadPairs(owner);
      this.pairCheckedAt.clear();
    }
    // Deleting a contact or disabling automatic connection revokes its token.
    // Temporary mode parks all discovery without deleting permanent credentials.
    let changed = false;
    for (const id of this.pairs.keys()) {
      if (!this.contacts.some(c => c.id === id && c.autoConnect !== false)) {
        this.pairs.delete(id); this.pairCheckedAt.delete(id); changed = true;
      }
    }
    if (changed && owner) storePairs(owner, this.pairs);
    const eligible = [...this.pairs.values()].filter(p => p.confirmed && this.canTrust(p.id));
    // Keep the most recently provisioned contacts warm, without unbounded RTCs.
    const chosen = eligible.reverse();
    for (const p of chosen) if (!this.pairCheckedAt.has(p.id)) this.pairCheckedAt.set(p.id, Date.now());
    this.signal.setPairs(chosen);
  }
  private putPair(id: string, secret: string, confirmed: boolean) {
    if (!this.privateIdentity) return;
    this.pairs.delete(id);
    this.pairs.set(id,{id,secret,confirmed});
    storePairs(this.privateIdentity.id,this.pairs);
    this.syncPairs();
  }
  private negotiatePair(s: Session, l: Link) {
    const own = this.privateIdentity?.id, id = s.view.remoteId;
    if (this.slotFor(s)!==this.activeSlot || !own || own >= id || !this.signal.enabled || !l.verified || !l.remotePair ||
        !l.remoteSaved || !l.remotePairAuto || !this.saved(s,l) ||
        !this.canTrust(id,l.remoteHello?.pub) || s.view.state !== "connected") return;
    let p = this.pairs.get(id);
    if (!p) { this.putPair(id,randomHex(32),false); p=this.pairs.get(id)!; }
    if (l.pairOffered !== p.secret && this.sendExtension(s,{gl:"daak-pair-offer-v1",secret:p.secret})) l.pairOffered=p.secret;
  }
  private pairPresenceChanged(id: string, available: boolean) {
    if (this.disposed || !this.canTrust(id)) return;
    if (!available) {
      if (this.find(id)?.view.state !== "connected") { this.presence[id]="unknown"; this.emit(); }
      return;
    }
    // A room event is only a hint. The existing signed DTLS presence
    // challenge (or recovery HMAC) must still succeed before any chat dial.
    this.nostrProbeMissAt.delete(id);
    const s = this.find(id);
    if (s?.view.state === "connected") return;
    if (s?.view.state === "reconnecting") {
      if (s.recoveryProbe) s.recoveryProbe();
      this.wakeRecoveries(id);
      return;
    }
    this.refreshPresence(true,id);
  }
  private sendCapabilities(s: Session) {
    const l=s.link;
    if(l) {
      this.sendExtension(s,{gl:"daak-cap-v2",saved:this.saved(s,l),inline:true,gif:true,
        rendezvous:this.slotFor(s)?.signal.enabled===true,voice:VoiceCallController.supported(),automatic:l.verified && this.canTrust(s.view.remoteId,l.remoteHello?.pub,this.sessionMode(s))});
      this.negotiatePair(s,l);
    }
  }
  private canInline(s: Session,l: Link) {
    return s.link===l && s.view.state==="connected" && this.saved(s,l) && l.remoteSaved===true && l.inlineSupported===true;
  }
  private reservePhoto(l: Link,id: string,size: number) {
    const budget=l.owner.fileBudget as {reserve(id:string,size:number):boolean}|undefined;
    return !!budget?.reserve("photo:"+id,size);
  }
  private async sendPhoto(s: Session,l: Link,file: File) {
    const blob=await rasterImage(file);
    if(!blob || !this.canInline(s,l) || l.photoSending || (blob.type==="image/gif"&&!l.gifSupported)) return false;
    const id=randomHex();
    if(!this.reservePhoto(l,id,blob.size)) return false;
    l.photoSending=id;
    try {
      await saveImage(s.view.id,id,blob);
      if(!this.canInline(s,l)) throw Error("Contact changed");
      const data=new Uint8Array(await blob.arrayBuffer());
      l.owner.send({gl:"daak-photo-start-v1",id,size:blob.size,mime:blob.type});
      for(let i=0;i<data.length;i+=16384) {
        if(!this.canInline(s,l)) throw Error("Connection changed");
        l.owner.send({gl:"daak-photo-chunk-v1",id,offset:i,data:btoa(String.fromCharCode(...data.slice(i,i+16384)))});
      }
      l.pendingPhoto={id,text:blob.type==="image/gif"?"GIF":"Photo",at:Date.now(),direction:"out",image:{size:blob.size,mime:blob.type}};
      l.owner.send({gl:"daak-photo-end-v1",id});
      // A photo appears in sent history only after the receiver validates and stores it.
      l.photoTimer=setTimeout(()=>{if(l.photoSending===id){l.photoSending=undefined;void removeImage(s.view.id,id);s.view.error="Photo was not confirmed by the other device.";this.emit();}},30000);
    } catch {
      l.photoSending=undefined;
      void removeImage(s.view.id,id);
      s.view.error="Could not send photo.";
      this.emit();
    }
    return true;
  }
  private async receivePhoto(s: Session,l: Link,d: {gl:string;[key:string]:unknown}) {
    if(!this.canInline(s,l) || typeof d.id!=="string" || !/^[a-f0-9]{32}$/.test(d.id)) return;
    const id=d.id;
    if(d.gl==="daak-photo-ok-v1") {
      if(l.photoSending===id && l.pendingPhoto?.id===id){
        clearTimeout(l.photoTimer); l.photoSending=undefined;
        s.view.messages=[...s.view.messages,l.pendingPhoto].slice(-400);
        l.pendingPhoto=undefined; this.persistHistory(); this.emit();
      }
      return;
    }
    if(d.gl==="daak-photo-start-v1") {
      if(l.photo || s.view.messages.some(m=>m.id===id) || typeof d.size!=="number" || !Number.isInteger(d.size) || d.size<=0 || d.size>=INLINE_MAX || typeof d.mime!=="string" || !/^image\/(jpeg|png|webp|gif)$/.test(d.mime) || (d.mime==="image/gif"&&!l.gifSupported) || !this.reservePhoto(l,id,d.size)) return;
      l.photo={id,size:d.size,mime:d.mime,bytes:new Uint8Array(d.size),offset:0,timer:setTimeout(()=>{if(l.photo?.id===id)l.photo=undefined;},25000)};
      return;
    }
    const p=l.photo;
    if(!p || p.id!==id) return;
    if(d.gl==="daak-photo-chunk-v1") {
      if(d.offset!==p.offset || typeof d.data!=="string" || d.data.length>21848) return;
      try {
        const bytes=Uint8Array.from(atob(d.data),c=>c.charCodeAt(0));
        if(!bytes.length || bytes.length>16384 || p.offset+bytes.length>p.size) return;
        p.bytes.set(bytes,p.offset); p.offset+=bytes.length;
      } catch { /* malformed chunk */ }
    } else if(d.gl==="daak-photo-end-v1") {
      clearTimeout(p.timer);l.photo=undefined;
      if(p.offset!==p.size) return;
      try {
        const blob=await rasterImage(new Blob([p.bytes.slice()],{type:p.mime}));
        if(!blob || blob.type!==p.mime || !this.canInline(s,l)) return;
        await saveImage(s.view.id,id,blob);
        if(!this.canInline(s,l)) {void removeImage(s.view.id,id);return;}
        s.view.messages=[...s.view.messages,{id,text:p.mime==="image/gif"?"GIF":"Photo",at:Date.now(),direction:"in" as const,image:{size:p.size,mime:p.mime}}].slice(-400);
        this.persistHistory(); this.sendExtension(s,{gl:"daak-photo-ok-v1",id}); this.notifications.notify("photo",s.view.id); this.emit();
      } catch { s.view.error="Could not save incoming photo.";this.emit(); }
    }
  }
  private sendProfile(s: Session) {
    if (this.profile.name)
      this.sendExtension(s, { gl: "daak-profile-v1", ...this.profile });
  }
  typing(id: string, active: boolean) {
    const s = this.sessions.get(id);
    if (!s || !s.view.historySupported) return;
    const now = Date.now();
    if (active && now - (s.typingAt ?? 0) < 1200) return;
    s.typingAt = active ? now : 0;
    this.sendExtension(s, { gl: "daak-typing-v1", active });
  }
  requestHistory(id: string) {
    const s = this.sessions.get(id);
    if (!s || !s.view.historySupported || s.historyOutgoing) return;
    const request = randomHex();
    if (this.sendExtension(s, { gl: "daak-history-request-v1", request })) {
      s.historyOutgoing = request;
      s.view.historyStatus = "Waiting for permission…";
      this.emit();
      setTimeout(() => {
        if (s.historyOutgoing === request) {
          s.historyOutgoing = undefined;
          s.view.historyStatus = "History request expired.";
          this.emit();
        }
      }, 60000);
    }
  }
  respondHistory(id: string, allow: boolean) {
    const s = this.sessions.get(id);
    if (!s || !s.view.historyRequest || s.view.state !== "connected") return;
    const request = s.view.historyRequest;
    // Chunk the approved history to avoid large WebRTC data-channel packets.
    const messages = allow ? s.view.messages.filter(m => !m.image && !m.callEvent).slice(-400).map(({seen: _seen, ...m})=>m) : [];
    let complete = true;
    if (allow)
      for (let i = 0; i < messages.length; i += 8) {
        if (
          !this.sendExtension(s, {
            gl: "daak-history-part-v1",
            request,
            messages: messages.slice(i, i + 8),
          })
        ) {
          complete = false;
          break;
        }
      }
    this.sendExtension(s, {
      gl: "daak-history-end-v1",
      request,
      allow,
      complete,
    });
    s.view.historyRequest = undefined;
    this.emit();
  }
  private async extension(
    s: Session,
    l: Link,
    d: { gl: string; [key: string]: unknown },
  ) {
    if (s.link !== l) return true;
    if (d.gl === "daak-cap-v2") {
      l.remoteSaved = l.verified && d.saved === true;
      l.inlineSupported = d.inline === true;
      l.gifSupported = d.gif === true;
      s.view.voiceSupported=d.voice===true&&VoiceCallController.supported();
      l.remotePair = d.rendezvous === true;
      l.remotePairAuto = l.verified && l.remoteSaved && d.automatic === true;
      if (l.remotePair && !l.remotePairAuto && l.verified && this.pairs.delete(s.view.remoteId)) {
        if (this.privateIdentity) storePairs(this.privateIdentity.id,this.pairs);
        l.pairOffered=undefined;
        this.syncPairs();
      }
      this.negotiatePair(s,l);
      if (!this.canInline(s,l) && l.photo) { clearTimeout(l.photo.timer); l.photo=undefined; }
      this.emit();
      return true;
    }
    if (d.gl === "daak-call-v1") {
      if(s.view.voiceSupported&&s.view.state==="connected"&&l.open)
        await this.voice.receive({sessionId:s.view.id,name:s.view.name,avatar:s.view.avatar},d);
      return true;
    }
    if (d.gl === "daak-pair-offer-v1" || d.gl === "daak-pair-ack-v1") {
      const own=this.privateIdentity?.id, id=s.view.remoteId;
      if (!own || !l.verified || !l.remotePair || !l.remotePairAuto || !this.saved(s,l) ||
          !this.canTrust(id,l.remoteHello?.pub,this.sessionMode(s)) || !isSecret(d.secret)) return true;
      if (d.gl === "daak-pair-offer-v1" && id < own) {
        // Only the deterministic authority can supply a credential. The ack
        // follows durable local storage; the sender can repair a lost ack.
        this.putPair(id,d.secret,true);
        this.sendExtension(s,{gl:"daak-pair-ack-v1",secret:d.secret});
      } else if (d.gl === "daak-pair-ack-v1" && own < id && l.pairOffered===d.secret &&
          this.pairs.get(id)?.secret===d.secret) this.putPair(id,d.secret,true);
      return true;
    }
    if (d.gl === "daak-ack-v1") {
      if(typeof d.id==="string")s.pendingMessages?.delete(d.id);
      return true;
    }
    if (d.gl === "daak-seen-v1") {
      if (!Array.isArray(d.ids)) return true;
      const ids=new Set(d.ids.slice(0,64));
      let changed=false;
      s.view.messages=s.view.messages.map(m=>{
        if(m.direction==="out" && !m.callEvent && !m.seen && ids.has(m.id)) { changed=true; return {...m,seen:true}; }
        return m;
      });
      if(changed) { this.persistHistory(); this.emit(); }
      return true;
    }
    if (d.gl.startsWith("daak-photo-")) { await this.receivePhoto(s,l,d); return true; }
    if (d.gl === "daak-profile-v1") {
      const name = cleanName(d.name);
      if (!name) return true;
      const avatar = validAvatar(d.avatar) ? d.avatar : undefined;
      s.view.profileName = name;
      s.view.avatar = avatar;
      s.view.historySupported = true;
      const c = this.contacts.find((c) => c.id === s.view.remoteId);
      s.view.name = c?.useProfileName ? name : c?.name ?? name;
      if (c && s.view.verified) {
        this.contacts = this.contacts.map((x) =>
          x.id === c.id ? { ...x, avatar, profileName: name, name: x.useProfileName ? name : x.name } : x,
        );
        try {
          localStorage.setItem(CONTACTS, JSON.stringify(this.contacts));
        } catch {
          this.storageError = "Could not save contact profile.";
        }
      }
      this.persistHistory();
      this.emit();
      return true;
    }
    if (!s.view.historySupported) return true;
    if (d.gl === "daak-typing-v1") {
      clearTimeout(s.typingTimer);
      s.view.typing = d.active === true;
      if (s.view.typing)
        s.typingTimer = setTimeout(() => {
          s.view.typing = false;
          this.emit();
        }, 3500);
    } else if (d.gl === "daak-message-v1") {
      const m = cleanMessage(d.message);
      if(m&&!m.image)this.sendExtension(s,{gl:"daak-ack-v1",id:m.id});
      if (m && !m.image && !s.view.messages.some((x) => x.id === m.id)) {
        s.view.messages = [
          ...s.view.messages,
          { ...m, seen: undefined, direction: "in" as const },
        ].slice(-400);
        s.view.typing = false;
        this.persistHistory();
        this.notifications.notify("message",s.view.id);
      }
    } else if (d.gl === "daak-history-request-v1") {
      if (
        typeof d.request === "string" &&
        /^[a-f0-9]{16,128}$/.test(d.request) &&
        !s.view.historyRequest
      ) {
        const request = d.request;
        s.view.historyRequest = request;
        setTimeout(() => {
          if (s.view.historyRequest === request) {
            s.view.historyRequest = undefined;
            this.emit();
          }
        }, 60000);
      }
    } else if (
      d.gl === "daak-history-part-v1" &&
      s.historyOutgoing &&
      d.request === s.historyOutgoing &&
      Array.isArray(d.messages)
    ) {
      const existing = new Map(s.view.messages.map((m) => [m.id, m]));
      for (const raw of d.messages.slice(0, 8)) {
        const m = cleanMessage(raw);
        if (m && !m.image && !existing.has(m.id))
          existing.set(m.id, {
            ...m,
            seen: undefined,
            direction: m.direction === "in" ? "out" : "in",
          });
      }
      s.view.messages = [...existing.values()]
        .sort((a, b) => a.at - b.at)
        .slice(-400);
      this.persistHistory();
    } else if (
      d.gl === "daak-history-end-v1" &&
      s.historyOutgoing &&
      d.request === s.historyOutgoing
    ) {
      s.historyOutgoing = undefined;
      s.view.historyStatus =
        d.allow === true
          ? d.complete === false
            ? "History transfer interrupted."
            : "History received."
          : "History request declined.";
    }
    this.emit();
    return true;
  }
  private async refreshRoute(s: Session, l: Link) {
    let route: Route = l.owner.local ? "local" : "unknown";
    try {
      if (
        l.owner.pc &&
        ["connected", "completed"].includes(l.owner.pc.iceConnectionState)
      ) {
        route = relayProtocol.selectedRoute(await l.owner.pc.getStats());
        if(route==="direct"&&l.owner.lan)route="local";
      }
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
    if (this.canInline(s,l) && file.size < INLINE_MAX && await this.sendPhoto(s,l,file)) return;
    if (s.link !== l) return;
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
    if (!s) return;
    if(action==="dismiss"){s.files.dismiss();return;}
    if(!l)return;
    if (action === "accept") await this.refreshRoute(s, l);
    if (s.link === l) s.files[action]();
  }
  private tick() {
    const now = performance.now();
    this.refreshNearby();
    this.pruneSlots();
    for (const s of this.live()) {
      const l = s.link;
      if (!l || s.view.state !== "connected") continue;
      if (!document.hidden && now - s.lastPong > 30000) {
        this.lost(s, "Peer stopped responding.");
        continue;
      }
      if (now - (s.lastPing ?? 0) < (document.hidden ? 10000 : 2500)) continue;
      s.lastPing = now;
      if(l.inlineSupported && s.view.historySupported && s.pendingMessages) {
        let burst=0;
        for(const [id,p] of s.pendingMessages) {
          if(Date.now()-p.last<5000)continue;
          if(p.attempts>=3){s.pendingMessages.delete(id);continue;}
          if(burst++>=20)break;
          if(this.sendExtension(s,{gl:"daak-message-v1",message:p.message})){p.attempts++;p.last=Date.now();}
        }
      }
      for (const [id, t] of s.pings) if (now - t > 5000) s.pings.delete(id);
      s.pings.set(++s.pingId, now);
      try {
        l.owner.send({ gl: "ping", id: s.pingId });
      } catch {
        this.lost(s, "Connection lost.");
        continue;
      }
      if (now - (s.lastStats ?? 0) >= 5000) { s.lastStats=now; void this.refreshRoute(s,l); }
    }
  }
  setNotifications(enabled:boolean){return this.notifications.setEnabled(enabled);}
  testNotification(){return this.notifications.test();}
  refreshNotifications(){this.notifications.refresh();}
  setNotificationConversation(id?:string){this.notifications.setVisibleSession(id);}
  private closePresence() {
    this.presenceGeneration++;
    this.lastPresenceAt=0;
    this.presenceRefreshPending=false;
    this.presenceTargets.clear();
    clearInterval(this.presenceTimer);
    this.presenceTimer = undefined;
    for (const close of this.probes.values()) close();
    this.probes.clear();
    for (const close of this.responders) close();
    this.responders.clear();
    const old = this.presencePeer;
    this.presencePeer = undefined;
    safeClose(() => old?.destroy());
    for (const c of this.contacts) this.presence[c.id] = this.find(c.id)?.view.state==="connected"?"online":"unknown";
    this.emit();
  }
  private respondPresence(raw: SignalConnection, own: Identity | undefined) {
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
        // A mutual-save assertion is only revealed to a requester who
        // proves possession of their own saved key on this exact channel.
        let mutual = false;
        let requester: string | undefined;
        if (typeof d.pub === "string" && typeof d.sig === "string" && d.auto === true) {
          try {
            requester = await identityProtocol.idFor(d.pub);
            mutual = raw.peer === "glp-" + requester.slice(4) &&
              (d.open === true ? this.canTrust(requester, d.pub) : this.canAuto(requester)) &&
              await identityProtocol.verifyPresence(d.pub, d.nonce as string, raw.peerConnection, d.sig);
          } catch { mutual = false; }
        }
        let avatar:string|undefined;
        if(typeof d.card==="string"&&d.card.length<=2048)try{
          const card=await parseContactCard(d.card);
          if(card.signed&&card.pub===own.pub&&card.name===this.profile.name)avatar=this.profile.avatar;
        }catch{/* invalid card */}
        if (!done) {
          raw.send({ gl: "presence-proof", pub: own.pub, sig, mutual, ...(avatar?{avatar}:{}) });
          if (mutual && requester) {
            this.presence[requester] = "online";
            // A restarted trusted peer may no longer possess its volatile
            // recovery key. Only an already authenticated mutual presence
            // probe explicitly declaring no live session can retire stale
            // recovery here. An unauthenticated dial cannot displace it.
            const stale = this.find(requester);
            if (d.fresh === true && stale?.view.state === "reconnecting" && !stale.link) {
              this.finish(stale,"Contact returned. Restoring conversation.","closed");
            }
            if (d.open !== true) this.maybeAuto(requester);
            this.emit();
          }
        }
      } catch {
        close();
      }
    });
    raw.on("error", close);
    raw.on("close", close);
  }
  private startPresence() {
    if (this.disposed) return;
    if (!this.presenceTimer) this.presenceTimer = setInterval(() => this.startPresence(), 15000);
    if ((!LAN_MODE && navigator.onLine === false)) return;
    if (this.profile.name) this.signal.warm();
    if(this.presencePeer?.destroyed)this.presencePeer=undefined;
    if(this.presencePeer?.disconnected&&!this.presencePeer.destroyed)try{this.presencePeer.reconnect();}catch{/* Nostr fallback remains available */}
    if (this.presencePeer || !this.peer?.open || this.signal.nostrOnly) {
      this.refreshPresence();
      return;
    }
    const own =
      this.identity.mode === "permanent" ? this.privateIdentity : undefined;
    const route = own ? "glp-" + own.id.slice(4) : "glp-check-" + randomHex();
    try {
      const p = this.signal.createPeer(route, this.options());
      this.presencePeer = p;
      p.on("open", () => {
        if (this.presencePeer === p) this.refreshPresence(true);
      });
      p.on("connection", raw => this.respondPresence(raw, own));
      p.on("disconnected", () => {
        if(this.presencePeer!==p||this.disposed)return;
        try{p.reconnect();}catch{/* Retry on next tick. */}
      });
      p.on("close",()=>{if(this.presencePeer===p){this.presencePeer=undefined;this.startPresence();}});
      p.on("error", (e) => {
        const error = e as { type?: string; message: string; peer?: string };
        if (error.type === "peer-unavailable") {
          const target = error.peer || error.message.match(/glp-[a-f0-9]{64}/)?.[0];
          if (target?.startsWith("glp-")) this.probes.get("gl2-" + target.slice(4))?.("offline");
        }
      });

    } catch {
      /* unknown */
    }
  }
  setPresenceVisible(value: boolean) {
    this.presenceChecking = value;
    if (value) this.refreshPresence(true);
    else {
      this.presenceGeneration++;
      for (const close of this.probes.values()) close();
      this.probes.clear();
    }
  }
  refreshPresence(force = false, target?: string) {
    if (target) this.presenceTargets.add(target);
    if (this.disposed || (!LAN_MODE && navigator.onLine === false) || (!this.presencePeer?.open && !this.signal.ready && ![...this.presenceTargets].some(id=>this.signal.pairAvailable(id))) || !this.presenceChecking) return;
    if(this.probes.size){
      if(force && !target) this.presenceRefreshPending=true;
      // Give a returning direct peer a slot ahead of cold lookups. Cancel
      // at most one stale probe, never another explicit-open intent.
      if(target && this.signal.pairAvailable(target)) {
        const stale = this.probes.get(target) ?? [...this.probes].find(([id]) =>
          !this.signal.pairAvailable(id) && !this.openIntents.has(id))?.[1];
        stale?.();
      }
      return;
    }
    const fullForce = this.presenceRefreshPending || (force && !target);
    this.presenceRefreshPending=false;
    const requested=new Set(this.presenceTargets);
    this.presenceTargets.clear();
    const scanAll=fullForce || (!target && Date.now()-this.lastPresenceAt>=presenceInterval());
    if(!scanAll && !requested.size)return;
    if(scanAll) this.lastPresenceAt=Date.now();
    const gen = ++this.presenceGeneration;
    const queue = this.contacts.filter(c => scanAll || requested.has(c.id))
      .sort((a,b)=>Number(requested.has(b.id))-Number(requested.has(a.id)));
    const pump = () => {
      if (gen !== this.presenceGeneration || !this.presenceChecking) return;
      // Merge event-driven work into an active scan, rather than waiting
      // for every unrelated offline contact to time out.
      for (const id of this.presenceTargets) {
        if (this.probes.has(id)) continue;
        this.presenceTargets.delete(id);
        const c=this.contacts.find(c=>c.id===id);
        if (!c) continue;
        const queued=queue.findIndex(c=>c.id===id);
        if (queued>=0) queue.splice(queued,1);
        requested.add(id);
        queue.unshift(c);
      }
      while (this.probes.size < 3 && queue.length) {
        const c = queue.shift()!;
        const session = this.find(c.id);
        if (session?.view.state === "reconnecting") continue; // Session-specific presence owns recovery.
        if (session?.view.state === "connected") {
          this.presence[c.id] = "online";
          continue;
        }
        if (this.signal.pairManaged(c.id)) {
          // Warm rooms replace the 15-second scans; infrequent compatibility
          // checks repair missed joins, lost credentials and older clients.
          if (!fullForce && !requested.has(c.id) &&
              Date.now()-(this.pairCheckedAt.get(c.id)??0)<(document.hidden?180000:90000)) continue;
          this.pairCheckedAt.set(c.id,Date.now());
        }
        if (!this.presence[c.id] || this.presence[c.id] === "unknown") this.presence[c.id] = "checking";
        let raw: SignalConnection | undefined, done = false;
        let timer: ReturnType<typeof setTimeout>;
        let attempt = 0;
        let transport: "nostr" | "peerjs" = "nostr";
        const finish = (state: Presence) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          this.probes.delete(c.id);
          safeClose(() => raw?.close());
          if (gen === this.presenceGeneration) {
            if (this.contacts.some(x => x.id === c.id))
              this.presence[c.id] = this.find(c.id)?.view.state === "connected" ? "online" : state;
            this.emit();
            pump();
          }
        };
        const bind = (connection: SignalConnection, token: number) => {
          if (done || token !== attempt || gen !== this.presenceGeneration) { connection.close(); return; }
          raw = connection;
          const nonce = identityProtocol.presenceNonce();
          let openedOnce=false, explicit=false;
          const opened = async () => {
            if(openedOnce||done||token!==attempt)return;
            openedOnce=true;
            try {
              const own = this.privateIdentity;
              explicit = this.openIntents.has(c.id) && this.canTrust(c.id,c.pub);
              const auto = !!own && (explicit || this.canAuto(c.id));
              const sig = auto && own ? await identityProtocol.presenceProof(own, nonce, connection.peerConnection) : undefined;
              if (!done && token === attempt) connection.send({ gl: "presence-challenge", nonce, ...(auto && own && sig ? { pub: own.pub, sig, auto: true, fresh: !this.find(c.id), ...(explicit ? {open:true} : {}) } : {}) });
            } catch { if (!done && token === attempt) finish("unknown"); }
          };
          connection.on("open", opened);
          if (connection.open) void opened();
          connection.on("data", async (d) => {
            if (done || token !== attempt) return;
            try {
              if (!packet(d) || d.gl !== "presence-proof" || d.pub !== c.pub) { finish("unknown"); return; }
              const verified = await identityProtocol.verifyPresence(c.pub, nonce, connection.peerConnection, d.sig);
              if (done || token !== attempt) return;
              if (verified && transport === "nostr") this.nostrProbeMissAt.delete(c.id);
              if (verified && d.mutual === true) this.maybeAuto(c.id, explicit);
              finish(verified ? "online" : "unknown");
            } catch { if (!done && token === attempt) finish("unknown"); }
          });
          connection.on("error", () => { if (token === attempt) failed("unknown"); });
          connection.on("close", () => { if (token === attempt) failed("unknown"); });
        };
        const startPeer = () => {
          const p = this.presencePeer;
          if (!p?.open || p.disconnected) { finish("unknown"); return; }
          transport = "peerjs";
          const token = ++attempt;
          clearTimeout(timer);
          safeClose(() => raw?.close());
          raw = undefined;
          timer = setTimeout(() => failed("unknown"), 6000);
          try { bind(p.connect("glp-" + c.id.slice(4), {label:PRESENCE_LABEL,reliable:true}),token); }
          catch { failed("unknown"); }
        };
        const failed = (state: Presence) => {
          if (done) return;
          if (transport === "nostr") {
            this.nostrProbeMissAt.set(c.id,Date.now());
            startPeer();
          } else finish(this.signal.enabled ? "unknown" : state);
        };
        this.probes.set(c.id, state => {
          if (!state) finish("unknown");
          else if (transport === "peerjs") failed(state);
        });
        const standbyReady = !!this.presencePeer?.open && !this.presencePeer.disconnected;
        const recentMiss = Date.now() - (this.nostrProbeMissAt.get(c.id) ?? 0) < (document.hidden ? 45000 : 30000);
        if (this.signal.enabled && (this.signal.pairAvailable(c.id) || (this.signal.ready && (!standbyReady || !recentMiss)))) {
          const token = ++attempt;
          timer = setTimeout(() => failed("unknown"), standbyReady ? 10000 : 20000);
          void this.signal.dial("glp-" + c.id.slice(4), PRESENCE_LABEL)
            .then(connection => bind(connection,token))
            .catch(() => { if (!done && token===attempt) failed("unknown"); });
        } else startPeer();
      }
      this.emit();
      if(!queue.length&&!this.probes.size&&(this.presenceRefreshPending||this.presenceTargets.size)){
        setTimeout(()=>{ if(gen===this.presenceGeneration) this.refreshPresence(this.presenceRefreshPending, this.presenceRefreshPending?undefined:[...this.presenceTargets][0]); },0);
      }
    };
    pump();
  }
  dispose() {
    if (this.disposed) return;
    this.voice.dispose();
    this.disposed = true;
    clearInterval(this.heartbeat);
    for (const s of this.sessions.values()) {
      // Best effort graceful page departure. Unlike End session this does
      // not pause trusted reconnection; abrupt closures use recovery instead.
      if (s.link?.open && s.view.state === "connected") {
        try { s.link.owner.send({ gl: "daak-away-v1" }); } catch { /* closed */ }
      }
      this.detach(s);s.files.dismiss();
    }
    this.sessions.clear();
    this.closePresence();
    for(const slot of [...this.slots.values()])this.destroySlot(slot);
    safeClose(() => this.bus?.close());
    document.removeEventListener("visibilitychange", this.foreground);
    window.removeEventListener("online", this.online);
    window.removeEventListener("offline",this.offline);
    this.listeners.clear();
  }
}
