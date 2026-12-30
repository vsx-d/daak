import type { Message, SessionView } from "./types";
export type Profile = { name: string; avatar?: string };
export type History = Pick<
  SessionView,
  "id" | "remoteId" | "name" | "pub" | "avatar" | "profileName" | "messages"
> & { owner: string };
export const validAvatar = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length <= 45000 &&
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
export const cleanName = (v: unknown) =>
  typeof v === "string" ? v.trim().slice(0, 48) : "";
export const cleanMessage = (v: unknown): Message | undefined => {
  if (!v || typeof v !== "object") return;
  const m = v as Partial<Message>;
  if (
    typeof m.id !== "string" ||
    !/^[a-f0-9]{16,128}$/.test(m.id) ||
    typeof m.text !== "string" ||
    !m.text.trim() ||
    m.text.length > 2000 ||
    typeof m.at !== "number" ||
    !Number.isFinite(m.at) ||
    m.at < 0 ||
    m.at > Date.now() + 300000 ||
    !["in", "out"].includes(m.direction ?? "")
  )
    return;
  return { id: m.id, text: m.text, at: m.at, direction: m.direction! };
};
export function readProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem("daak.profile.v1") || "{}");
    return {
      name: cleanName(p.name),
      avatar: validAvatar(p.avatar) ? p.avatar : undefined,
    };
  } catch {
    return { name: "" };
  }
}
export function writeProfile(p: Profile) {
  localStorage.setItem("daak.profile.v1", JSON.stringify(p));
}
export function readHistory(): History[] {
  try {
    const raw = JSON.parse(localStorage.getItem("daak.history.v1") || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (r) =>
          r &&
          typeof r.id === "string" &&
          typeof r.remoteId === "string" &&
          typeof r.owner === "string" &&
          typeof r.name === "string" &&
          Array.isArray(r.messages),
      )
      .map((r) => ({
        id: r.id,
        remoteId: r.remoteId,
        owner: r.owner,
        name: cleanName(r.name),
        pub: typeof r.pub === "string" ? r.pub : undefined,
        profileName: cleanName(r.profileName),
        avatar: validAvatar(r.avatar) ? r.avatar : undefined,
        messages: r.messages.slice(-400).map(cleanMessage).filter(Boolean),
      }));
  } catch {
    return [];
  }
}
export function writeHistory(rows: History[]) {
  // No silent eviction: if browser quota is reached, callers expose the error.
  localStorage.setItem("daak.history.v1", JSON.stringify(rows));
}
