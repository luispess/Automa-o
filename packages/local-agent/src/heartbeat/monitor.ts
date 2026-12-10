import os from "node:os";

export const AGENT_HEARTBEAT_INTERVAL_MS = 30_000;
export const AGENT_HEARTBEAT_TIMEOUT_MS = 90_000;

export interface HeartbeatSnapshot {
  deviceId: string;
  platform: NodeJS.Platform;
  uptimeSec: number;
  freeMemMb: number;
  activeCommandId: string | null;
}

export class LocalAgentHeartbeatMonitor {
  private timer: NodeJS.Timeout | null = null;
  private lastAckAt = Date.now();
  private activeCommandId: string | null = null;

  constructor(
    private readonly deviceId: string,
    private readonly sendHeartbeat: (snapshot: HeartbeatSnapshot) => void,
    private readonly onConnectionStale: () => void
  ) {}

  setActiveCommand(commandId: string | null): void {
    this.activeCommandId = commandId;
  }

  recordServerAck(): void {
    this.lastAckAt = Date.now();
  }

  start(): void {
    if (this.timer) return;
    this.lastAckAt = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      if (now - this.lastAckAt > AGENT_HEARTBEAT_TIMEOUT_MS) {
        this.stop();
        this.onConnectionStale();
        return;
      }

      this.sendHeartbeat({
        deviceId: this.deviceId,
        platform: process.platform,
        uptimeSec: Math.floor(process.uptime()),
        freeMemMb: Math.floor(os.freemem() / (1024 * 1024)),
        activeCommandId: this.activeCommandId,
      });
    }, AGENT_HEARTBEAT_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
