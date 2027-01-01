import type { CallView } from "./voice";
import type { NotificationState } from "../notifications";
import type { NearbyPeer } from "./lan";
export type Mode = "temporary" | "permanent";
export type ConnectionState =
  | "connecting"
  | "verifying"
  | "pending"
  | "incoming"
  | "connected"
  | "reconnecting"
  | "closed"
  | "failed";
export type Presence = "online" | "offline" | "checking" | "unknown";
export type Route = "local" | "direct" | "relay" | "unknown";
export interface Contact {
  id: string;
  name: string;
  pub: string;
  avatar?: string;
  profileName?: string;
  autoConnect?: boolean;
  useProfileName?: boolean;
}
export interface Message {
  id: string;
  text: string;
  at: number;
  direction: "in" | "out";
  seen?: boolean;
  /** Locally observed voice events, never accepted from peer message/history packets. */
  callEvent?: "started" | "ended";
  image?: { size: number; mime: string };
}
export interface Transfer {
  id: string;
  name: string;
  size: number;
  bytes: number;
  phase: string;
  direction: string;
  rate: number;
  blob: Blob | null;
  storage?: "disk" | "memory";
  reason: string;
}
export interface FileView {
  available: boolean;
  max: number;
  protocol: string;
  state: Transfer | null;
  budget?: {
    remaining: number;
    restricted: boolean;
    used: number;
    route: Route;
  } | null;
}
export interface SessionView {
  id: string;
  remoteId: string;
  name: string;
  state: ConnectionState;
  verified: boolean;
  pub?: string;
  incoming: boolean;
  messages: Message[];
  route: Route;
  rtt?: number;
  error?: string;
  files?: FileView;
  avatar?: string;
  profileName?: string;
  typing?: boolean;
  historyRequest?: string;
  historyStatus?: string;
  historySupported?: boolean;
  archived?: boolean;
  waitingForPeer?: boolean;
  voiceSupported?: boolean;
}
export interface IdentityView {
  mode: Mode;
  code: string;
  pub?: string;
  id?: string;
  status: "starting" | "online" | "offline";
  error?: string;
}
export interface EngineSnapshot {
  call?: CallView;
  notifications: NotificationState;
  lan: boolean;
  nearby: NearbyPeer[];
  identity: IdentityView;
  profile: { name: string; avatar?: string };
  storageError?: string;
  sessions: SessionView[];
  contacts: Contact[];
  presence: Record<string, Presence>;
}
