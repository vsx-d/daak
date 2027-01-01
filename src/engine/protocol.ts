// Transitional bridge for the original, tested GHOSTLINK v3.1 modules.
// No UI, DOM rendering or old assets are loaded here.
import "./protocol/identity.js";
import "./protocol/relay.js";
import "./protocol/transport.js";
import "./protocol/file-sink.js";
import "./protocol/file-legacy.js";
import "./protocol/file-binary.js";
import "./protocol/file-transfer.js";
import type { FileView, Route } from "./types";
export interface Identity {
  pub: string;
  id: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}
export interface Hello {
  gl: "id-hello";
  pub: string;
  nonce: string;
}
export interface WirePacket {
  gl: string;
  [key: string]: unknown;
}
export interface FileOwner {
  id: string;
  local: boolean;
  lan?: boolean;
  pc?: RTCPeerConnection;
  send: (data: unknown) => void;
  fileBudget?: unknown;
}
export interface FileController {
  connect(owner: FileOwner): void;
  disconnect(): void;
  message(owner: FileOwner, data: unknown): boolean;
  setRoute(owner: FileOwner, route: Route): void;
  view(): FileView;
  offer(file: File): void;
  accept(): void;
  decline(): void;
  cancel(): void;
  dismiss(): void;
}
const bridge = window as unknown as {
  GLIdentity: {
    identity(): Promise<Identity>;
    storedPublicKey(): Promise<string | null>;
    idFor(pub: string): Promise<string>;
    parse(input: string): string;
    hello(identity: Identity): Hello;
    proof(
      identity: Identity,
      own: Hello,
      other: Hello,
      pc: RTCPeerConnection,
    ): Promise<WirePacket>;
    verify(
      own: Hello,
      other: Hello,
      pc: RTCPeerConnection,
      sig: unknown,
    ): Promise<boolean>;
    presenceNonce(): string;
    validPresenceNonce(n: unknown): boolean;
    presenceProof(
      identity: Identity,
      nonce: string,
      pc: RTCPeerConnection,
    ): Promise<string>;
    verifyPresence(
      pub: string,
      nonce: string,
      pc: RTCPeerConnection,
      sig: unknown,
    ): Promise<boolean>;
  };
  GLRelay: {
    selectedRoute(stats: RTCStatsReport): Route;
    meteredServers(
      username: string,
      credential: string,
      region: string,
    ): RTCIceServer[];
  };
  GLFiles: {
    create(options: {
      send: (owner: FileOwner, data: unknown) => void;
      change: (view: FileView) => void;
      notify: (text: string) => void;
    }): FileController;
  };
};
export const identityProtocol = bridge.GLIdentity,
  relayProtocol = bridge.GLRelay,
  filesProtocol = bridge.GLFiles;
export const packet = (value: unknown): value is WirePacket =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as WirePacket).gl === "string";
export const randomHex = (bytes = 16) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
export const isPermanent = (id: string) => /^gl2-[a-f0-9]{64}$/.test(id);
export const validCode = (code: string) => /^[a-z]{3,7}\d{4}$/.test(code);
export function newCode() {
  const words = [
    "tiger",
    "mango",
    "river",
    "cloud",
    "panda",
    "lemon",
    "rocket",
    "maple",
  ];
  const [a, b] = crypto.getRandomValues(new Uint32Array(2));
  return words[a % words.length] + (1000 + (b % 9000));
}
export function contactLink(pub: string) {
  return `${location.origin}${location.pathname}#contact=${pub}`;
}
