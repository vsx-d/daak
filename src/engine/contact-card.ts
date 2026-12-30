import { identityProtocol, type Identity } from "./protocol";
import { cleanName } from "./local-data";
const enc = new TextEncoder();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unbase64 = (v: string) => Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
const payload = (pub: string, name: string) => enc.encode(JSON.stringify(["daak-contact-v1", pub, name]));
export const shortId = (id: string) => id ? id.slice(0, 11) + "…" + id.slice(-5) : "Preparing identity…";
export async function signedContactLink(identity: Identity, name: string) {
  const n = cleanName(name);
  if (!n) throw Error("Set your username first.");
  const sig = base64(new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"}, identity.privateKey, payload(identity.pub,n))));
  return location.origin + location.pathname + "#" + new URLSearchParams({contact:identity.pub,name:n,sig});
}
export async function parseContactCard(value: string) {
  const input = value.trim();
  const shared = input.includes("#contact=");
  const p = shared ? new URLSearchParams(input.slice(input.indexOf("#contact=")+1)) : undefined;
  const pub = identityProtocol.parse(p ? p.get("contact") ?? "" : input);
  const id = await identityProtocol.idFor(pub);
  const name = p?.get("name");
  const sig = p?.get("sig");
  if (name !== null && name !== undefined || sig !== null && sig !== undefined) {
    if (!name || cleanName(name) !== name || !sig || !/^[A-Za-z0-9_-]{86}$/.test(sig)) throw Error("Invalid signed contact card.");
    const key = await crypto.subtle.importKey("raw", unbase64(pub), {name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    if (!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,unbase64(sig),payload(pub,name))) throw Error("Contact card signature does not match.");
    return {pub,id,name,shared:true,signed:true};
  }
  return {pub,id,name:shortId(id),shared,signed:false};
}
