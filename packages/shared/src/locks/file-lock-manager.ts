import crypto from "node:crypto";

export const DEFAULT_FILE_LOCK_TTL_MS = 5 * 60 * 1000; // 5 minutos

export interface LockEntry {
  resourceKey: string;
  ownerToken: string;
  taskId: string;
  userId: string;
  acquiredAtMs: number;
  expiresAtMs: number;
}

export interface LockStore {
  get(key: string): Promise<LockEntry | null>;
  setIfAbsent(key: string, entry: LockEntry): Promise<boolean>;
  update(key: string, entry: LockEntry): Promise<void>;
  delete(key: string): Promise<void>;
  entries(): Promise<LockEntry[]>;
}

export class InMemoryLockStore implements LockStore {
  private readonly map = new Map<string, LockEntry>();

  async get(key: string): Promise<LockEntry | null> {
    return this.map.get(key) ?? null;
  }

  async setIfAbsent(key: string, entry: LockEntry): Promise<boolean> {
    if (this.map.has(key)) return false;
    this.map.set(key, entry);
    return true;
  }

  async update(key: string, entry: LockEntry): Promise<void> {
    this.map.set(key, entry);
  }

  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }

  async entries(): Promise<LockEntry[]> {
    return Array.from(this.map.values());
  }
}

export class FileLockManager {
  private readonly store: LockStore;
  private readonly defaultTtlMs: number;

  constructor(store: LockStore = new InMemoryLockStore(), defaultTtlMs = DEFAULT_FILE_LOCK_TTL_MS) {
    this.store = store;
    this.defaultTtlMs = defaultTtlMs;
  }

  private buildKey(userId: string, resourcePath: string): string {
    return `lock:${userId}:${resourcePath}`;
  }

  async acquire(params: {
    userId: string;
    taskId: string;
    resourcePath: string;
    ttlMs?: number;
    nowMs?: number;
  }): Promise<{ acquired: boolean; ownerToken: string | null; expiresAtMs: number | null }> {
    const now = params.nowMs ?? Date.now();
    const ttl = params.ttlMs ?? this.defaultTtlMs;
    const key = this.buildKey(params.userId, params.resourcePath);

    const existing = await this.store.get(key);
    if (existing && existing.expiresAtMs > now) {
      return { acquired: false, ownerToken: null, expiresAtMs: existing.expiresAtMs };
    }

    if (existing && existing.expiresAtMs <= now) {
      await this.store.delete(key);
    }

    const ownerToken = crypto.randomUUID();
    const entry: LockEntry = {
      resourceKey: key,
      ownerToken,
      taskId: params.taskId,
      userId: params.userId,
      acquiredAtMs: now,
      expiresAtMs: now + ttl,
    };

    const ok = await this.store.setIfAbsent(key, entry);
    if (!ok) {
      return { acquired: false, ownerToken: null, expiresAtMs: null };
    }

    return { acquired: true, ownerToken, expiresAtMs: entry.expiresAtMs };
  }

  async renew(params: {
    userId: string;
    resourcePath: string;
    ownerToken: string;
    ttlMs?: number;
    nowMs?: number;
  }): Promise<{ renewed: boolean; expiresAtMs: number | null }> {
    const now = params.nowMs ?? Date.now();
    const ttl = params.ttlMs ?? this.defaultTtlMs;
    const key = this.buildKey(params.userId, params.resourcePath);

    const existing = await this.store.get(key);
    if (!existing || existing.expiresAtMs <= now || existing.ownerToken !== params.ownerToken) {
      return { renewed: false, expiresAtMs: null };
    }

    const updated: LockEntry = {
      ...existing,
      expiresAtMs: now + ttl,
    };
    await this.store.update(key, updated);
    return { renewed: true, expiresAtMs: updated.expiresAtMs };
  }

  async release(params: {
    userId: string;
    resourcePath: string;
    ownerToken: string;
  }): Promise<boolean> {
    const key = this.buildKey(params.userId, params.resourcePath);
    const existing = await this.store.get(key);
    if (!existing || existing.ownerToken !== params.ownerToken) {
      return false;
    }
    await this.store.delete(key);
    return true;
  }

  async listAllLocks(): Promise<LockEntry[]> {
    return this.store.entries();
  }

  async forceDeleteByKey(resourceKey: string): Promise<boolean> {
    const existing = await this.store.get(resourceKey);
    if (!existing) return false;
    await this.store.delete(resourceKey);
    return true;
  }
}
