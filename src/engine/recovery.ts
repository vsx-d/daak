// GHOSTLINK v3.1 recovery wire format, isolated from session/UI state.
export const RESUME_LABEL = "ghostlink-resume-v1";
export const RESUME_PRESENCE_LABEL = "daak-resume-presence-v1";
export const RESUME_MS = 120_000;
export const isSecret = (x: unknown): x is string =>
  typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
export function equalProof(a: unknown, b: unknown) {
  if (!isSecret(a) || !isSecret(b)) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export function resumeContext(
  localId: string | undefined,
  pc?: RTCPeerConnection,
) {
  if (localId) return "local:" + localId;
  const fp = (d?: RTCSessionDescription | null) =>
    [...new Set((d?.sdp || "").match(/^a=fingerprint:[^\r\n]+/gm) || [])]
      .sort()
      .join("|");
  const pair = [fp(pc?.localDescription), fp(pc?.remoteDescription)].sort();
  if (pair.some((x) => !x)) throw Error("Missing transport fingerprint");
  return pair.join("/");
}
export async function resumeProof(
  secret: string,
  role: "initiator" | "receiver",
  challenge: string,
  context: string,
  domain = RESUME_LABEL,
) {
  if (!isSecret(secret) || !isSecret(challenge))
    throw Error("Invalid recovery data");
  const raw = Uint8Array.from(secret.match(/../g)!, (x) => parseInt(x, 16));
  const key = await crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const msg = new TextEncoder().encode(
    `${domain}|${role}|${challenge}|${context}`,
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, msg)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
