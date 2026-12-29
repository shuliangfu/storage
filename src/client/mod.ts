/**
 * @module @dreamer/storage/client
 *
 * 客户端存储工具库，提供浏览器存储的统一接口。
 *
 * 特性：
 * - localStorage 封装
 * - sessionStorage 封装
 * - IndexedDB 封装
 * - 键值对存储（带 TTL，到期自动删除）
 * - 可选 maxSize，超出后按最近最少使用淘汰
 * - 自动序列化/反序列化
 * - 批量操作
 *
 * 环境兼容性：
 * - 服务端：❌ 不支持（Deno 运行时）
 * - 客户端：✅ 支持（浏览器环境）
 */

/**
 * IndexedDB 相关类型定义（浏览器 API，在 Deno 服务端不可用）
 */
interface IDBDatabase {
  name: string;
  version: number;
  objectStoreNames: DOMStringList;
  onclose: ((this: IDBDatabase, ev: Event) => void) | null;
  close(): void;
  transaction(
    storeNames: string | string[],
    mode?: "readonly" | "readwrite" | "versionchange",
  ): IDBTransaction;
  createObjectStore(
    name: string,
    options?: IDBObjectStoreParameters,
  ): IDBObjectStore;
  deleteObjectStore(name: string): void;
}

interface IDBOpenDBRequest extends IDBRequest {
  onupgradeneeded:
    | ((this: IDBOpenDBRequest, ev: IDBVersionChangeEvent) => void)
    | null;
  onblocked: ((this: IDBOpenDBRequest, ev: Event) => void) | null;
}

interface IDBVersionChangeEvent extends Event {
  oldVersion: number;
  newVersion: number | null;
}

interface IDBRequest extends EventTarget {
  result: any;
  error: DOMException | null;
  onsuccess: ((this: IDBRequest, ev: Event) => void) | null;
  onerror: ((this: IDBRequest, ev: Event) => void) | null;
}

interface IDBTransaction extends EventTarget {
  objectStore(name: string): IDBObjectStore;
  mode: "readonly" | "readwrite" | "versionchange";
  oncomplete: ((this: IDBTransaction, ev: Event) => void) | null;
  onerror: ((this: IDBTransaction, ev: Event) => void) | null;
  onabort: ((this: IDBTransaction, ev: Event) => void) | null;
}

interface IDBObjectStore {
  add(value: any, key?: IDBValidKey): IDBRequest;
  put(value: any, key?: IDBValidKey): IDBRequest;
  get(key: IDBValidKey): IDBRequest;
  delete(key: IDBValidKey): IDBRequest;
  clear(): IDBRequest;
  getAllKeys(): IDBRequest;
  getAll(query?: IDBValidKey | IDBKeyRange | null, count?: number): IDBRequest;
}

interface IDBKeyRange {
  lower: any;
  upper: any;
  lowerOpen: boolean;
  upperOpen: boolean;
}

type IDBValidKey = string | number | Date | ArrayBuffer | IDBArrayKey;
type IDBArrayKey = IDBValidKey[];

interface IDBObjectStoreParameters {
  keyPath?: string | string[] | null;
  autoIncrement?: boolean;
}

interface DOMStringList {
  length: number;
  contains(string: string): boolean;
  item(index: number): string | null;
}

/**
 * IndexedDB 全局对象类型
 */
interface IndexedDB {
  open(name: string, version?: number): IDBOpenDBRequest;
  deleteDatabase(name: string): IDBRequest;
}

/**
 * 存储选项
 */
export interface StorageOptions {
  /** 过期时间（秒） */
  ttl?: number;
  /** 其他选项 */
  [key: string]: unknown;
}

/**
 * 浏览器存储适配器接口
 */
export interface BrowserStorageAdapter {
  /**
   * 获取值
   */
  get(key: string): Promise<unknown> | unknown;

  /**
   * 设置值
   */
  set(key: string, value: unknown): Promise<void> | void;

  /**
   * 删除值
   */
  delete(key: string): Promise<void> | void;

  /**
   * 检查键是否存在
   */
  has(key: string): Promise<boolean> | boolean;

  /**
   * 获取所有键
   */
  keys(): Promise<string[]> | string[];

  /**
   * 清空所有数据
   */
  clear(): Promise<void> | void;
}

/**
 * localStorage 适配器
 */
export class LocalStorageAdapter implements BrowserStorageAdapter {
  get(key: string): unknown {
    const value = globalThis.localStorage.getItem(key);
    if (value === null) {
      return null;
    }
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  set(key: string, value: unknown): void {
    const serialized = typeof value === "string"
      ? value
      : JSON.stringify(value);
    globalThis.localStorage.setItem(key, serialized);
  }

  delete(key: string): void {
    globalThis.localStorage.removeItem(key);
  }

  has(key: string): boolean {
    return globalThis.localStorage.getItem(key) !== null;
  }

  keys(): string[] {
    return Object.keys(globalThis.localStorage);
  }

  clear(): void {
    globalThis.localStorage.clear();
  }
}

/**
 * sessionStorage 适配器
 */
export class SessionStorageAdapter implements BrowserStorageAdapter {
  get(key: string): unknown {
    const value = globalThis.sessionStorage.getItem(key);
    if (value === null) {
      return null;
    }
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  set(key: string, value: unknown): void {
    const serialized = typeof value === "string"
      ? value
      : JSON.stringify(value);
    globalThis.sessionStorage.setItem(key, serialized);
  }

  delete(key: string): void {
    globalThis.sessionStorage.removeItem(key);
  }

  has(key: string): boolean {
    return globalThis.sessionStorage.getItem(key) !== null;
  }

  keys(): string[] {
    return Object.keys(globalThis.sessionStorage);
  }

  clear(): void {
    globalThis.sessionStorage.clear();
  }
}

/**
 * IndexedDB 适配器
 */
export class IndexedDBAdapter implements BrowserStorageAdapter {
  private dbName: string;
  private version: number;
  private storeName: string;
  private db: IDBDatabase | null = null;

  constructor(options: {
    dbName: string;
    version?: number;
    storeName?: string;
  }) {
    this.dbName = options.dbName;
    this.version = options.version || 1;
    this.storeName = options.storeName || "default";
  }

  /**
   * 打开数据库
   */
  private openDB(): Promise<IDBDatabase> {
    if (this.db) {
      return Promise.resolve(this.db);
    }

    return new Promise((resolve, reject) => {
      // 使用类型断言，因为 Deno 的类型定义可能不包含 indexedDB
      const indexedDB = (globalThis as any).indexedDB as IndexedDB;
      const request = indexedDB.open(
        this.dbName,
        this.version,
      ) as IDBOpenDBRequest;

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result as IDBDatabase;
        db.onclose = () => {
          if (this.db === db) this.db = null;
        };
        this.db = db;
        resolve(db);
      };

      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
    });
  }

  async get(key: string): Promise<unknown> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.storeName], "readonly");
      const store = transaction.objectStore(this.storeName);
      const request = store.get(key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // 缺键时 result 是 undefined。0、false、"" 都是合法值，不能当成没有。
        resolve(request.result === undefined ? null : request.result);
      };
    });
  }

  async set(key: string, value: unknown): Promise<void> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.storeName], "readwrite");
      const store = transaction.objectStore(this.storeName);
      const request = store.put(value, key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve();
    });
  }

  async delete(key: string): Promise<void> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.storeName], "readwrite");
      const store = transaction.objectStore(this.storeName);
      const request = store.delete(key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve();
    });
  }

  async has(key: string): Promise<boolean> {
    const value = await this.get(key);
    return value !== null && value !== undefined;
  }

  async keys(): Promise<string[]> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.storeName], "readonly");
      const store = transaction.objectStore(this.storeName);
      const request = store.getAllKeys();

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        resolve(request.result.map((key: IDBValidKey) => String(key)));
      };
    });
  }

  async clear(): Promise<void> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.storeName], "readwrite");
      const store = transaction.objectStore(this.storeName);
      const request = store.clear();

      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve();
    });
  }
}

/**
 * 键值对存储项（带元数据）
 */
interface KeyValueItem {
  value: unknown;
  expiresAt?: number; // 过期时间戳（毫秒）
}

/** 主动扫描的最短间隔。到期定时器触发的清扫不受这个间隔限制。 */
const PURGE_INTERVAL_MS = 30_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

function isExpired(expiresAt: number | undefined, now = Date.now()): boolean {
  return typeof expiresAt === "number" && expiresAt <= now;
}

function expiresAtFromTtl(ttl: number | undefined): number | undefined {
  if (!ttl) return undefined;
  return Date.now() + ttl * 1000;
}

function isKeyValueItem(value: unknown): value is KeyValueItem {
  return !!value && typeof value === "object" && "value" in value;
}

async function asPromise<T>(value: T | Promise<T>): Promise<T> {
  return await value;
}

/**
 * 安排一次性定时器，不阻止进程退出。
 * 浏览器里定时器照常运行；Deno / Node 测试不会被它挂住。
 */
function scheduleTimer(fn: () => void, delayMs: number): () => void {
  const handle = setTimeout(fn, delayMs);
  const timeout = handle as unknown as { unref?: () => void };
  if (typeof timeout.unref === "function") {
    timeout.unref();
  } else if (typeof handle === "number") {
    const deno = (globalThis as {
      Deno?: { unrefTimer?: (id: number) => void };
    }).Deno;
    deno?.unrefTimer?.(handle);
  }
  return () => clearTimeout(handle);
}

/**
 * 浏览器存储（统一接口）
 */
export class BrowserStorage {
  private adapter: BrowserStorageAdapter;
  private cache: Map<string, { value: unknown; expiresAt?: number }> =
    new Map();
  /** 超出后按最近最少使用淘汰。不传则不限制条数，过期项仍会删除。 */
  private maxSize?: number;
  /** 单次 set 没写 ttl 时用的过期时间（秒）。 */
  private defaultTtl?: number;
  private lastPurgeAt = 0;
  private purgeInflight: Promise<void> | null = null;
  private cancelSweep: (() => void) | undefined;

  constructor(options: {
    adapter?:
      | "localStorage"
      | "sessionStorage"
      | "indexedDB"
      | BrowserStorageAdapter;
    dbName?: string;
    version?: number;
    storeName?: string;
    /** 最多保留多少条。超出后丢掉最久没被读写的。不传则不限制条数。 */
    maxSize?: number;
    /** 未单独传 ttl 时的过期时间（秒）。不传则默认一直保留。 */
    defaultTtl?: number;
  }) {
    this.maxSize = options.maxSize;
    this.defaultTtl = options.defaultTtl;
    if (typeof options.adapter === "object") {
      this.adapter = options.adapter;
    } else if (options.adapter === "sessionStorage") {
      this.adapter = new SessionStorageAdapter();
    } else if (options.adapter === "indexedDB") {
      this.adapter = new IndexedDBAdapter({
        dbName: options.dbName || "dreamer-storage",
        version: options.version,
        storeName: options.storeName,
      });
    } else {
      // 默认使用 localStorage
      this.adapter = new LocalStorageAdapter();
    }
  }

  /** 最近使用的放在 Map 末尾。 */
  private touch(key: string, item: KeyValueItem): void {
    this.cache.delete(key);
    this.cache.set(key, item);
  }

  private async sweepMemory(now = Date.now()): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const [key, item] of this.cache) {
      if (isExpired(item.expiresAt, now)) {
        this.cache.delete(key);
        pending.push(asPromise(this.adapter.delete(key)).then(() => {}));
      }
    }
    await Promise.all(pending);
  }

  /**
   * 扫一遍底层存储里的过期项。不是本库写的值会留着。
   * 内存里还没过期的不再读一遍。
   */
  private purgeExpired(): Promise<void> {
    if (this.purgeInflight) return this.purgeInflight;
    this.purgeInflight = this.purgeExpiredNow().finally(() => {
      this.purgeInflight = null;
    });
    return this.purgeInflight;
  }

  private async purgeExpiredNow(): Promise<void> {
    await this.sweepMemory();
    const now = Date.now();
    const keys = await asPromise(this.adapter.keys());
    for (const key of keys) {
      if (this.cache.has(key)) continue;
      const raw = await asPromise(this.adapter.get(key));
      if (!isKeyValueItem(raw) || !isExpired(raw.expiresAt, now)) continue;
      await asPromise(this.adapter.delete(key));
    }
    this.lastPurgeAt = Date.now();
  }

  private async maybePurge(): Promise<void> {
    await this.sweepMemory();
    if (Date.now() - this.lastPurgeAt >= PURGE_INTERVAL_MS) {
      await this.purgeExpired();
    }
  }

  private async evictOverflow(): Promise<void> {
    if (this.maxSize == null || this.maxSize < 1) return;
    while (this.cache.size > this.maxSize) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
      await asPromise(this.adapter.delete(oldest));
    }
  }

  /** 下一个过期点到了就清一次。没有过期时间就取消定时器。 */
  private scheduleSweep(): void {
    this.cancelSweep?.();
    this.cancelSweep = undefined;
    const now = Date.now();
    let soonest = Infinity;
    for (const item of this.cache.values()) {
      if (typeof item.expiresAt === "number" && item.expiresAt < soonest) {
        soonest = item.expiresAt;
      }
    }
    if (!Number.isFinite(soonest)) return;
    const delay = Math.max(0, Math.min(soonest - now, MAX_TIMEOUT_MS));
    this.cancelSweep = scheduleTimer(() => {
      this.cancelSweep = undefined;
      void this.purgeExpired().finally(() => this.scheduleSweep());
    }, delay);
  }

  /**
   * 设置值（带 TTL）
   */
  async set(
    key: string,
    value: unknown,
    options?: StorageOptions,
  ): Promise<void> {
    await this.maybePurge();
    const item: KeyValueItem = {
      value,
      expiresAt: expiresAtFromTtl(options?.ttl ?? this.defaultTtl),
    };

    // 写进去的时候就已经过期了，直接删掉，不往缓存里堆。
    if (isExpired(item.expiresAt)) {
      this.cache.delete(key);
      await asPromise(this.adapter.delete(key));
      this.scheduleSweep();
      return;
    }

    this.touch(key, item);
    await asPromise(this.adapter.set(key, item));
    await this.evictOverflow();
    this.scheduleSweep();
  }

  /**
   * 获取值（自动检查过期）
   */
  async get<T = unknown>(key: string): Promise<T | null> {
    await this.sweepMemory();
    const cached = this.cache.get(key);
    if (cached) {
      this.touch(key, cached);
      return cached.value as T;
    }

    const result = this.adapter.get(key);
    const item = result instanceof Promise ? await result : result;

    if (!isKeyValueItem(item)) {
      return null;
    }

    if (isExpired(item.expiresAt)) {
      await asPromise(this.adapter.delete(key));
      return null;
    }

    this.touch(key, item);
    await this.evictOverflow();
    this.scheduleSweep();
    return item.value as T;
  }

  /**
   * 检查键是否存在
   */
  async has(key: string): Promise<boolean> {
    const value = await this.get(key);
    return value !== null;
  }

  /**
   * 删除值
   */
  async delete(key: string): Promise<void> {
    this.cache.delete(key);
    await asPromise(this.adapter.delete(key));
    this.scheduleSweep();
  }

  /**
   * 获取所有键。过期的会先删掉，不再出现在结果里。
   */
  async keys(): Promise<string[]> {
    await this.purgeExpired();
    return await asPromise(this.adapter.keys());
  }

  /**
   * 清空所有数据
   */
  async clear(): Promise<void> {
    this.cancelSweep?.();
    this.cancelSweep = undefined;
    this.cache.clear();
    await asPromise(this.adapter.clear());
  }

  /**
   * 批量设置
   */
  async setMany(
    items: Record<string, unknown>,
    options?: StorageOptions,
  ): Promise<void> {
    for (const [key, value] of Object.entries(items)) {
      await this.set(key, value, options);
    }
  }

  /**
   * 批量获取
   */
  async getMany<T = unknown>(keys: string[]): Promise<Record<string, T>> {
    const result: Record<string, T> = {};
    for (const key of keys) {
      const value = await this.get<T>(key);
      if (value !== null) {
        result[key] = value;
      }
    }
    return result;
  }
}

/**
 * 键值对存储（客户端，基于浏览器存储）
 */
export class KeyValueStorage extends BrowserStorage {
  constructor(options: {
    adapter?:
      | "localStorage"
      | "sessionStorage"
      | "indexedDB"
      | BrowserStorageAdapter;
    dbName?: string;
    version?: number;
    storeName?: string;
    /** 最多保留多少条。超出后丢掉最久没被读写的。不传则不限制条数。 */
    maxSize?: number;
    /** 未单独传 ttl 时的过期时间（秒）。不传则默认一直保留。 */
    defaultTtl?: number;
  }) {
    super(options);
  }
}
