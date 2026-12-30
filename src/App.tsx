import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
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
  Mail,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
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
} from "lucide-react";
import QRCode from "qrcode";
import { engine, useApp } from "./store";
import { contactLink } from "./engine/protocol";
import type { Contact, SessionView, FileView, Presence } from "./engine/types";

type DialogKind = "connect" | "settings" | "add" | "details" | null;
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
const time = (ms: number) =>
  new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(ms);
const size = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)} MB`
    : n >= 1000
      ? `${(n / 1000).toFixed(1)} KB`
      : `${n} B`;
function Avatar({
  name,
  online = false,
  large = false,
}: {
  name: string;
  online?: boolean;
  large?: boolean;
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
      {initials}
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
    <div className="brand">
      <span className="brand-mark">
        <Mail size={19} strokeWidth={2.25} />
      </span>
      <span>
        daak<span className="wordmark-dot">.</span>
      </span>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => {
      d?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-inner">
        <header>
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={19} />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
function FooterState({
  status,
  onRetry,
}: {
  status: string;
  onRetry: () => void;
}) {
  return (
    <button
      className="network-state"
      onClick={onRetry}
      title={status === "online" ? "Signaling connected" : "Retry signaling"}
    >
      {status === "online" ? <Wifi size={15} /> : <WifiOff size={15} />}
      <span>
        {status === "online"
          ? "Online"
          : status === "starting"
            ? "Connecting…"
            : "Network offline"}
      </span>
      {status !== "online" && <RefreshCw size={12} />}
    </button>
  );
}
function Composer({ session }: { session: SessionView }) {
  const draft = useApp((s) => s.drafts[session.id] || "");
  const update = useApp((s) => s.draft);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const allowed = session.state === "connected";
  const send = () => {
    if (engine.sendMessage(session.id, draft)) update(session.id, "");
  };
  return (
    <div className="composer-area">
      {allowed && session.error && (
        <div role="status" className="error">{session.error}</div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          aria-label="Write a message"
          placeholder={
            allowed ? `Message ${session.name}…` : "Connect to send a message"
          }
          maxLength={2000}
          value={draft}
          disabled={!allowed}
          rows={2}
          onChange={(e) => update(session.id, e.target.value)}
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
        <LockKeyhole size={12} /> Messages are kept in this session only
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
  const active = ["sending", "receiving", "offered", "incoming"].includes(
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
                : t.phase}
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
function Chat({
  session,
  contact,
  onConnect,
  onDetails,
  onAdd,
}: {
  session?: SessionView;
  contact?: Contact;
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
    sticky,
  ]);
  if (!session && !contact)
    return (
      <main className="conversation empty-chat">
        <div className="empty-center">
          <div className="empty-illustration">
            <div className="bubble-shape">
              <span />
              <span />
            </div>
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
  const status = session ? stateLabels[session.state] : "Not connected";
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
        <Avatar name={name} online={active} />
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
          <div className="chat-state">
            <ShieldCheck size={32} />
            <h2>Connection request</h2>
            <p>
              {session.verified
                ? "This contact proved their permanent identity."
                : "This temporary code does not verify a person’s identity."}
            </p>
            <div className="button-row">
              <button
                className="primary"
                onClick={() => engine.accept(session.id)}
              >
                Accept
              </button>
              <button
                className="secondary"
                onClick={() => engine.decline(session.id)}
              >
                Decline
              </button>
            </div>
            {session.pub && (
              <button
                className="text-button"
                onClick={() => onAdd(session.pub!)}
              >
                Save to contacts
              </button>
            )}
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
              <Link2 size={16} /> Connect
            </button>
          </div>
        ) : (
          <>
            <div className="session-notice">
              <LockKeyhole size={13} />
              {session.verified ? "Verified identity · " : ""}Session messages
              are temporary
            </div>
            {session.state !== "connected" && (
              <div className="chat-state compact">
                <span className="spinner" />
                <h2>{status}</h2>
                <p>
                  {session.error ||
                    "The other person must approve the connection."}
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
            {session.messages.map((m) => (
              <div className={`message-row ${m.direction}`} key={m.id}>
                <div className="message-group">
                  <div className="message-bubble">{m.text}</div>
                  <span className="message-time">{time(m.at)}</span>
                </div>
              </div>
            ))}
            {session.files?.state && (
              <TransferCard session={session} view={session.files} />
            )}
          </>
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
  const [code, setCode] = useState(initialCode);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = identity.pub ? contactLink(identity.pub) : "";
  useEffect(() => {
    let active = true;
    if (link)
      QRCode.toDataURL(link, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#111D33", light: "#FFFFFF" },
      })
        .then((v) => {
          if (active) setQr(v);
        })
        .catch(() => {
          if (active) setError("Unable to render QR code.");
        });
    else setQr("");
    return () => {
      active = false;
    };
  }, [link]);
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
          <div className="qr-wrap">
            {qr ? (
              <img alt="Your permanent contact QR code" src={qr} />
            ) : (
              <span className="spinner" />
            )}
          </div>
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
        Save a public contact link or key. Saving never starts a connection
        automatically.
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
        <label className="field-label" htmlFor="alias">
          Contact name
        </label>
        <input
          id="alias"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          maxLength={48}
          required
        />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary full" disabled={busy} type="submit">
          Save contact
        </button>
      </form>
    </Modal>
  );
}
function SettingsDialog({ onClose }: { onClose: () => void }) {
  const theme = useApp((s) => s.theme),
    toggle = useApp((s) => s.toggleTheme);
  const [notifications, setNotifications] = useState(() => {
    try {
      return localStorage.getItem("daak.notifications") === "1";
    } catch {
      return false;
    }
  });
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(false);
  const [username, setUsername] = useState("");
  const [credential, setCredential] = useState("");
  const [region, setRegion] = useState("global");
  async function notificationChange() {
    try {
      await engine.setNotifications(!notifications);
      setNotifications(!notifications);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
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
          onClick={() => void notificationChange()}
        >
          <MessageCircle size={20} />
          <span>
            Private notifications<small>Only while Daak can run</small>
          </span>
          <span
            role="switch"
            aria-checked={notifications}
            className={`switch ${notifications ? "on" : ""}`}
            aria-label="Private notifications"
          />
        </button>
        <div className="setting-row">
          <LockKeyhole size={20} />
          <span>
            Chat history<small>Temporary, not saved to disk</small>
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
            </a>{" "}
            · AI development contributor: ChatGPT.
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
}: {
  session?: SessionView;
  contact?: Contact;
  onClose: () => void;
  onAdd: (pub: string) => void;
  onRemove: () => void;
}) {
  const name = session?.name || contact?.name || "Contact";
  return (
    <Modal title="Conversation details" onClose={onClose}>
      <div className="profile">
        <Avatar name={name} large online={session?.state === "connected"} />
        <h2>{name}</h2>
        <p>{session ? stateLabels[session.state] : "Saved contact"}</p>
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
          <strong>Temporary</strong>
        </div>
        {session?.files?.budget?.restricted && (
          <div>
            <span>Relay allowance left</span>
            <strong>{size(session.files.budget.remaining)}</strong>
          </div>
        )}
      </div>
      {session?.pub && !contact && (
        <button className="secondary full" onClick={() => onAdd(session.pub!)}>
          <ContactRound size={16} /> Save contact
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
  const session = snap.sessions.find((s) => s.id === selected);
  const contact = snap.contacts.find(
    (c) => c.id === selected || c.id === session?.remoteId,
  );
  const activeCount = snap.sessions.filter(
    (s) => !["closed", "failed"].includes(s.state),
  ).length;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#101116" : "#0056ff");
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
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);
  useEffect(() => {
    const read = () => {
      if (location.hash.startsWith("#contact=")) {
        setImportValue(location.hash.slice(9));
        setDialog("add");
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    const incoming = snap.sessions.find((s) => s.state === "incoming");
    if (incoming && !selected) {
      select(incoming.id);
    }
  }, [snap.sessions, selected, select]);
  const openConnect = () => {
    setInitialCode("");
    setDialog("connect");
  };
  const openAdd = (pub = "") => {
    setImportValue(pub);
    setDialog("add");
  };
  const close = () => {
    setDialog(null);
    setRemovePending(false);
    if (location.hash.startsWith("#contact="))
      history.replaceState(null, "", location.pathname + location.search);
  };
  const openSession = async () => {
    setError("");
    if (contact) {
      setBusy(true);
      try {
        const id = await engine.connect(contact);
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
      <div className={`app-shell ${mobileChat ? "mobile-chat-open" : ""}`}>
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
              <button
                className="new-button"
                aria-label={view === "chats" ? "New connection" : "Add contact"}
                title={view === "chats" ? "New connection" : "Add contact"}
                onClick={() => (view === "chats" ? openConnect() : openAdd())}
              >
                <Plus size={20} />
              </button>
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
          <div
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
                    onClick={() => select(s.id)}
                  >
                    <Avatar name={s.name} online={s.state === "connected"} />
                    <div className="chat-row-content">
                      <strong>{s.name}</strong>
                      <small>
                        {s.state === "connected"
                          ? s.messages.at(-1)?.text || "Connected"
                          : stateLabels[s.state]}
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
                const live = snap.sessions.find(
                  (s) => s.remoteId === c.id && s.state === "connected",
                );
                const presence: Presence = live
                  ? "online"
                  : snap.presence[c.id] || "unknown";
                return (
                  <button
                    key={c.id}
                    className={`chat-row ${selected === c.id || selected === live?.id ? "selected" : ""}`}
                    onClick={() => select(live?.id ?? c.id)}
                    aria-pressed={selected === c.id || selected === live?.id}
                  >
                    <Avatar name={c.name} online={presence === "online"} />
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
          </div>
          <footer className="sidebar-footer">
            <button className="my-identity" onClick={openConnect}>
              <Avatar name="You" />
              <span>
                <strong>My identity</strong>
                <small>
                  {snap.identity.mode === "temporary"
                    ? snap.identity.code
                    : "Permanent identity"}
                </small>
              </span>
              <QrCode size={18} />
            </button>
            <FooterState
              status={snap.identity.status}
              onRetry={() => engine.retrySignaling()}
            />
          </footer>
        </aside>
        <div className="chat-region">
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
            session={session}
            contact={contact}
            onConnect={
              session || contact ? () => void openSession() : openConnect
            }
            onDetails={() => setDialog("details")}
            onAdd={openAdd}
          />
        </div>
      </div>
      {dialog === "connect" && (
        <ConnectDialog
          initialCode={initialCode}
          onClose={close}
          onSelected={(id) => {
            setView("chats");
            select(id);
          }}
        />
      )}
      {dialog === "add" && (
        <AddDialog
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
