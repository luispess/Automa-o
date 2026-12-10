import http, { type Server } from "node:http";
import type { Pool } from "pg";
import type { Redis } from "ioredis";
import type { WssDeviceGateway } from "../wss/gateway.js";

export interface WorkerHealthDependencies {
  pool: Pool;
  redis: Redis;
  gateway: WssDeviceGateway;
  isShuttingDown: () => boolean;
}

export function createWorkerHealthServer(deps: WorkerHealthDependencies): Server {
  return http.createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (url === "/livez") {
      const shuttingDown = deps.isShuttingDown();
      res.writeHead(shuttingDown ? 503 : 200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: shuttingDown ? "shutting_down" : "alive",
          uptimeSec: Math.floor(process.uptime()),
          connectedDevices: deps.gateway.connectedCount,
        })
      );
      return;
    }

    if (url === "/healthz" || url === "/readyz") {
      if (deps.isShuttingDown()) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "shutting_down" }));
        return;
      }

      try {
        await Promise.all([deps.pool.query("SELECT 1"), deps.redis.ping()]);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status: "ready",
            uptimeSec: Math.floor(process.uptime()),
            connectedDevices: deps.gateway.connectedCount,
            timestamp: new Date().toISOString(),
          })
        );
      } catch (err) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status: "degraded",
            error: err instanceof Error ? err.message : "HEALTHCHECK_FAILED",
          })
        );
      }
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "NOT_FOUND" }));
  });
}
