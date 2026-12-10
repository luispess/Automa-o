import { Pool } from "pg";
import { auth } from "@/lib/auth";

export default async function BudgetPage() {
  const session = await auth();
  const userId = session?.user?.id ?? "";

  let rows: Array<{
    agent_name: string;
    period_ym: string;
    spent_usd: string;
    monthly_budget_usd: string;
    input_tokens: string;
    output_tokens: string;
  }> = [];

  if (process.env.DATABASE_URL && userId) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const res = await pool.query<typeof rows[number]>(
        `SELECT a.name AS agent_name, b.period_ym, b.spent_usd::text, a.monthly_budget_usd::text,
                b.input_tokens::text, b.output_tokens::text
         FROM budget_usage b
         JOIN agents a ON a.id = b.agent_id
         WHERE b.user_id = $1
         ORDER BY b.period_ym DESC, a.name ASC`,
        [userId]
      );
      rows = res.rows;
    } finally {
      await pool.end();
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Budget & Limites por Agente</h1>

      <div className="space-y-3">
        {rows.map((r, idx) => {
          const spent = Number(r.spent_usd);
          const limit = Math.max(0.01, Number(r.monthly_budget_usd));
          const pct = Math.min(100, Math.round((spent / limit) * 100));
          return (
            <div key={`${r.agent_name}-${r.period_ym}-${idx}`} className="rounded-lg border p-4 dark:border-slate-800">
              <div className="flex justify-between text-sm font-semibold">
                <span>
                  {r.agent_name} ({r.period_ym})
                </span>
                <span>
                  ${spent.toFixed(4)} / ${limit.toFixed(2)} ({pct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full ${pct >= 80 ? "bg-rose-600" : "bg-emerald-600"}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="mt-2 text-xs text-slate-500">
                Tokens: {r.input_tokens} input · {r.output_tokens} output
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
