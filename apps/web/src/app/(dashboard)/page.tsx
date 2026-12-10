import { Pool } from "pg";
import { auth } from "@/lib/auth";

export default async function OverviewPage() {
  const session = await auth();
  const userId = session?.user?.id ?? "";

  let activeAgents = 0;
  let runningTasks = 0;
  let pendingSkills = 0;
  let spentUsd = 0;

  if (process.env.DATABASE_URL && userId) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const [a, t, s, b] = await Promise.all([
        pool.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM agents WHERE user_id = $1 AND is_active = TRUE", [userId]),
        pool.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM tasks WHERE user_id = $1 AND status = 'running'", [userId]),
        pool.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM skills WHERE user_id = $1 AND status = 'pending_approval'", [userId]),
        pool.query<{ s: string }>("SELECT COALESCE(SUM(spent_usd), 0)::text AS s FROM budget_usage WHERE user_id = $1", [userId]),
      ]);
      activeAgents = Number(a.rows[0]?.c ?? 0);
      runningTasks = Number(t.rows[0]?.c ?? 0);
      pendingSkills = Number(s.rows[0]?.c ?? 0);
      spentUsd = Number(b.rows[0]?.s ?? 0);
    } finally {
      await pool.end();
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Overview do Control Plane</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border p-4 dark:border-slate-800">
          <div className="text-xs text-slate-500">Agentes Ativos</div>
          <div className="mt-1 text-2xl font-bold">{activeAgents}</div>
        </div>
        <div className="rounded-lg border p-4 dark:border-slate-800">
          <div className="text-xs text-slate-500">Tasks em Execução</div>
          <div className="mt-1 text-2xl font-bold">{runningTasks}</div>
        </div>
        <div className="rounded-lg border p-4 dark:border-slate-800">
          <div className="text-xs text-slate-500">Skills Pendentes</div>
          <div className="mt-1 text-2xl font-bold">{pendingSkills}</div>
        </div>
        <div className="rounded-lg border p-4 dark:border-slate-800">
          <div className="text-xs text-slate-500">Consumo Acumulado (USD)</div>
          <div className="mt-1 text-2xl font-bold">${spentUsd.toFixed(4)}</div>
        </div>
      </div>
    </div>
  );
}
