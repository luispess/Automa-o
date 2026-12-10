"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { TaskForm } from "@/components/tasks/task-form";

interface TaskItem {
  id: string;
  title: string;
  status: string;
  prUrl: string | null;
  iterationsUsed: number;
  createdAt: string;
}

export default function TasksPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");

  const { data: agentsData } = useQuery({
    queryKey: queryKeys.agents,
    queryFn: () => apiRequest<{ items: Array<{ id: string; name: string }> }>("/api/v1/agents"),
  });

  const { data: tasksData } = useQuery({
    queryKey: queryKeys.tasks({ status: statusFilter }),
    queryFn: () =>
      apiRequest<{ items: TaskItem[] }>(
        statusFilter ? `/api/v1/tasks?status=${encodeURIComponent(statusFilter)}` : "/api/v1/tasks"
      ),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Tasks</h1>
        <select
          aria-label="Filtrar status de task"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">Todos os status</option>
          <option value="pending">Pending</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="completed_with_warnings">Completed with Warnings</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <TaskForm
        agents={agentsData?.items ?? []}
        onCreated={() => void queryClient.invalidateQueries({ queryKey: ["tasks"] })}
      />

      <div className="space-y-2">
        {(tasksData?.items ?? []).map((task) => (
          <Link
            key={task.id}
            href={`/tasks/${task.id}`}
            className="flex items-center justify-between rounded-lg border p-4 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
          >
            <div>
              <div className="font-semibold">{task.title}</div>
              <div className="text-xs text-slate-500">
                Iterações: {task.iterationsUsed} · {new Date(task.createdAt).toLocaleString("pt-BR")}
              </div>
            </div>
            <span className="rounded bg-slate-200 px-2.5 py-1 text-xs font-medium dark:bg-slate-800">
              {task.status}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
