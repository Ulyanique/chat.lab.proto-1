"use client";

import { create } from "zustand";

export type View =
  | "chat"
  | "models"
  | "memory"
  | "knowledge"
  | "learning"
  | "agents"
  | "system"
  | "settings";

interface CoreState {
  view: View;
  generating: boolean;
  activeConversation: string | null;
  railOpen: boolean;
  setView: (v: View) => void;
  setGenerating: (g: boolean) => void;
  setActiveConversation: (id: string | null) => void;
  toggleRail: () => void;
}

export const useCore = create<CoreState>((set) => ({
  view: "chat",
  generating: false,
  activeConversation: null,
  railOpen: true,
  setView: (view) => set({ view }),
  setGenerating: (generating) => set({ generating }),
  setActiveConversation: (activeConversation) => set({ activeConversation }),
  toggleRail: () => set((s) => ({ railOpen: !s.railOpen })),
}));
