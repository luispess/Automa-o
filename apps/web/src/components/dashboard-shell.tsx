"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRealtimeStream } from "@/hooks/use-realtime-stream";
import { useUiStore } from "@/store/ui-store";
import { KillSwitchDialog } from "./kill-switch/kill-switch-dialog";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/agents", label: "Agentes" },
  { href: "/scopes", label: "Escopos" },
  { href: "/skills", label: "Skills" },
  { href: "/tasks", label: "Tasks" },
  { href: "/audit", label: "Auditoria" },
  { href: "/quarantine", label: "Quarentena" },
  { href: "/devices", label: "Devices" },
  { href: "/budget", label: "Budget" },
];

export function DashboardShell({
  userEmail,
  children,
}: {
  userEmail: string;
  children: React.ReactNode;
}) {
  useRealtimeStream();
  const pathname = usePathname();
  const sseConnected = useUiStore((s) => s.sseConnected);
  const killSwitchModalOpen = useUiStore((s) => s.killSwitchModalOpen);
  const setKillSwitchModalOpen = useUiStore((s) => s.setKillSwitchModalOpen);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="w-full border-b border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:w-64 md:border-b-0 md:border-r">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-base font-bold tracking-tight">Automator CP</span>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
              sseConnected
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            }`}
          >
            {sseConnected ? "SSE Live" : "Polling"}
          </span>
        </div>

        <nav aria-label="Navegação Principal" className="flex flex-wrap gap-1 md:flex-col">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800">
          <div>Infra: Workers · Neon · R2</div>
          <div className="truncate" title={userEmail}>
            {userEmail}
          </div>
          <button
            type="button"
            onClick={() => setKillSwitchModalOpen(true)}
            className="mt-2 w-full rounded-md bg-rose-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-rose-700"
          >
            KILL SWITCH GLOBAL
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8">{children}</main>

      <KillSwitchDialog
        open={killSwitchModalOpen}
        onClose={() => setKillSwitchModalOpen(false)}
      />
    </div>
  );
}
