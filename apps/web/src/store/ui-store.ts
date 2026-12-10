"use client";

import { create } from "zustand";

export interface UiToast {
  id: string;
  title: string;
  variant: "info" | "success" | "warning" | "error";
}

interface UiState {
  sidebarOpen: boolean;
  killSwitchModalOpen: boolean;
  sseConnected: boolean;
  toasts: UiToast[];
  setSidebarOpen: (open: boolean) => void;
  setKillSwitchModalOpen: (open: boolean) => void;
  setSseConnected: (connected: boolean) => void;
  pushToast: (toast: Omit<UiToast, "id">) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  killSwitchModalOpen: false,
  sseConnected: false,
  toasts: [],
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setKillSwitchModalOpen: (killSwitchModalOpen) => set({ killSwitchModalOpen }),
  setSseConnected: (sseConnected) => set({ sseConnected }),
  pushToast: (toast) =>
    set((state) => ({
      toasts: [
        ...state.toasts.slice(-4),
        { ...toast, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
      ],
    })),
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
