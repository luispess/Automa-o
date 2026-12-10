"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useUiStore } from "@/store/ui-store";

export function useRealtimeStream(): void {
  const queryClient = useQueryClient();
  const setSseConnected = useUiStore((s) => s.setSseConnected);

  useEffect(() => {
    let eventSource: EventSource | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    const startPollingFallback = () => {
      if (fallbackPollTimer) return;
      setSseConnected(false);
      fallbackPollTimer = setInterval(() => {
        void queryClient.invalidateQueries({ queryKey: ["tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["devices"] });
      }, 2000);
    };

    const stopPollingFallback = () => {
      if (fallbackPollTimer) {
        clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
    };

    try {
      eventSource = new EventSource("/api/v1/stream");

      eventSource.onopen = () => {
        if (closed) return;
        setSseConnected(true);
        stopPollingFallback();
      };

      eventSource.onmessage = () => {
        void queryClient.invalidateQueries({ queryKey: ["tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["audit"] });
        void queryClient.invalidateQueries({ queryKey: ["skills"] });
        void queryClient.invalidateQueries({ queryKey: ["devices"] });
      };

      eventSource.onerror = () => {
        if (closed) return;
        startPollingFallback();
      };
    } catch {
      startPollingFallback();
    }

    return () => {
      closed = true;
      eventSource?.close();
      stopPollingFallback();
    };
  }, [queryClient, setSseConnected]);
}
