import {
  useEffect,
  lazy,
  Suspense,
  memo,
  useRef,
  useState,
  type FormEvent,
  type CSSProperties,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clipboard,
  ContactRound,
  File,
  Image as ImageIcon,
  Info,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Moon,
  Wifi,
  WifiOff,
  X,
  Download,
  RefreshCw,
  LogOut,
  Copy,
  Trash2,
  LockKeyhole,
  Pencil,
  Share,
} from "lucide-react";
import { contactCardImage } from "./contact-share";
import { parseContactCard, shortId } from "./engine/contact-card";
import { getImage } from "./engine/local-data";
import { rasterImage } from "./engine/images";
const ProfileCrop = lazy(() => import("./ProfileCrop"));
const makeQr = async (url:string) => (await import("qrcode")).default.toDataURL(url,{width:320,margin:4,errorCorrectionLevel:"M",color:{dark:"#111D33",light:"#FFFFFF"}});
import { engine, useApp } from "./store";
import { identityProtocol } from "./engine/protocol";
import type { Contact, SessionView, FileView, Presence } from "./engine/types";
import type { CallView } from "./engine/voice";
import { IncomingRingtone } from "./ringtone";

type DialogKind =
  | "share"
  | "profile"
  | "delete"
  | "connect"
  | "settings"
  | "add"
  | "details"
  | null;
const stateLabels: Record<SessionView["state"], string> = {
  connecting: "Connecting…",
  verifying: "Verifying identity…",
  pending: "Waiting for approval",
  incoming: "Incoming request",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  closed: "Session ended",
  failed: "Connection failed",
};
const sessionLabel = (s: SessionView) => s.waitingForPeer ? "Waiting for peer" : stateLabels[s.state];
const time = (ms: number) =>
  new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(ms);
const size = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6
    ? `${(n / 1e6).toFixed(1)} MB`
    : n >= 1000
      ? `${(n / 1000).toFixed(1)} KB`
      : `${n} B`;
function Avatar({
  name,
  online = false,
  large = false,
  image,
}: {
  name: string;
  online?: boolean;
  large?: boolean;
  image?: string;
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase())
      .join("") || "?";
  const index = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
  return (
    <span
      className={`avatar avatar-${index} ${large ? "avatar-large" : ""}`}
      aria-hidden="true"
    >
      {image ? <img src={image} alt="" /> : initials}
      {online && <i />}
    </span>
  );
}
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
  className = "",
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Brand() {
  return (
    <div className="brand" aria-label="Daak — डाक">
      <span className="brand-mark">
        <img src={import.meta.env.BASE_URL + "favicon.svg"} alt="" />
      </span>
      <span className="brand-switch" aria-hidden="true"><span>daak<span className="wordmark-dot">.</span></span><span lang="hi">डाक<span className="wordmark-dot">.</span></span></span>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
  className = "",
  bare = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismiss = () => {
    if (closeTimer.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    ref.current?.classList.add("dialog-closing");
    closeTimer.current = setTimeout(onClose, 150);
  };
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      d?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`dialog ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
    >
      <div className="dialog-inner">
        <header className={bare ? "slab-dialog-header" : undefined}>
          <h2 className={bare ? "slab-screenreader" : undefined}>{title}</h2>
          <IconButton label="Close" onClick={dismiss}>
            <X size={19} />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
function FooterState({status,onRetry,lan=false}:{lan?:boolean;status:string;onRetry:()=>void}){
  return <div className="network-state"><span className="network-label">{status==="online"?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{status==="online"?(lan?"LAN online":"Online"):status==="starting"?"Connecting…":lan?"LAN offline":"Network offline"}</span></span><IconButton label="Force refresh connections" className="network-refresh" onClick={onRetry}><RefreshCw size={15}/></IconButton></div>;
}
// Calls follow the app, not the selected chat. Ringing is deliberately
// interruptive; an accepted call becomes a compact nonmodal control strip.
function VoiceCallButton({session}:{session:SessionView}) {
  const busy=useApp(s=>!!s.snapshot.call&&s.snapshot.call.phase!=="ended");
  const supported=session.voiceSupported===true;
  return <IconButton className="voice-header-call" label={!supported?"Voice calling unavailable":busy?"Voice call in progress":"Voice call"} disabled={!supported||busy} onClick={()=>engine.startVoiceCall(session.id)}><Phone size={20}/></IconButton>;
}
function VoiceCallPanel({call}:{call?:CallView}) {
  const audio = useRef<HTMLAudioElement>(null);
  const ring = useRef<HTMLDialogElement>(null);
  const [blocked,setBlocked]=useState(false);
  const [ringBlocked,setRingBlocked]=useState(false);
  const ringtone=useRef<IncomingRingtone|null>(null);
  useEffect(()=>{
    const r=new IncomingRingtone(setRingBlocked);ringtone.current=r;
    const unlock=()=>r.unlock(), stop=()=>r.stop();
    // First ordinary interaction unlocks sound before an incoming network event.
    window.addEventListener("pointerup",unlock,true);
    window.addEventListener("click",unlock,true);
    window.addEventListener("keydown",unlock,true);
    window.addEventListener("pagehide",stop);
    return()=>{
      window.removeEventListener("pointerup",unlock,true);
      window.removeEventListener("click",unlock,true);
      window.removeEventListener("keydown",unlock,true);
      window.removeEventListener("pagehide",stop);
      r.dispose();ringtone.current=null;
    };
  },[]);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const el=audio.current;
    if(!el)return;
    el.srcObject=call?.stream??null;
    setBlocked(false);
    let current=true;
    if(call?.stream)void el.play().catch(()=>{if(current)setBlocked(true);});
    return()=>{current=false;el.pause();el.srcObject=null;};
  },[call?.stream]);
  useEffect(()=>{
    if(call?.phase!=="incoming")return;
    const dialog=ring.current;dialog?.showModal();
    const r=ringtone.current;r?.start();
    return()=>{r?.stop();dialog?.close();};
  },[call?.id,call?.phase]);
  useEffect(()=>{
    if(!call?.startedAt||call.phase!=="connected")return;
    setNow(Date.now());const tick=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(tick);
  },[call?.startedAt,call?.phase]);
  const elapsed=call?.startedAt?Math.max(0,Math.floor((now-call.startedAt)/1000)):0;
  const duration=Math.floor(elapsed/60).toString().padStart(2,"0")+":"+(elapsed%60).toString().padStart(2,"0");
  const status=call?.status??(call?.phase==="preparing"?"Allow microphone access":call?.phase==="outgoing"?"Calling…":call?.phase==="connecting"?"Connecting audio…":call?.phase==="connected"?"Voice call":"Call ended");
  return <>
    <audio ref={audio} autoPlay aria-hidden="true" />
    {call?.phase==="incoming" ? <dialog ref={ring} className="voice-ring" aria-labelledby="voice-caller" onCancel={e=>{e.preventDefault();engine.declineVoiceCall();}}>
      <div className="voice-ring-main">
        <div className="voice-ring-avatar"><Avatar name={call.name} image={call.avatar} large/></div>
        <h2 id="voice-caller">{call.name}</h2>
        <p role="status">Incoming voice call</p>
        {ringBlocked&&<button type="button" className="text-button voice-ringtone-enable" onClick={()=>ringtone.current?.unlock()}><Volume2 size={16}/> Enable ringtone</button>}
      </div>
      <div className="voice-ring-actions">
        <button type="button" className="voice-decline" onClick={()=>engine.declineVoiceCall()}><PhoneOff size={21}/> Decline</button>
        <button type="button" className="voice-accept" onClick={()=>engine.acceptVoiceCall()}><Phone size={21}/> Accept</button>
      </div>
    </dialog> : call && <section className="voice-strip" role="region" aria-label="Voice call controls">
      <div className="voice-strip-main">
        <div className="voice-strip-avatar"><Avatar name={call.name} image={call.avatar}/></div>
        <div className="voice-strip-info">
          <strong>{call.name}</strong>
          <div className="voice-strip-status"><span role="status">{status}</span>{call.phase==="connected"&&<time aria-label="Call duration">{duration}</time>}</div>
        </div>
        {call.phase==="ended" ? <IconButton label="Dismiss call status" onClick={()=>engine.dismissVoiceCall()}><X size={20}/></IconButton> : <>
          {(call.phase==="outgoing"||call.phase==="connecting"||call.phase==="connected")&&<button type="button" className="voice-control" aria-label={call.muted?"Unmute microphone":"Mute microphone"} title={call.muted?"Unmute microphone":"Mute microphone"} aria-pressed={call.muted} onClick={()=>engine.muteVoiceCall()} disabled={call.phase!=="connected"}>{call.muted?<MicOff size={20}/>:<Mic size={20}/>}</button>}
          <button type="button" className="voice-control voice-hangup" title={call.phase==="connected"?"End call":"Cancel call"} aria-label={call.phase==="connected"?"End call":"Cancel call"} onClick={()=>engine.endVoiceCall()}><PhoneOff size={21}/></button>
        </>}
      </div>
      {blocked&&call.stream&&call.phase!=="ended"&&<button className="text-button voice-play" onClick={()=>void audio.current?.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true))}><Volume2 size={17}/> Enable audio</button>}
    </section>}
  </>;
}
function Composer({ session }: { session: SessionView }) {
  const draft = useApp((s) => s.drafts[session.id] || "");
  const update = useApp((s) => s.draft);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const gifRef = useRef<HTMLInputElement>(null);
  const allowed = session.state === "connected";
  const send = () => {
    const source = inputRef.current?.getBoundingClientRect();
    if (engine.sendMessage(session.id, draft)) {
      update(session.id, "");
      if (source && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        requestAnimationFrame(() => {
          const bubble = [
            ...document.querySelectorAll<HTMLElement>(
              ".message-row.out .message-bubble",
            ),
          ].at(-1);
          if (!bubble) return;
          const r = bubble.getBoundingClientRect();
          bubble.animate(
            [
              {
                transform: `translate(${source.left - r.left}px,${source.top - r.top}px) scale(${Math.min(1.6, source.width / r.width)},.85)`,
                transformOrigin: "top left",
                opacity: 0.45,
              },
              { transform: "none", opacity: 1 },
            ],
            { duration: 330, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
        });
    }
  };
  return (
    <div className="composer-area">
      {allowed && session.error && (
        <div role="status" className="error">
          {session.error}
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={inputRef}
          aria-label="Write a message"
          placeholder={
            allowed ? `Message ${session.name}…` : "Connect to send a message"
          }
          maxLength={2000}
          value={draft}
          disabled={!allowed}
          rows={2}
          onChange={(e) => {
            update(session.id, e.target.value);
            engine.typing(session.id, !!e.target.value.trim());
          }}
          onBlur={() => engine.typing(session.id, false)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="composer-toolbar">
          <div className="composer-actions">
            <IconButton
              label="Attach a file"
              disabled={!allowed || !session.files?.available}
              onClick={() => fileRef.current?.click()}
            >
              <Paperclip size={21} />
            </IconButton>
            <IconButton
              label="Choose an image"
              disabled={!allowed || !session.files?.available}
              onClick={() => imageRef.current?.click()}
            >
              <ImageIcon size={21} />
            </IconButton>
            <IconButton
              label="Choose a GIF"
              className="gif-button"
              disabled={!allowed || !session.files?.available}
              onClick={() => gifRef.current?.click()}
            >
              <span aria-hidden="true">GIF</span>
            </IconButton>
            <input
              hidden
              type="file"
              ref={fileRef}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void engine.offerFile(session.id, f);
                e.target.value = "";
              }}
            />
            <input
              hidden
              type="file"
              accept="image/*"
              ref={imageRef}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void engine.offerFile(session.id, f);
                e.target.value = "";
              }}
            />
            <input hidden type="file" accept="image/gif,.gif" ref={gifRef}
              onChange={(e) => {
                const f=e.target.files?.[0];
                if(f)void engine.offerFile(session.id,f);
                e.target.value="";
              }}
            />
          </div>
          <span className="char-count">
            {draft.length > 1800 ? `${draft.length}/2000` : ""}
          </span>
          <button
            type="submit"
            className="send"
            aria-label="Send message"
            title="Send message"
            disabled={!allowed || !draft.trim()}
          >
            <ArrowUp size={23} strokeWidth={2.4} />
          </button>
        </div>
      </form>
      <div className="composer-caption">
        <LockKeyhole size={12} /> History saved on this device
        {session.files?.available && (
          <span className="file-limit">
            {" "}
            · {size(session.files.max)} file limit
          </span>
        )}
      </div>
    </div>
  );
}
function TransferCard({
  session,
  view,
}: {
  session: SessionView;
  view: FileView;
}) {
  const t = view.state;
  if (!t) return null;
  const active = ["sending", "receiving", "offered", "incoming","preparing"].includes(
    t.phase,
  );
  const percent = t.size
    ? Math.min(100, Math.round((100 * t.bytes) / t.size))
    : t.phase === "complete"
      ? 100
      : 0;
  const download = () => {
    if (!t.blob) return;
    const url = URL.createObjectURL(t.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = t.name;
    a.rel = "noopener";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return (
    <div className="transfer-card">
      <div className="file-heading">
        <span className="file-icon">
          <File size={22} />
        </span>
        <div>
          <strong>{t.name}</strong>
          <small>
            {size(t.size)} ·{" "}
            {t.phase === "incoming"
              ? "Incoming file"
              : t.phase === "offered"
                ? "Waiting for acceptance"
                : t.phase==="preparing"?"Preparing storage":t.phase==="receiving"&&t.storage==="disk"?"Writing to disk":t.phase}
          </small>
        </div>
      </div>
      {["sending", "receiving", "complete"].includes(t.phase) && (
        <>
          <progress value={percent} max={100} />
          <small>
            {size(t.bytes)} of {size(t.size)} · {percent}%
            {active && t.rate > 0
              ? ` · ${size(t.rate)}/s` +
                (t.bytes < t.size
                  ? ` · ${Math.ceil((t.size - t.bytes) / t.rate)}s left`
                  : "")
              : ""}
          </small>
        </>
      )}
      {t.phase==="complete"&&t.blob&&<AcceptedPreview blob={t.blob}/>}
      {t.reason && <small>{t.reason}</small>}
      <div className="transfer-actions">
        {t.phase === "incoming" ? (
          <>
            <button
              className="primary"
              onClick={() => void engine.fileAction(session.id, "accept")}
            >
              Accept file
            </button>
            <button
              className="secondary"
              onClick={() => void engine.fileAction(session.id, "decline")}
            >
              Decline
            </button>
          </>
        ) : active ? (
          <button
            className="secondary"
            onClick={() => void engine.fileAction(session.id, "cancel")}
          >
            Cancel
          </button>
        ) : (
          <>
            {t.blob && (
              <button className="primary" onClick={download}>
                <Download size={15} /> Download
              </button>
            )}
            <button
              className="secondary"
              onClick={() => void engine.fileAction(session.id, "dismiss")}
            >
              Dismiss
            </button>
          </>
        )}
      </div>
    </div>
  );
}
function InlinePhoto({session,id,mime}:{session:string;id:string;mime:string}) {
  const [url,setUrl]=useState("");
  useEffect(()=>{let active=true,objectUrl="";void getImage(session,id).then(blob=>{if(active&&blob){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}}).catch(()=>{});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};},[session,id]);
  const gif=mime==="image/gif";
  return url?<a className="inline-photo-link" href={url} download={gif?"daak-animation.gif":"daak-photo"}><img className="inline-photo" src={url} alt={gif?"Shared GIF":"Shared photo"} loading="lazy"/></a>:<span>{gif?"GIF":"Photo"} unavailable on this device</span>;
}
const MessageTimeline=memo(function MessageTimeline({session}:{session:SessionView}){
  const lastOut=[...session.messages].reverse().find(m=>m.direction==="out"&&!m.callEvent);
  return <>{session.messages.map(m=>m.callEvent?
    <div className="call-timeline-event" key={m.id}>
      {m.callEvent==="started"?<Phone size={15} aria-hidden="true"/>:<PhoneOff size={15} aria-hidden="true"/>}
      <span>{m.text}</span><time dateTime={new Date(m.at).toISOString()}>{time(m.at)}</time>
    </div>:
    <div className={`message-row ${m.direction}`} key={m.id} data-read-id={m.direction==="in"?m.id:undefined}>
    <div className="message-group"><div className={`message-bubble ${m.image?"photo-bubble":""}`}>{m.image?<InlinePhoto session={session.id} id={m.id} mime={m.image.mime}/>:m.text}</div>
    <span className="message-time">{time(m.at)}{m.id===lastOut?.id&&m.seen&&<span className="seen-label">Seen</span>}</span></div>
  </div>)}</>;
},(a,b)=>a.session.id===b.session.id&&a.session.messages===b.session.messages);
function AcceptedPreview({blob}:{blob:Blob}){
  const [url,setUrl]=useState("");
  useEffect(()=>{let active=true,u="";void rasterImage(blob).then(b=>{if(active&&b){u=URL.createObjectURL(b);setUrl(u);}}).catch(()=>{});return()=>{active=false;if(u)URL.revokeObjectURL(u);};},[blob]);
  return url?<img className="inline-photo" src={url} alt="Received image" />:null;
}
function Chat({
  session,
  contact,
  onConnect,
  onDetails,
  onAdd,
  presence,
}: {
  session?: SessionView;
  contact?: Contact;
  presence?: Presence;
  onConnect: () => void;
  onDetails: () => void;
  onAdd: (pub: string) => void;
}) {
  const back = useApp((s) => s.back);
  const log = useRef<HTMLDivElement>(null);
  const [sticky, setSticky] = useState(true);
  useEffect(() => {
    setSticky(true);
  }, [session?.id]);
  useEffect(() => {
    if (sticky && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [
    session?.id,
    session?.messages.length,
    session?.files?.state?.phase,
    session?.historyRequest,
    session?.typing,
    sticky,
  ]);
  useEffect(()=>{
    const el=log.current;if(!el||!session||session.state!=="connected"||!session.historySupported)return;
    let timer:ReturnType<typeof setTimeout>;
    const visible=new Set<string>();
    const send=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!document.hidden&&document.hasFocus()&&!document.querySelector("dialog[open]"))engine.markSeen(session.id,[...visible]);},220);};
    const observer=new IntersectionObserver(entries=>{for(const entry of entries){const id=(entry.target as HTMLElement).dataset.readId;if(id){if(entry.isIntersecting)visible.add(id);else visible.delete(id);}}send();},{root:el,threshold:.55});
    el.querySelectorAll("[data-read-id]").forEach(e=>observer.observe(e));
    window.addEventListener("focus",send);document.addEventListener("visibilitychange",send);
    const watch=new MutationObserver(send);watch.observe(document.body,{subtree:true,attributes:true,attributeFilter:["open"],childList:true});
    return()=>{observer.disconnect();watch.disconnect();clearTimeout(timer);window.removeEventListener("focus",send);document.removeEventListener("visibilitychange",send);};
  },[session?.id,session?.state,session?.historySupported,session?.messages]);
  if (!session && !contact)
    return (
      <main className="conversation empty-chat">
        <div className="empty-center">
          <div className="empty-illustration">
            <img
              className="mascot"
              src={import.meta.env.BASE_URL + "favicon.svg"}
              alt=""
            />
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
          </div>
          <h1>Good to see you.</h1>
          <p>
            Start a conversation with someone you know.
            <br />
            Share a code or a private contact link to connect.
          </p>
          <button className="primary connect-cta" onClick={onConnect}>
            <Plus size={19} /> New connection
          </button>
          <span className="empty-note">
            <ShieldCheck size={15} /> No account required
          </span>
        </div>
      </main>
    );
  const name = session?.name ?? contact!.name;
  const status = (!session || ["closed", "failed"].includes(session.state)) && contact && presence === "offline"
    ? "Offline" : session ? sessionLabel(session) : "Not connected";
  const active = session?.state === "connected";
  return (
    <main className="conversation">
      <header className="chat-header">
        <IconButton
          label="Back to chats"
          onClick={back}
          className="mobile-back"
        >
          <ArrowLeft size={22} />
        </IconButton>
        <Avatar
          name={name}
          image={session?.avatar ?? contact?.avatar}
          online={active}
        />
        <div className="chat-title">
          <h1>{name}</h1>
          <div className="chat-subtitle">
            <span className={`status-dot ${active ? "active" : ""}`} />
            {status}
            {session?.verified && (
              <ShieldCheck size={14} aria-label="Verified identity" />
            )}
          </div>
        </div>
        {session&&active&&<VoiceCallButton session={session}/>}
        <IconButton label="Conversation details" onClick={onDetails}>
          <Info size={21} />
        </IconButton>
        {session &&
          [
            "connected",
            "reconnecting",
            "pending",
            "connecting",
            "verifying",
          ].includes(session.state) && (
            <IconButton
              label="End session"
              onClick={() => engine.disconnect(session.id)}
            >
              <LogOut size={20} />
            </IconButton>
          )}
      </header>
      <div
        className="message-log"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          setSticky(el.scrollHeight - el.scrollTop - el.clientHeight < 90);
        }}
      >
        {session?.state === "incoming" ? (
          <div className="chat-state request-slab floating-glass">
            <div className="request-glass">
              <div className="request-profile">
                <Avatar name={session.profileName||session.name} image={session.avatar} large/>
                <div className="request-name"><strong>{session.profileName||session.name}</strong>
                  <small>{session.verified?shortId(session.remoteId):session.remoteId.replace(/^vchat-/,"")}</small>
                </div>
                {session.verified&&<ShieldCheck size={18} aria-label="Verified permanent identity" className="request-verified"/>}
              </div>
              <MiniBrand/>
            </div>
            <div className="request-controls">
              <h2 className="slab-screenreader">Connection request</h2>
              <p className="request-prompt"><strong>{session.profileName || session.name}</strong> wants to connect.</p>
              <div className="button-row">
                <button className="primary" onClick={()=>engine.accept(session.id)}>Accept</button>
                <button className="secondary" onClick={()=>engine.decline(session.id)}>Decline</button>
              </div>
              {session.pub&&<button className="text-button" disabled={!!contact} onClick={()=>onAdd(session.pub!)}>
                {contact?"Saved to contacts":"Save to contacts"}
              </button>}
            </div>
          </div>
        ) : !session ||
          session.state === "closed" ||
          session.state === "failed" ? (
          <div className="chat-state">
            <MessageCircle size={35} />
            <h2>
              {session?.state === "failed"
                ? "Couldn’t connect"
                : session?.state === "closed"
                  ? "Conversation ended"
                  : "Start a conversation"}
            </h2>
            <p>
              {session?.error || "This contact needs to be online to connect."}
            </p>
            <button className="primary" onClick={onConnect}>
              <Link2 size={16} /> {session ? "Reconnect" : "Connect"}
            </button>
            {session?.archived && (
              <small>
                Temporary code is unverified. Reconnecting starts a new chat.
              </small>
            )}
          </div>
        ) : (
          <>
            <div className="session-notice">
              <LockKeyhole size={13} />
              {session.verified ? "Verified identity · " : ""}History is stored
              on this device
            </div>
            {session.state !== "connected" && (
              <div className="chat-state compact">
                {session.waitingForPeer ? <MessageCircle size={28} /> : <span className="spinner" />}
                <h2>{status}</h2>
                <p>
                  {session.error ||
                    (session.state === "verifying"
                      ? "Checking the other browser’s permanent identity."
                      : session.state === "connecting"
                        ? "Opening a secure connection to the other browser."
                        : session.state === "reconnecting"
                          ? "Restoring your existing conversation."
                          : "The other person must approve the connection.")}
                </p>
                <button
                  className="secondary"
                  onClick={() => engine.disconnect(session.id)}
                >
                  Cancel
                </button>
              </div>
            )}
            {session.state === "connected" &&
              !session.messages.length &&
              !session.files?.state && (
                <div className="chat-state compact">
                  <MessageCircle size={32} />
                  <h2>Say hello.</h2>
                  <p>Your conversation starts here.</p>
                </div>
              )}
          </>
        )}
        {session && <MessageTimeline session={session}/>}

        {session?.files?.state && (
          <TransferCard session={session} view={session.files} />
        )}
        {session?.historyRequest && session.state === "connected" && (
          <div className="history-card" role="status">
            <strong>{name} requests chat history</strong>
            <p>
              Share up to 400 text messages from this conversation? This sends copies
              to their device.{" "}
              {!session.verified && "This temporary identity is not verified."}
            </p>
            <div className="button-row">
              <button
                className="primary"
                onClick={() => engine.respondHistory(session.id, true)}
              >
                Share history
              </button>
              <button
                className="secondary"
                onClick={() => engine.respondHistory(session.id, false)}
              >
                Decline history
              </button>
            </div>
          </div>
        )}
        {session?.typing && active && (
          <div className="typing-indicator" role="status">
            <span>
              <i />
              <i />
              <i />
            </span>
            {name} is typing…
          </div>
        )}
        {session?.historyStatus && (
          <div className="session-notice" role="status">
            {session.historyStatus}
          </div>
        )}
      </div>
      {session &&
        [
          "connected",
          "reconnecting",
          "pending",
          "verifying",
          "connecting",
        ].includes(session.state) && <Composer session={session} />}
    </main>
  );
}

function IdentityCard({profile,qr,id,signed}:{profile:{name:string;avatar?:string};qr?:string;id?:string;signed?:boolean}){
  return <div className={`identity-card glass-slab ${qr!==undefined?"qr-side":""}`}>
    <div className="identity-card-head"><Avatar name={profile.name} image={profile.avatar} large/><div><strong>{profile.name}</strong>{id&&<small>{shortId(id)}</small>}</div><MiniBrand/></div>
    {qr!==undefined?<div className="qr-wrap">{qr?<img className="qr-reveal" alt="Your permanent contact QR code" src={qr}/>:<span className="spinner" role="status" aria-label="Preparing QR code"/>}</div>:<div className="slab-finish"><small>{signed?"Signed contact card":"Contact card"}</small></div>}
  </div>;
}
function ConnectDialog({
  onClose,
  onSelected,
  initialCode = "",
}: {
  onClose: () => void;
  onSelected: (id: string) => void;
  initialCode?: string;
}) {
  const identity = useApp((s) => s.snapshot.identity);
  const profile = useApp((s) => s.snapshot.profile);
  const [code, setCode] = useState(initialCode);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [link,setLink]=useState("");
  useEffect(()=>{
    let active=true;setQr("");setLink("");
    if(identity.pub)void engine.shareContactLink().then(async url=>{const image=await makeQr(url);if(active){setLink(url);setQr(image);}}).catch(()=>{if(active)setError("Unable to render QR code.");});
    return()=>{active=false;};
  },[identity.pub,profile.name]);
  async function switchMode(mode: "temporary" | "permanent") {
    setBusy(true);
    setError("");
    try {
      await engine.setMode(mode);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function connect(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const id = await engine.connect(code);
      onSelected(id);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy. Select and copy the text manually.");
    }
  }
  return (
    <Modal title="New connection" onClose={onClose}>
      <p className="dialog-copy">
        Connect directly with someone who has Daak or a compatible GHOSTLINK
        client open.
      </p>
      <div className="segmented">
        <button
          aria-pressed={identity.mode === "temporary"}
          disabled={busy}
          onClick={() => void switchMode("temporary")}
        >
          Temporary code
        </button>
        <button
          aria-pressed={identity.mode === "permanent"}
          disabled={busy}
          onClick={() => void switchMode("permanent")}
        >
          Permanent identity
        </button>
      </div>
      {identity.mode === "temporary" ? (
        <>
          <label className="field-label">Your temporary code</label>
          <div className="share-code">
            <strong>{identity.code}</strong>
            <IconButton
              label="Copy code"
              onClick={() => void copy(identity.code)}
            >
              {copied ? <Check /> : <Copy />}
            </IconButton>
          </div>
          <small className="field-help">
            Share this with someone you trust. It changes when the app reloads.
          </small>
          <form onSubmit={connect}>
            <label htmlFor="code" className="field-label">
              Their code
            </label>
            <input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. maple4821"
              required
              maxLength={11}
            />
            <button
              disabled={busy || !code.trim()}
              className="primary full"
              type="submit"
            >
              <Link2 size={17} /> Connect
            </button>
          </form>
        </>
      ) : (
        <>
          <IdentityCard profile={profile} qr={qr} />
          <p className="field-help">
            Your public contact link lets others save you as a contact. Your
            private key remains on this browser.
          </p>
          <button
            className="secondary full"
            disabled={!link}
            onClick={() => void copy(link)}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}{" "}
            {copied ? "Copied" : "Copy contact link"}
          </button>
          <small className="field-help">
            To start a permanent chat, select a saved contact from Contacts.
          </small>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {identity.error && <p className="field-help">{identity.error}</p>}
    </Modal>
  );
}
function AddDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: string;
  onClose: () => void;
  onSaved: (c: Contact) => void;
}) {
  const [pub, setPub] = useState(initial);
  const [name, setName] = useState("");
  const shared=pub.includes("#contact=");
  const [card,setCard]=useState<Awaited<ReturnType<typeof parseContactCard>>>();
  const known=useApp(s=>s.snapshot.contacts.find(c=>c.id===card?.id));
  const profileView=useApp(s=>s.snapshot.sessions.find(c=>c.remoteId===card?.id && c.verified));
  const [cardError,setCardError]=useState("");
  const [previewAvatar,setPreviewAvatar]=useState<string>();
  useEffect(()=>{let active=true;setCard(undefined);setCardError("");setPreviewAvatar(undefined);if(shared)void parseContactCard(pub).then(c=>{if(active){setCard(c);if(c.signed)void engine.previewContactCard(pub).then(a=>{if(active)setPreviewAvatar(a);}).catch(()=>{});}}).catch(e=>{if(active)setCardError(e.message);});return()=>{active=false;};},[pub,shared]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const c = await engine.addContact(pub, name);
      onSaved(c);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Save contact" onClose={onClose}>
      <p className="dialog-copy">
        Save a public contact link or key. When both people have saved each
        other and use permanent identity, Daak connects automatically.
      </p>
      <form onSubmit={submit}>
        <label className="field-label" htmlFor="pub">
          Contact link or public key
        </label>
        <textarea
          id="pub"
          rows={3}
          required
          maxLength={2048}
          value={pub}
          onChange={(e) => setPub(e.target.value)}
          placeholder="Paste a contact link…"
        />
        {shared ? (card ? <IdentityCard profile={{name:card.signed?card.name:profileView?.profileName||known?.profileName||card.name,avatar:profileView?.avatar||known?.avatar||previewAvatar}} id={card.id} signed={card.signed}/> : <p className={cardError?"error":"field-help"}>{cardError||"Checking contact card…"}</p>) : <>
          <label className="field-label" htmlFor="alias">Contact name</label>
          <input id="alias" value={name} onChange={e=>setName(e.target.value)} placeholder="Name" maxLength={48} required/>
        </>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary full" disabled={busy || (shared && !card)} type="submit">
          Save contact
        </button>
      </form>
    </Modal>
  );
}
function SettingsDialog({ onClose }: { onClose: () => void }) {
  const theme = useApp((s) => s.theme),
    toggle = useApp((s) => s.toggleTheme);
  const notice=useApp(s=>s.snapshot.notifications);
  const notifications=notice.enabled;
  const [noticeBusy,setNoticeBusy]=useState(false);
  const [noticeResult,setNoticeResult]=useState("");
  useEffect(()=>{
    const refresh=()=>engine.refreshNotifications();
    refresh();
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    let status:PermissionStatus|undefined,disposed=false;
    void navigator.permissions?.query({name:"notifications"}).then(p=>{
      if(!disposed){status=p;p.addEventListener("change",refresh);}
    }).catch(()=>{});
    return()=>{disposed=true;window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);status?.removeEventListener("change",refresh);};
  },[]);
  const [error, setError] = useState("");
  const [receipts,setReceipts]=useState(()=>localStorage.getItem("daak.readReceipts")!=="0");
  const [turn, setTurn] = useState(false);
  const [username, setUsername] = useState("");
  const [credential, setCredential] = useState("");
  const [region, setRegion] = useState("global");
  async function notificationChange() {
    setNoticeBusy(true);setNoticeResult("");
    try {
      await engine.setNotifications(!notifications);
    } catch (e) {
      setNoticeResult((e as Error).message);
    }finally{setNoticeBusy(false);}
  }
  async function testNotice(){
    setNoticeBusy(true);setNoticeResult("");
    try{await engine.testNotification();setNoticeResult("Test notification sent.");}
    catch(e){setNoticeResult((e as Error).message);}
    finally{setNoticeBusy(false);}
  }
  const noticeStatus=notice.permission==="unavailable"?"Unavailable in this browser":
    notice.permission==="denied"?"Blocked in browser settings":
    !notifications?"Off · enable calls and messages":
    notice.permission==="granted"?"Allowed · only while Daak can run":"Browser permission required";
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="settings-group">
        <h3>Appearance</h3>
        <button className="setting-row" onClick={toggle}>
          {theme === "dark" ? <Moon size={20} /> : <Sun size={20} />}
          <span>
            Theme<small>{theme === "dark" ? "Dark" : "Light"}</small>
          </span>
          <ChevronRight size={17} />
        </button>
        <h3>Privacy & notifications</h3>
        <button
          className="setting-row"
          disabled={noticeBusy}
          onClick={() => void notificationChange()}
        >
          <MessageCircle size={20} />
          <span>
            Private notifications<small>{noticeStatus}</small>
          </span>
          <span
            role="switch"
            aria-checked={notifications}
            className={`switch ${notifications ? "on" : ""}`}
            aria-label="Private notifications"
          />
        </button>
        {notifications && <button className="setting-row" disabled={noticeBusy} onClick={()=>void testNotice()}><MessageCircle size={19}/><span>Test notification<small>Check this device’s notification settings</small></span><ChevronRight size={17}/></button>}
        {(noticeResult||notice.error)&&<p className="notice-feedback" role="status">{noticeResult||notice.error}</p>}

        <button className="setting-row" onClick={()=>{try{engine.setReadReceipts(!receipts);setReceipts(!receipts);}catch{setError("Could not save preference.");}}}><MessageCircle size={20}/><span>Read receipts<small>Show Seen when you view a message</small></span><span role="switch" aria-label="Read receipts" aria-checked={receipts} className={`switch ${receipts?"on":""}`}/></button>
        <div className="setting-row">
          <LockKeyhole size={20} />
          <span>
            Chat history
            <small>Saved locally; sharing requires permission</small>
          </span>
        </div>
        <h3>Network</h3>
        <button className="setting-row" onClick={() => setTurn(!turn)}>
          <Wifi size={20} />
          <span>
            Advanced relay settings
            <small>Optional private TURN credentials</small>
          </span>
          <ChevronRight size={17} />
        </button>
        {turn && (
          <form
            className="turn-form"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                engine.setTurn(username, credential, region);
                setUsername("");
                setCredential("");
                setError("Relay settings applied for this tab.");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <label className="field-label" htmlFor="turn-user">
              TURN username
            </label>
            <input
              id="turn-user"
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <label className="field-label" htmlFor="turn-credential">
              Credential
            </label>
            <input
              id="turn-credential"
              type="password"
              value={credential}
              onChange={(e) => setCredential(e.target.value)}
              autoComplete="off"
              required
            />
            <label className="field-label" htmlFor="turn-region">
              Region
            </label>
            <select
              id="turn-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              <option value="global">Global</option>
              <option value="standard">Standard</option>
            </select>
            <button type="submit" className="primary full">
              Apply for this tab
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                try {
                  engine.clearTurn();
                  setError("Relay settings cleared.");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Clear relay configuration
            </button>
          </form>
        )}
        <h3>About Daak</h3>
        <div className="about">
          <Brand />
          <p>
            Created by{" "}
            <a href="https://github.com/vsx-d" target="_blank" rel="noreferrer">
              vsx
            </a>.
          </p>
          <p>
            Development build · GHOSTLINK-inspired protocol. No independent
            security audit.
          </p>
          <a
            href="https://github.com/vsx-d/daak"
            target="_blank"
            rel="noreferrer"
          >
            Source repository <ArrowUpRight size={13} />
          </a>
        </div>
        {error && (
          <p role="status" className="field-help">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
function DetailsDialog({
  session,
  contact,
  onClose,
  onAdd,
  onRemove,
  onDelete,
}: {
  session?: SessionView;
  contact?: Contact;
  onClose: () => void;
  onAdd: (pub: string) => void;
  onRemove: () => void;
  onDelete: () => void;
}) {
  const name = session?.name || contact?.name || "Contact";
  return (
    <Modal title="Conversation details" onClose={onClose}>
      <div className="profile">
        <Avatar
          name={name}
          image={session?.avatar ?? contact?.avatar}
          large
          online={session?.state === "connected"}
        />
        <h2>{name}</h2>
        <p>{session ? sessionLabel(session) : "Saved contact"}</p>
        {(session?.profileName ?? contact?.profileName) &&
          (session?.profileName ?? contact?.profileName) !== name && (
            <small>
              Username: {session?.profileName ?? contact?.profileName}
            </small>
          )}
      </div>
      <div className="detail-list">
        <div>
          <span>Identity</span>
          <strong>
            {session?.verified
              ? "Verified permanent key"
              : contact
                ? "Saved public key"
                : "Temporary / unverified"}
          </strong>
        </div>
        <div>
          <span>Connection route</span>
          <strong>
            {session?.route === "direct"
              ? "Direct"
              : session?.route === "relay"
                ? "Relayed"
                : session?.route === "local"
                  ? "Same browser"
                  : "Unknown"}
          </strong>
        </div>
        <div>
          <span>Round-trip time</span>
          <strong>
            {session?.rtt === undefined ? "—" : `${session.rtt} ms`}
          </strong>
        </div>
        <div>
          <span>Chat history</span>
          <strong>On this device</strong>
        </div>
        {session?.files?.budget?.restricted && (
          <div>
            <span>Relay allowance left</span>
            <strong>{size(session.files.budget.remaining)}</strong>
          </div>
        )}
      </div>
      {session?.state === "connected" && (
        <button
          className="primary full"
          disabled={
            !session.historySupported ||
            session.historyStatus === "Waiting for permission…"
          }
          onClick={() => {
            engine.requestHistory(session.id);
            onClose();
          }}
        >
          Request chat history
        </button>
      )}
      {session && (
        <button className="danger full" onClick={onDelete}>
          <Trash2 size={16} /> Delete session
        </button>
      )}
      {session?.pub && !contact && (
        <button className="secondary full" onClick={() => onAdd(session.pub!)}>
          <ContactRound size={16} /> Save contact
        </button>
      )}
      {contact && (
        <button className="secondary full" onClick={() => {
          engine.setAutoConnect(contact.id, contact.autoConnect === false);
        }}>
          {contact.autoConnect === false ? "Enable automatic connection" : "Disable automatic connection"}
        </button>
      )}
      {contact && (
        <button className="danger full" onClick={onRemove}>
          <Trash2 size={16} /> Remove saved contact
        </button>
      )}
    </Modal>
  );
}

function Onboarding({
  launching,
  onLaunch,
  onFinish,
}: {
  launching: boolean;
  onLaunch: (name: string, animate: boolean) => void;
  onFinish: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [motion, setMotion] = useState<CSSProperties>({});
  const mark = useRef<HTMLImageElement>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  useEffect(() => {
    if (!launching) return;
    const timer = setTimeout(() => onFinishRef.current(), 1000);
    return () => clearTimeout(timer);
  }, [launching]);
  const start = (e: FormEvent) => {
    e.preventDefault();
    if (launching || !name.trim()) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rect = mark.current?.getBoundingClientRect();
    if (rect && !reduced) {
      const w = rect.width;
      setMotion({
        left: rect.left,
        top: rect.top,
        width: w,
        height: rect.height,
        "--launch-x": `${innerWidth / 2 - (rect.left + w * 0.65)}px`,
        "--launch-y": `${innerHeight / 2 - (rect.top + rect.height * 0.55)}px`,
        "--launch-scale": (Math.max(innerWidth, innerHeight) * 3) / w,
      } as CSSProperties);
    }
    try {
      onLaunch(name, !!rect && !reduced);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div
      className={`onboarding-overlay ${launching ? "is-launching" : ""}`}
      onAnimationEnd={(e) => {
        if (
          launching &&
          e.target === e.currentTarget &&
          e.animationName === "launch-reveal"
        )
          onFinish();
      }}
    >
      <form className="onboarding-card" onSubmit={start} inert={launching}>
        <img
          ref={mark}
          className="onboarding-mark"
          src={import.meta.env.BASE_URL + "favicon.svg"}
          alt="Daak"
        />
        <h1>Welcome to Daak.</h1>
        <p>Choose the name people will see when you connect.</p>
        <label className="field-label" htmlFor="welcome-name">
          Username
        </label>
        <input
          autoFocus
          id="welcome-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={48}
          required
          placeholder="Your name"
          autoComplete="nickname"
        />
        <button
          className="primary full fluid-button"
          type="submit"
          disabled={!name.trim() || launching}
        >
          Start chatting <ArrowUpRight size={18} />
        </button>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <small>
          No account required. Your profile stays on this device until you
          connect.
        </small>
      </form>
      {launching && (
        <img
          className="launch-mark"
          src={import.meta.env.BASE_URL + "favicon.svg"}
          style={motion}
          alt=""
          aria-hidden="true"
        />
      )}
    </div>
  );
}
function MiniBrand() {
  return <span className="mini-brand"><img src={import.meta.env.BASE_URL+"favicon.svg"} alt=""/><span>daak<span className="wordmark-dot">.</span></span></span>;
}

function ProfileDialog({onClose,qrSide,onFaceChange}:{onClose:()=>void;qrSide:boolean;onFaceChange:(qr:boolean)=>void}){
  const profileName=useApp(s=>s.snapshot.profile.name);
  const avatar=useApp(s=>s.snapshot.profile.avatar);
  const profile={name:profileName,avatar};
  const permanent=useApp(s=>s.snapshot.identity.mode==="permanent");
  const active=useApp(s=>s.snapshot.sessions.some(s=>!["closed","failed"].includes(s.state)));
  const [publicId,setPublicId]=useState("");
  const [name,setName]=useState(profile.name),[editing,setEditing]=useState(false),[error,setError]=useState(""),[file,setFile]=useState<File>();
  const [qr,setQr]=useState(""),[link,setLink]=useState(""),[shareFile,setShareFile]=useState<File>(),[shareMenu,setShareMenu]=useState(false),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false);
  const [heights,setHeights]=useState({front:186,back:392});
  const swipeRef=useRef<HTMLDivElement>(null),trackRef=useRef<HTMLDivElement>(null);
  const dragFrame=useRef(0),dragOffset=useRef(0);
  const drag=useRef<{x:number;y:number;at:number;active:boolean}|null>(null);
  const photoInput=useRef<HTMLInputElement>(null),nameInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let cancelled=false;
    setLink("");setQr("");setShareFile(undefined);
    void (async()=>{
      try{
        const url=await engine.shareContactLink();
        const pub=new URLSearchParams(new URL(url).hash.slice(1)).get("contact");
        if(pub&&!cancelled)setPublicId(await identityProtocol.idFor(pub));
        const image=await makeQr(url);
        if(cancelled)return;
        setLink(url);setQr(image);
        const card=await contactCardImage(profile.name,profile.avatar,image);
        if(!cancelled)setShareFile(card);
      }catch(e){if(!cancelled)setError((e as Error).message||"Could not prepare the contact card.");}
    })();
    return()=>{cancelled=true;};
  },[profile.name,profile.avatar,attempt]);
  useEffect(()=>{
    const el=swipeRef.current;if(!el)return;
    const front=el.querySelector<HTMLElement>(".identity-front"),back=el.querySelector<HTMLElement>(".identity-reverse");
    if(!front||!back)return;
    const measure=()=>{
      const frontHeight=front.offsetHeight,backHeight=back.offsetHeight;
      setHeights(old=>old.front===frontHeight&&old.back===backHeight?old:{front:frontHeight,back:backHeight});
    };
    const observer=new ResizeObserver(measure);observer.observe(front);observer.observe(back);measure();
    return()=>{observer.disconnect();cancelAnimationFrame(dragFrame.current);};
  },[]);
  useEffect(()=>{if(editing){nameInput.current?.focus();nameInput.current?.select();}},[editing]);
  useEffect(()=>{setShareMenu(false);setError("");},[qrSide]);
  function saveName(){
    try{engine.setProfile(name,profile.avatar);setEditing(false);setError("");}catch(e){setError((e as Error).message);}
  }
  function resetDrag(value:boolean){
    cancelAnimationFrame(dragFrame.current);dragFrame.current=0;dragOffset.current=0;
    const el=trackRef.current;
    if(el){el.classList.remove("dragging");el.style.transform=value?"translateX(-50%)":"translateX(0%)";}
  }
  function face(value:boolean){
    if(editing||file)return;
    resetDrag(value);
    if(value!==qrSide)onFaceChange(value);
  }
  function move(e:ReactPointerEvent<HTMLDivElement>){
    const d=drag.current;if(!d)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.active){
      if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){drag.current=null;return;}
      if(Math.abs(dx)<10||Math.abs(dx)<Math.abs(dy))return;
      d.active=true;e.currentTarget.setPointerCapture(e.pointerId);
      trackRef.current?.classList.add("dragging");
    }
    const width=e.currentTarget.clientWidth;
    dragOffset.current=qrSide?Math.max(0,Math.min(width,dx)):Math.min(0,Math.max(-width,dx));
    if(!dragFrame.current)dragFrame.current=requestAnimationFrame(()=>{
      dragFrame.current=0;
      if(trackRef.current)trackRef.current.style.transform=`translateX(calc(${qrSide?"-50%":"0%"} + ${dragOffset.current}px))`;
    });
  }
  function end(e:ReactPointerEvent<HTMLDivElement>,cancel=false){
    const d=drag.current;drag.current=null;
    if(!cancel&&d?.active){
      const dx=e.clientX-d.x;
      if((Math.abs(dx)>Math.min(90,e.currentTarget.clientWidth*.23)||(Math.abs(dx)>25&&Math.abs(dx)/(performance.now()-d.at)>.45))&&(qrSide?dx>0:dx<0)){face(!qrSide);return;}
    }
    resetDrag(qrSide);
  }
  async function share(){
    if(!link||!shareFile)return;
    const data={title:profile.name+" on Daak",text:"Connect with me on Daak",url:link,files:[shareFile]};
    try{
      if(navigator.share&&navigator.canShare?.(data)){await navigator.share(data);return;}
    }catch(e){if((e as Error).name==="AbortError")return;}
    setShareMenu(true);
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);setError("Contact link copied.");}catch{setError("Could not copy the link.");}
  }
  function download(){
    if(!shareFile)return;
    const url=URL.createObjectURL(shareFile),a=document.createElement("a");a.href=url;a.download=shareFile.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  const profileHeader=(editable:boolean)=><div className="identity-deck-head">
    <span className="slab-avatar"><Avatar name={profile.name} image={profile.avatar} large/>{editable&&<IconButton className="slab-pencil" label="Edit profile picture" onClick={()=>photoInput.current?.click()}><Pencil size={13}/></IconButton>}</span>
    <div className="identity-deck-name">{editable&&editing?<form className="inline-name-form" onSubmit={e=>{e.preventDefault();saveName();}}><input ref={nameInput} aria-label="Edit username" value={name} maxLength={48} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setEditing(false);setName(profile.name);}}} required/><IconButton label="Save username" onClick={saveName}><Check size={18}/></IconButton></form>:<strong>{profile.name}{editable&&<IconButton className="name-pencil" label="Edit username on card" onClick={()=>{setName(profile.name);setEditing(true);}}><Pencil size={14}/></IconButton>}</strong>}{publicId&&<small className="identity-short-id">{shortId(publicId)}</small>}</div>
  </div>;
  return <Modal title="My identity" onClose={onClose} className="identity-float floating-glass" bare>
    <div className="identity-preview identity-deck">
      <div className="identity-tools">
        {qrSide&&<IconButton label="Back to identity" onClick={()=>face(false)}><ArrowLeft size={20}/></IconButton>}
        <IconButton label="Share contact card" disabled={!shareFile} onClick={()=>void share()}><Share size={19}/></IconButton>
      </div>
      <div ref={swipeRef} className="identity-swipe" style={{height:qrSide?heights.back:heights.front}} onPointerDown={e=>{if(editing||file||e.button!==0||(e.target as HTMLElement).closest("button,input,form"))return;drag.current={x:e.clientX,y:e.clientY,at:performance.now(),active:false};}} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>{if(e.target===e.currentTarget&&drag.current){drag.current=null;resetDrag(qrSide);}}}>
        <div ref={trackRef} className="identity-track" style={{transform:qrSide?"translateX(-50%)":"translateX(0%)"}}>
          <div className="identity-face identity-front" inert={qrSide} aria-hidden={qrSide}>
            {profileHeader(true)}
            <div className="identity-front-brand"><MiniBrand/></div>
            {profile.avatar&&<button type="button" className="text-button remove-card-photo" onClick={()=>{try{engine.setProfile(profile.name);setError("");}catch(e){setError((e as Error).message);}}}>Remove photo</button>}
          </div>
          <div className="identity-face identity-reverse" inert={!qrSide} aria-hidden={!qrSide}>
            {profileHeader(false)}
            <div className="qr-wrap">{qr?<img alt="Your permanent contact QR code" draggable={false} src={qr}/>:<span className="spinner" role="status" aria-label="Preparing QR code"/>}</div>
            <MiniBrand/>
          </div>
        </div>
      </div>
      <input ref={photoInput} className="visually-hidden-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={e=>{setFile(e.target.files?.[0]);e.target.value="";}}/>
      {file&&<div className="slab-extra"><Suspense fallback={<p>Opening image…</p>}><ProfileCrop file={file} onCancel={()=>setFile(undefined)} onApply={image=>{try{engine.setProfile(profile.name,image);setFile(undefined);setError("");}catch(e){setError((e as Error).message);}}}/></Suspense></div>}
      <div className="identity-control-strip"><div className="card-pagination"><button type="button" disabled={editing||!!file} aria-pressed={!qrSide} onClick={()=>face(false)}>Identity</button><button type="button" disabled={editing||!!file} aria-pressed={qrSide} onClick={()=>face(true)}>QR code</button></div>
      {qrSide&&!permanent&&<button className="card-online text-button" disabled={busy||active||!link} title={active?"End temporary chats before making your permanent identity reachable.":"Go online with this permanent identity to receive connections."} onClick={async()=>{setBusy(true);try{await engine.setMode("permanent");}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?"Switching…":"Use permanent identity"}</button>}
      {shareMenu&&<div className="slab-extra share-fallback"><p>Share both the link and card image using your preferred app.</p><div className="button-row"><button className="secondary" onClick={()=>void copy()}><Copy size={15}/> Copy contact link</button><button className="secondary" onClick={download}><Download size={15}/> Save card image</button></div>{navigator.share&&<button className="text-button" onClick={()=>void navigator.share({title:profile.name+" on Daak",url:link}).catch(()=>{})}>Share link only</button>}<button className="text-button" onClick={()=>setShareMenu(false)}>Done</button></div>}
      {error&&<p role="status" className="slab-status">{error}{!qr&&<button className="text-button" onClick={()=>setAttempt(i=>i+1)}>Try again</button>}</p>}
      </div>
    </div>
  </Modal>;
}

export function App() {
  const snap = useApp((s) => s.snapshot),
    selected = useApp((s) => s.selected),
    view = useApp((s) => s.view),
    select = useApp((s) => s.select),
    setView = useApp((s) => s.setView),
    theme = useApp((s) => s.theme),
    mobileChat = useApp((s) => s.mobileChat);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [importValue, setImportValue] = useState("");
  const [initialCode, setInitialCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const [launching, setLaunching] = useState(false);
  type Route = {view:typeof view; selected:string|null; mobileChat:boolean; dialog:DialogKind; importValue:string; initialCode:string; removePending:boolean};
  const route:Route={view,selected,mobileChat,dialog,importValue:dialog==="add"?importValue:"",initialCode:dialog==="connect"?initialCode:"",removePending};
  const routeKey=JSON.stringify(route);
  const lastRoute=useRef<Route|null>(null);
  const restoring=useRef(false);
  useEffect(()=>{
    const state=history.state;
    const home:Route={view:"chats",selected:null,mobileChat:false,dialog:null,importValue:"",initialCode:"",removePending:false};
    // A reload starts on the list, preserving external contact links.
    history.replaceState({...state,daakRoute:home,daakTrail:[]},"");
    lastRoute.current=home;
    const pop=(e:PopStateEvent)=>{
      const r=e.state?.daakRoute as Route|undefined;
      if(!r)return;
      // The face selector may replace a QR entry with its front. Skip a duplicate
      // front entry rather than making the hardware Back button do nothing.
      if(r.dialog==="profile"&&lastRoute.current?.dialog==="profile"&&r.selected===lastRoute.current.selected){history.back();return;}
      restoring.current=true;lastRoute.current=r;
      useApp.setState({view:r.view,selected:r.selected,mobileChat:r.mobileChat});
      setDialog(r.dialog);setImportValue(r.importValue);setInitialCode(r.initialCode);setRemovePending(r.removePending);
    };
    window.addEventListener("popstate",pop);
    return()=>window.removeEventListener("popstate",pop);
  },[]);
  useEffect(()=>{
    const previous=lastRoute.current;
    if(!previous||JSON.stringify(previous)===routeKey){restoring.current=false;return;}
    if(restoring.current){restoring.current=false;return;}
    const trail=(history.state?.daakTrail??[]) as Route[];
    const same=(a:Route,b:Route)=>a.view===b.view&&a.selected===b.selected&&a.mobileChat===b.mobileChat&&a.dialog===b.dialog&&a.removePending===b.removePending;
    const closes=!!(previous.dialog||previous.removePending)&&!route.dialog&&!route.removePending;
    const backToList=!route.dialog&&!route.removePending&&!route.mobileChat;
    const matches=(r:Route)=>same(r,route)||(backToList&&!r.dialog&&!r.removePending&&!r.mobileChat&&r.view===route.view);
    lastRoute.current=route;
    const twoFaces=(previous.dialog==="profile"||previous.dialog==="share")&&(route.dialog==="profile"||route.dialog==="share");
    if(twoFaces){
      const parent=trail.at(-1);
      if(route.dialog==="share"&&previous.dialog==="profile"&&parent?.dialog!=="profile")
        history.pushState({daakRoute:route,daakTrail:[...trail,previous]},"",location.pathname+location.search);
      else history.replaceState({daakRoute:route,daakTrail:trail},"",location.pathname+location.search);
      return;
    }
    // Closing a two-sided card skips its other face; Back still traverses each face.
    const returnIndex=closes ? trail.map(matches).lastIndexOf(true) : (trail.length&&matches(trail[trail.length-1])?trail.length-1:-1);
    if(returnIndex>=0){history.go(returnIndex-trail.length);return;}
    const replaced=closes&&route.mobileChat&&(route.selected!==previous.selected||!previous.mobileChat);
    if(replaced)history.replaceState({daakRoute:route,daakTrail:trail},"",location.pathname+location.search);
    else history.pushState({daakRoute:route,daakTrail:[...trail,previous]},"",location.pathname+location.search);
  },[routeKey]);
  useEffect(()=>{
    const open=(id:unknown)=>{
      if(typeof id==="string"&&useApp.getState().snapshot.sessions.some(s=>s.id===id)){
        setDialog(null);useApp.getState().setView("chats");useApp.getState().select(id);
      }
    };
    const handler=(e:MessageEvent)=>{if(e.data?.type==="daak-notification")open(e.data.session);};
    const local=(e:Event)=>open((e as CustomEvent).detail?.session);
    navigator.serviceWorker?.addEventListener("message",handler);
    window.addEventListener("daak-notification-open",local);
    return()=>{navigator.serviceWorker?.removeEventListener("message",handler);window.removeEventListener("daak-notification-open",local);};
  },[]);
  // A notification tapped after a tab was closed can open its archived chat.
  // The fragment contains only the local session ID, never a key or message.
  useEffect(()=>{
    if(!location.hash.startsWith("#chat=")||!snap.sessions.length)return;
    let id:string;
    try{id=decodeURIComponent(location.hash.slice(6));}catch{return;}
    if(snap.sessions.some(s=>s.id===id)){
      setDialog(null);useApp.getState().setView("chats");useApp.getState().select(id);
      history.replaceState(history.state,"",location.pathname+location.search);
    }
  },[snap.sessions.length]);


  const session =
    snap.sessions.find((s) => s.id === selected) ??
    snap.sessions.find((s) => s.remoteId === selected);
  useEffect(()=>{
    const small=window.matchMedia("(max-width: 680px)");
    const sync=()=>engine.setNotificationConversation(!dialog&&!removePending&&(!small.matches||mobileChat)&&session?.state==="connected"?session.id:undefined);
    sync();small.addEventListener("change",sync);
    return()=>{small.removeEventListener("change",sync);engine.setNotificationConversation();};
  },[session?.id,session?.state,mobileChat,dialog,removePending]);
  const contact = snap.contacts.find(
    (c) => c.id === selected || c.id === session?.remoteId,
  );
  const activeCount = snap.sessions.filter(
    (s) => !["closed", "failed"].includes(s.state),
  ).length;
  const incomingRequest = snap.sessions.find(
    (s) => s.state === "incoming" && (s.id !== session?.id || !mobileChat),
  );
  const historyNotice = snap.sessions.find(
    (s) => s.historyRequest && s.id !== session?.id,
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#191b21" : "#0056ff");
  }, [theme]);
  useEffect(() => {
    engine.setPresenceVisible(true);
    return () => engine.setPresenceVisible(false);
  }, []);
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.pageHidden = String(document.hidden);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () =>
      document.removeEventListener("visibilitychange", syncVisibility);
  }, []);
  useEffect(() => {
    const read = () => {
      if (location.hash.startsWith("#contact=")) {
        setImportValue(location.hash);
        setDialog("add");
        // A fragment navigation may create a history entry with null state.
        // Give that entry a valid return route before opening the import card.
        const state=history.state;
        history.replaceState(state?.daakRoute ? state : {daakRoute:lastRoute.current,daakTrail:[]}, "", location.pathname + location.search);
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    const incoming = snap.sessions.find((s) => s.state === "incoming");
    if (
      incoming &&
      (!session || ["closed", "failed"].includes(session.state))
    ) {
      setView("chats");
      select(incoming.id);
      // The pairing dialog is often still open on the receiving browser.
      if (dialog === "connect" || dialog === "share") setDialog(null);
    }
    if (incoming && session?.id === incoming.id && (dialog === "connect" || dialog === "share")) {
      setDialog(null);
    }
  }, [snap.sessions, session, select, setView, dialog]);
  const openConnect = () => {
    setInitialCode("");
    setDialog("connect");
  };
  const openAdd = (pub = "") => {
    setImportValue(pub);
    setDialog("add");
  };
  const close = () => {
    const current=useApp.getState();
    const trail=(history.state?.daakTrail??[]) as Route[];
    const index=trail.map(r=>!r.dialog&&!r.removePending&&r.view===current.view&&
      r.mobileChat===current.mobileChat&&(!r.mobileChat||r.selected===current.selected)).lastIndexOf(true);
    // Keep the closing dialog mounted until popstate, so an immediately
    // following tap cannot race the asynchronous history traversal.
    if(index>=0&&(history.state?.daakRoute?.dialog||history.state?.daakRoute?.removePending)){
      history.go(index-trail.length);return;
    }
    setDialog(null);
    setRemovePending(false);
    if (location.hash.startsWith("#contact="))
      history.replaceState(history.state, "", location.pathname + location.search);
  };
  const openChatRow = (selectedId:string,remoteId:string) => {
    select(selectedId);
    setError("");
    void engine.openTrustedContact(remoteId).catch(e=>setError((e as Error).message));
  };
  const openSession = async () => {
    setError("");
    const target =
      contact ??
      (session?.pub && session.remoteId.startsWith("gl2-")
        ? { id: session.remoteId, pub: session.pub, name: session.name }
        : session?.remoteId.startsWith("vchat-") &&
            snap.identity.mode === "temporary"
          ? session.remoteId.slice(6)
          : undefined);
    if (target) {
      setBusy(true);
      try {
        const id = await engine.connect(target);
        setView("chats");
        select(id);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    } else if (session?.remoteId.startsWith("vchat-")) {
      setInitialCode(session.remoteId.slice(6));
      setDialog("connect");
    } else openConnect();
  };
  const sessions = snap.sessions.filter((s) =>
    s.name.toLowerCase().includes(search.toLowerCase()),
  );
  const contacts = snap.contacts.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="app-background">
      <div className="ambient-field" aria-hidden="true" />
      <div
        className={`app-shell ${mobileChat ? "mobile-chat-open" : ""}`}
        inert={!snap.profile.name || launching}
      >
        <aside className="sidebar">
          <header className="sidebar-header">
            <Brand />
            <IconButton label="Settings" onClick={() => setDialog("settings")}>
              <Settings size={21} />
            </IconButton>
          </header>
          <div className="sidebar-tools">
            <div className="section-heading">
              <h2>{view === "chats" ? "Chats" : "Contacts"}</h2>
              <span className="section-count">
                {view === "chats" ? activeCount : snap.contacts.length}
              </span>
            </div>
            <div className="search-box">
              <Search size={17} />
              <input
                aria-label="Search chats or contacts"
                placeholder={
                  view === "chats" ? "Search chats" : "Search contacts"
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <IconButton label="Clear search" onClick={() => setSearch("")}>
                  <X size={14} />
                </IconButton>
              )}
            </div>
            <nav className="sidebar-tabs" aria-label="Main navigation">
              <button
                aria-current={view === "chats" ? "page" : undefined}
                onClick={() => {
                  setView("chats");
                  setSearch("");
                }}
              >
                <MessageCircle size={17} /> Chats
              </button>
              <button
                aria-current={view === "contacts" ? "page" : undefined}
                onClick={() => {
                  setView("contacts");
                  setSearch("");
                }}
              >
                <ContactRound size={17} /> Contacts
              </button>
            </nav>
          </div>
          <div className="sidebar-list-region">
          <div
            key={view}
            className="chat-list"
            aria-label={view === "chats" ? "Conversations" : "Contacts"}
          >
            {view === "chats" ? (
              sessions.length ? (
                sessions.map((s) => (
                  <button
                    key={s.id}
                    className={`chat-row ${selected === s.id ? "selected" : ""}`}
                    aria-pressed={selected === s.id}
                    onClick={() => openChatRow(s.id,s.remoteId)}
                  >
                    <Avatar
                      name={s.name}
                      image={s.avatar}
                      online={s.state === "connected"}
                    />
                    <div className="chat-row-content">
                      <strong>{s.name}</strong>
                      <small>
                        {s.state === "connected"
                          ? s.typing
                            ? "Typing…"
                            : s.messages.at(-1)?.text || "Connected"
                          : sessionLabel(s)}
                      </small>
                    </div>
                    {s.state === "incoming" ? (
                      <span className="request-dot" />
                    ) : s.messages.length ? (
                      <time>{time(s.messages.at(-1)!.at)}</time>
                    ) : null}
                  </button>
                ))
              ) : (
                <div className="list-empty">
                  <MessageCircle size={22} />
                  <p>
                    {search
                      ? "No chats match your search."
                      : "No conversations yet."}
                  </p>
                  <button className="text-button" onClick={openConnect}>
                    Start a chat <ArrowUpRight size={13} />
                  </button>
                </div>
              )
            ) : contacts.length ? (
              contacts.map((c) => {
                const existing = snap.sessions.find((s) => s.remoteId === c.id);
                const presence: Presence =
                  existing?.state === "connected"
                    ? "online"
                    : snap.presence[c.id] || "unknown";
                return (
                  <button
                    key={c.id}
                    className={`chat-row ${selected === c.id || selected === existing?.id ? "selected" : ""}`}
                    onClick={() => openChatRow(existing?.id ?? c.id,c.id)}
                    aria-pressed={
                      selected === c.id || selected === existing?.id
                    }
                  >
                    <Avatar
                      name={c.name}
                      image={c.avatar}
                      online={presence === "online"}
                    />
                    <div className="chat-row-content">
                      <strong>{c.name}</strong>
                      <small>
                        {presence === "online"
                          ? "Online"
                          : presence === "checking"
                            ? "Checking…"
                            : presence === "offline"
                              ? "Offline"
                              : "Availability unknown"}
                      </small>
                    </div>
                    <ChevronRight size={16} />
                  </button>
                );
              })
            ) : (
              <div className="list-empty">
                <ContactRound size={22} />
                <p>
                  {search
                    ? "No contacts match your search."
                    : "Your contacts stay on this device."}
                </p>
                <button className="text-button" onClick={() => openAdd()}>
                  Add a contact <ArrowUpRight size={13} />
                </button>
              </div>
            )}
            {snap.lan&&view==="chats"&&<section className="lan-nearby" aria-label="Nearby devices">
              <h3>Nearby on your LAN</h3>
              {snap.nearby.length?snap.nearby.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).map(p=><button
                key={p.route} type="button" className="chat-row"
                onClick={()=>void engine.connectNearby(p.route).then(id=>{setView("chats");select(id);}).catch(e=>setError(e.message))}>
                <Avatar name={p.name}/>
                <div className="chat-row-content"><strong>{p.name}</strong><small>Nearby · identity unverified</small></div>
                <ChevronRight size={16}/>
              </button>):<p>Searching for Daak on this Wi-Fi…</p>}
            </section>}
          </div>
          <div className="sidebar-actions">
            <button
              className="new-button"
              aria-label={view === "chats" ? "New connection" : "Add contact"}
              title={view === "chats" ? "New connection" : "Add contact"}
              onClick={() => (view === "chats" ? openConnect() : openAdd())}
            >
              <Plus size={20} />
            </button>
          </div>
          </div>
          <footer className="sidebar-footer">
            <div className="identity-row">
              <button
                className="my-identity"
                onClick={() => setDialog("profile")}
              >
                <Avatar
                  name={snap.profile.name || "You"}
                  image={snap.profile.avatar}
                />
                <span>
                  <strong>My identity</strong>
                  <small>{snap.profile.name || "Set your username"}</small>
                </span>
              </button>
              <IconButton
                className="qr-shortcut"
                label="Share identity QR code"
                onClick={() => setDialog("share")}
              >
                <QrCode size={20} />
              </IconButton>
            </div>
            <FooterState
              status={snap.identity.status}
              lan={snap.lan}
              onRetry={() => engine.retrySignaling()}
            />
          </footer>
        </aside>
        <div className="chat-region">
          {snap.storageError && (
            <div className="inline-error" role="alert">
              {snap.storageError}
            </div>
          )}
          {error && (
            <div className="inline-error" role="alert">
              {error}
              <IconButton label="Dismiss error" onClick={() => setError("")}>
                <X size={16} />
              </IconButton>
            </div>
          )}
          {busy && (
            <div className="inline-error" role="status">
              Preparing connection…
            </div>
          )}
          <Chat
            key={session?.id ?? contact?.id ?? "home"}
            session={session}
            contact={contact}
            presence={contact ? snap.presence[contact.id] : undefined}
            onConnect={
              session || contact ? () => void openSession() : openConnect
            }
            onDetails={() => setDialog("details")}
            onAdd={openAdd}
          />
        </div>
        {historyNotice && !incomingRequest && (
          <div className="incoming-banner" role="status">
            <Info size={20} />
            <div>
              <strong>History request</strong>
              <span>{historyNotice.name}</span>
            </div>
            <button
              className="primary"
              onClick={() => {
                setView("chats");
                select(historyNotice.id);
              }}
            >
              Review
            </button>
          </div>
        )}
        {incomingRequest && (
          <div className="incoming-banner" role="status">
            <ShieldCheck size={20} aria-hidden="true" />
            <div>
              <strong>Connection request</strong>
              <span>
                {incomingRequest.profileName || incomingRequest.name}
                {incomingRequest.verified ? " · Verified identity" : ""}
              </span>
            </div>
            <button
              className="primary"
              onClick={() => {
                setView("chats");
                select(incomingRequest.id);
              }}
            >
              Review
            </button>
          </div>
        )}
      </div>
      <VoiceCallPanel call={snap.call}/>
      {(!snap.profile.name || launching) && (
        <Onboarding
          launching={launching}
          onLaunch={(name, animate) => {
            if (animate) setLaunching(true);
            try {
              engine.setProfile(name);
            } catch (e) {
              setLaunching(false);
              throw e;
            }
          }}
          onFinish={() => setLaunching(false)}
        />
      )}
      {snap.profile.name && !launching && (dialog === "share" || dialog === "profile") && (
        <ProfileDialog onClose={close} qrSide={dialog==="share"} onFaceChange={qr=>setDialog(qr?"share":"profile")} />
      )}
      {dialog === "delete" && session && (
        <Modal title="Delete session?" onClose={close}>
          <p className="dialog-copy">
            Disconnect and permanently delete this conversation on this device?
            This does not delete the other person’s copy or your saved contact.
          </p>
          <div className="button-row">
            <button
              className="danger"
              onClick={() => {
                engine.dismiss(session.id);
                close();
                useApp.setState({ selected: null, mobileChat: false });
              }}
            >
              Delete session
            </button>
            <button className="secondary" onClick={close}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {snap.profile.name && !launching && dialog === "connect" && (
        <ConnectDialog
          initialCode={initialCode}
          onClose={close}
          onSelected={(id) => {
            setView("chats");
            select(id);
          }}
        />
      )}
      {snap.profile.name && !launching && dialog === "add" && (
        <AddDialog
          key={importValue}
          initial={importValue}
          onClose={close}
          onSaved={(c) => {
            setView("contacts");
            select(c.id);
          }}
        />
      )}
      {dialog === "settings" && <SettingsDialog onClose={close} />}{" "}
      {dialog === "details" && (
        <DetailsDialog
          session={session}
          contact={contact}
          onClose={close}
          onAdd={openAdd}
          onDelete={() => setDialog("delete")}
          onRemove={() => {
            setRemovePending(true);
            setDialog(null);
          }}
        />
      )}
      {removePending && (
        <Modal title="Remove contact?" onClose={() => setRemovePending(false)}>
          <p className="dialog-copy">
            This removes the saved contact from this browser. An active session
            is not disconnected.
          </p>
          <div className="button-row">
            <button
              className="danger"
              onClick={() => {
                if (contact)
                  try {
                    engine.removeContact(contact.id);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                setRemovePending(false);
              }}
            >
              Remove
            </button>
            <button
              className="secondary"
              onClick={() => setRemovePending(false)}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
