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
/** Untrusted wire messages and user-approved remote history may never create local call events. */
export const cleanMessage = (v: unknown): Message | undefined => {
  if(v && typeof v==="object" && "callEvent" in v)return;
  return cleanStoredMessage(v);
};
export const cleanStoredMessage = (v: unknown): Message | undefined => {
  if (!v || typeof v !== "object") return;
  const m = v as Partial<Message>;
  if (
    typeof m.id !== "string" ||
    !(m.callEvent===undefined ? /^[a-f0-9]{16,128}$/.test(m.id) : /^call:[a-f0-9]{32}:(started|ended)$/.test(m.id)) ||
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
  if(m.callEvent!==undefined){
    if((m.callEvent!=="started"&&m.callEvent!=="ended")||
       !m.id.endsWith(":"+m.callEvent)||m.image)return;
    return {id:m.id,text:m.text,at:m.at,direction:m.direction!,callEvent:m.callEvent};
  }
  return { id: m.id, text: m.text, at: m.at, direction: m.direction!, ...(m.seen === true ? {seen:true} : {}), ...(m.image && Number.isInteger(m.image.size) && m.image.size > 0 && m.image.size < 2_000_000 && /^image\/(jpeg|png|webp|gif)$/.test(m.image.mime) ? {image: m.image} : {}) };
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
        messages: r.messages.slice(-400).map(cleanStoredMessage).filter((m:Message|undefined):m is Message=>!!m),
      }));
  } catch {
    return [];
  }
}
export function writeHistory(rows: History[]) {
  // No silent eviction: if browser quota is reached, callers expose the error.
  localStorage.setItem("daak.history.v1", JSON.stringify(rows));
}

// Row-level local history and image storage. The legacy copy is removed only
// after the migration transaction commits successfully.
let database: IDBDatabase | undefined;
let opening: Promise<IDBDatabase> | undefined;
function openLocal() {
  return opening ??= new Promise<IDBDatabase>((resolve,reject) => {
    const r = indexedDB.open("daak-local-v2",1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("history",{keyPath:"id"});
      r.result.createObjectStore("images");
    };
    r.onsuccess = () => { database = r.result; resolve(r.result); };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(Error("Local storage upgrade blocked."));
  });
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve,reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error ?? Error("Storage transaction failed"));
});
export async function loadHistory(): Promise<History[]> {
  try {
    const db = await openLocal();
    const legacy = localStorage.getItem("daak.history.v1");
    const tx = db.transaction("history","readwrite"), store = tx.objectStore("history");
    const committed = done(tx);
    const rows = await new Promise<History[]>((resolve,reject) => {
      const r = store.getAll(); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);
    });
    const map = new Map(rows.map(r=>[r.id,r]));
    for (const row of readHistory()) if (!map.has(row.id)) { map.set(row.id,row); store.put(row); }
    await committed;
    if (legacy !== null && localStorage.getItem("daak.history.v1") === legacy) localStorage.removeItem("daak.history.v1");
    return [...map.values()];
  } catch { return readHistory(); }
}
export function updateHistory(rows: History[], deleted: string[]) {
  if (!database) {
    const map = new Map(readHistory().map(r=>[r.id,r]));
    for (const row of rows) map.set(row.id,row);
    for (const id of deleted) map.delete(id);
    writeHistory([...map.values()]);
    return Promise.resolve();
  }
  const tx = database.transaction(["history","images"],"readwrite"), h=tx.objectStore("history"), images=tx.objectStore("images");
  const committed = done(tx);
  // Remove only blobs belonging to pruned/deleted rows.
  for (const row of rows) {
    const old=h.get(row.id);
    old.onsuccess=()=>{ const keep=new Set(row.messages.map(m=>m.id)); for(const m of old.result?.messages??[]) if(m.image && !keep.has(m.id)) images.delete(row.id+":"+m.id); };
    h.put(row);
  }
  for (const id of deleted) {
    const old=h.get(id);
    old.onsuccess=()=>{ for(const m of old.result?.messages??[]) if(m.image) images.delete(id+":"+m.id); };
    h.delete(id);
  }
  return committed;
}
export async function saveImage(session: string,id: string,blob: Blob) {
  const db=await openLocal(), tx=db.transaction("images","readwrite");
  const committed=done(tx), images=tx.objectStore("images");
  const count=images.count();
  count.onsuccess=()=>{
    // Bound total local image storage to at most 100 images (<200 MB).
    if(count.result>=100)tx.abort();else images.put(blob,session+":"+id);
  };
  await committed;
}
export async function getImage(session: string,id: string): Promise<Blob|undefined> {
  const db=await openLocal();
  return new Promise((resolve,reject)=>{const r=db.transaction("images").objectStore("images").get(session+":"+id); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);});
}

export async function removeImage(session:string,id:string) {
  try{const db=await openLocal(),tx=db.transaction("images","readwrite"),committed=done(tx);tx.objectStore("images").delete(session+":"+id);await committed;}catch{/* best effort cleanup */}
}
