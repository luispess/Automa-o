export const queryKeys = {
  agents: ["agents"] as const,
  scopes: (agentId?: string) => ["scopes", agentId ?? "all"] as const,
  skills: ["skills"] as const,
  tasks: (filters?: Record<string, string>) => ["tasks", filters ?? {}] as const,
  taskDetail: (taskId: string) => ["task", taskId] as const,
  audit: (filters?: Record<string, string>) => ["audit", filters ?? {}] as const,
  quarantine: ["quarantine"] as const,
  devices: ["devices"] as const,
  deployStatus: ["deploy-status"] as const,
};
