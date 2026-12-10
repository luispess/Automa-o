import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FILE_LOCK_TTL_MS,
  FileLockManager,
} from "../../packages/shared/src/locks/file-lock-manager.js";

describe("Fase 2 — FileLockManager (acquire, renew, release, TTL 5min, fake timers 3min)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("adquire lock exclusivo, renova TTL e libera corretamente com ownerToken válido", async () => {
    const manager = new FileLockManager();

    const first = await manager.acquire({
      userId: "u-1",
      taskId: "t-1",
      resourcePath: "/workspace/src/app.ts",
    });
    expect(first.acquired).toBe(true);
    expect(first.ownerToken).toBeTruthy();

    // Segunda task tentando travar o mesmo recurso é bloqueada
    const second = await manager.acquire({
      userId: "u-1",
      taskId: "t-2",
      resourcePath: "/workspace/src/app.ts",
    });
    expect(second.acquired).toBe(false);

    // Renovação com token errado falha; com token certo estende TTL
    const wrongRenew = await manager.renew({
      userId: "u-1",
      resourcePath: "/workspace/src/app.ts",
      ownerToken: "invalid-token",
    });
    expect(wrongRenew.renewed).toBe(false);

    const validRenew = await manager.renew({
      userId: "u-1",
      resourcePath: "/workspace/src/app.ts",
      ownerToken: first.ownerToken!,
    });
    expect(validRenew.renewed).toBe(true);

    // Release libera para próxima task
    const released = await manager.release({
      userId: "u-1",
      resourcePath: "/workspace/src/app.ts",
      ownerToken: first.ownerToken!,
    });
    expect(released).toBe(true);

    const afterRelease = await manager.acquire({
      userId: "u-1",
      taskId: "t-2",
      resourcePath: "/workspace/src/app.ts",
    });
    expect(afterRelease.acquired).toBe(true);
  });

  it("mantém lock ativo após 3min e expira automaticamente após TTL de 5min usando fake timers", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));

    expect(DEFAULT_FILE_LOCK_TTL_MS).toBe(300_000);
    const manager = new FileLockManager();

    const acq = await manager.acquire({
      userId: "u-1",
      taskId: "t-1",
      resourcePath: "/workspace/package.json",
    });
    expect(acq.acquired).toBe(true);

    // Avança 3 minutos (180s < 300s): lock ainda deve estar ativo
    vi.advanceTimersByTime(3 * 60 * 1000);
    const at3Min = await manager.acquire({
      userId: "u-1",
      taskId: "t-2",
      resourcePath: "/workspace/package.json",
    });
    expect(at3Min.acquired).toBe(false);

    // Avança mais 2 minutos e 1 segundo (total 5m01s): lock expirou
    vi.advanceTimersByTime(2 * 60 * 1000 + 1000);
    const after5Min = await manager.acquire({
      userId: "u-1",
      taskId: "t-2",
      resourcePath: "/workspace/package.json",
    });
    expect(after5Min.acquired).toBe(true);
  });
});
