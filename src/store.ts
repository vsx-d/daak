import { create } from "zustand";
import type { EngineSnapshot } from "./engine/types";
import { DaakEngine } from "./engine/engine";
export const engine = new DaakEngine();
type View = "chats" | "contacts";
type Store = {
  snapshot: EngineSnapshot;
  selected: string | null;
  view: View;
  mobileChat: boolean;
  drafts: Record<string, string>;
  theme: "light" | "dark";
  select: (id: string) => void;
  setView: (view: View) => void;
  back: () => void;
  draft: (id: string, value: string) => void;
  toggleTheme: () => void;
};
const initTheme = () => {
  try {
    return localStorage.getItem("daak.theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};
export const useApp = create<Store>((set) => ({
  snapshot: engine.snapshot(),
  selected: null,
  view: "chats",
  mobileChat: false,
  drafts: {},
  theme: initTheme(),
  select: (id) => set({ selected: id, mobileChat: true }),
  setView: (view) => set({ view, mobileChat: false }),
  back: () => set({ mobileChat: false }),
  draft: (id, value) => set((s) => ({ drafts: { ...s.drafts, [id]: value } })),
  toggleTheme: () =>
    set((s) => {
      const theme = s.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("daak.theme", theme);
      } catch {
        /* unavailable */
      }
      return { theme };
    }),
}));
engine.subscribe((snapshot) =>
  useApp.setState((state) => {
    const valid = new Set(
      snapshot.sessions
        .filter((s) => !["closed", "failed"].includes(s.state))
        .map((s) => s.id),
    );
    const drafts = Object.fromEntries(
      Object.entries(state.drafts).filter(([id]) => valid.has(id)),
    );
    return { snapshot, drafts };
  }),
);
