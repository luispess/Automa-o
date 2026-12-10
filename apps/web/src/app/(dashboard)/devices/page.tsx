"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

interface DeviceRow {
  id: string;
  name: string;
  platform: string;
  allowedRoot: string;
  status: string;
  lastSeenAt: string | null;
}

export default function DevicesPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.devices,
    queryFn: () => apiRequest<{ items: DeviceRow[] }>("/api/v1/devices"),
  });

  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("pc_linux");
  const [allowedRoot, setAllowedRoot] = useState("/workspace");
  const [oneTimeCreds, setOneTimeCreds] = useState<{
    deviceId: string;
    deviceToken: string;
    deviceSecret: string;
  } | null>(null);

  async function handlePair(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{
      oneTimeCredentials: { deviceId: string; deviceToken: string; deviceSecret: string };
    }>("/api/v1/devices", {
      method: "POST",
      body: JSON.stringify({ name, platform, allowedRoot }),
    });
    setOneTimeCreds(res.oneTimeCredentials);
    setName("");
    await queryClient.invalidateQueries({ queryKey: queryKeys.devices });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Local Agents (PC & Android Termux)</h1>

      <form onSubmit={(e) => void handlePair(e)} className="grid gap-3 rounded-lg border p-4 md:grid-cols-4 dark:border-slate-800">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome do dispositivo"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="pc_linux">PC Linux</option>
          <option value="pc_macos">PC macOS</option>
          <option value="pc_windows">PC Windows</option>
          <option value="android_termux">Android Termux</option>
        </select>
        <input
          value={allowedRoot}
          onChange={(e) => setAllowedRoot(e.target.value)}
          placeholder="Diretório raiz permitido"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
          Parear Device
        </button>
      </form>

      {oneTimeCreds && (
        <div className="rounded-lg border border-amber-400 bg-amber-50 p-4 text-xs dark:border-amber-700 dark:bg-amber-950">
          <div className="font-bold">Credenciais exibidas uma única vez — salve agora:</div>
          <pre className="mt-2 overflow-x-auto font-mono">
            {JSON.stringify(oneTimeCreds, null, 2)}
          </pre>
        </div>
      )}

      <div className="space-y-2">
        {(data?.items ?? []).map((dev) => (
          <div key={dev.id} className="flex items-center justify-between rounded-lg border p-4 text-sm dark:border-slate-800">
            <div>
              <div className="font-semibold">
                {dev.name} <span className="text-xs text-slate-500">({dev.platform})</span>
              </div>
              <div className="font-mono text-xs text-slate-500">{dev.allowedRoot}</div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium">{dev.status}</span>
              {dev.status !== "revoked" && (
                <button
                  type="button"
                  onClick={() =>
                    void apiRequest(`/api/v1/devices/${dev.id}/revoke`, {
                      method: "POST",
                    }).then(() => queryClient.invalidateQueries({ queryKey: queryKeys.devices }))
                  }
                  className="rounded border border-rose-300 px-2.5 py-1 text-xs text-rose-600"
                >
                  Revogar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
