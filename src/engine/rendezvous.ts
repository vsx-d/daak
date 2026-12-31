// Local-only discovery credentials, separate from contacts and chat history.
// They are provisioned on an authenticated chat, never from an advertised ID.
import { isPermanent } from "./protocol";
import { isSecret } from "./recovery";

export type PairCredential = { id: string; secret: string; confirmed: boolean };
const KEY = "daak.rendezvous.v1";
export const MAX_WARM_PAIRS = 8;

export function loadPairs(owner: string): Map<string, PairCredential> {
  const result = new Map<string, PairCredential>();
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || "null");
    if (stored?.owner !== owner || !Array.isArray(stored.pairs)) return result;
    for (const p of stored.pairs.slice(0, 200)) {
      if (typeof p?.id === "string" && p.id !== owner && isPermanent(p.id) && isSecret(p.secret)) {
        result.set(p.id, { id: p.id, secret: p.secret, confirmed: p.confirmed === true });
      }
    }
  } catch { /* storage unavailable or invalid */ }
  return result;
}

export function storePairs(owner: string, pairs: Map<string, PairCredential>) {
  try { localStorage.setItem(KEY, JSON.stringify({owner, pairs: [...pairs.values()].slice(0,200)})); }
  catch { /* in-memory discovery still works */ }
}
