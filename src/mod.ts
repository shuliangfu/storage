/**
 * @module @dreamer/storage
 *
 * 存储工具库，提供统一的存储抽象层，支持多种存储后端。
 *
 * 特性：
 * - 文件存储（服务端）
 * - 键值对存储（服务端和客户端）
 * - 存储适配器模式
 * - TTL 支持（到期后从内存和磁盘删掉，不堆过期数据）
 * - 可选 maxSize 的 LRU
 * - 批量操作
 *
 * 环境兼容性：
 * - 服务端：✅ 支持（Deno 和 Bun 运行时，文件存储功能）
 * - 客户端：✅ 支持（浏览器环境，通过 `jsr:@dreamer/storage/client` 使用）
 */

// 导入 runtime-adapter 提供的文件系统 API（兼容 Deno 和 Bun）
import {
  mkdir,
  readdir,
  readFile,
  remove,
  stat,
  writeFile,
} from "@dreamer/runtime-adapter";
import type { ServiceContainer } from "@dreamer/service";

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
 * 存储适配器接口（服务端）
 */
export interface StorageAdapter {
  /**
   * 读取数据
   */
  read(key: string): Promise<Uint8Array | null>;

  /**
   * 写入数据
   */
  write(key: string, data: Uint8Array): Promise<void>;

  /**
   * 删除数据
   */
  delete(key: string): Promise<void>;

  /**
   * 检查键是否存在
   */
  exists(key: string): Promise<boolean>;

  /**
   * 列出所有键（可选前缀）
   */
  list(prefix?: string): Promise<string[]>;
}

/**
 * 文件存储适配器（基于文件系统）
 */
export class FileStorageAdapter implements StorageAdapter {
  public readonly basePath: string;

  constructor(options: { basePath: string }) {
    this.basePath = options.basePath;
    // 确保基础目录存在
    this.ensureBasePath();
  }

  /**
   * 确保基础目录存在
   */
  private async ensureBasePath(): Promise<void> {
    try {
      await mkdir(this.basePath, { recursive: true });
    } catch (error: any) {
      // 检查是否是目录已存在的错误（Deno 和 Bun 的错误码不同）
      if (
        error?.code !== "EEXIST" && !error?.message?.includes("already exists")
      ) {
        throw error;
      }
    }
  }

  /**
   * 获取完整文件路径
   */
  private getFullPath(key: string): string {
    // 规范化路径，防止路径遍历攻击
    const normalized = key.replace(/\.\./g, "").replace(/^\//, "");
    return `${this.basePath}/${normalized}`;
  }

  /**
   * 读取文件
   */
  async read(key: string): Promise<Uint8Array | null> {
    try {
      const path = this.getFullPath(key);
      return await readFile(path);
    } catch (error: any) {
      // 检查是否是文件不存在的错误（Deno 和 Bun 的错误码不同）
      if (error?.code === "ENOENT" || error?.name === "NotFound") {
        return null;
      }
      throw error;
    }
  }

  /**
   * 写入文件
   */
  async write(key: string, data: Uint8Array): Promise<void> {
    const path = this.getFullPath(key);
    // 确保目录存在
    const dir = path.substring(0, path.lastIndexOf("/"));
    if (dir) {
      await mkdir(dir, { recursive: true });
    }
    await writeFile(path, data);
  }

  /**
   * 删除文件
   */
  async delete(key: string): Promise<void> {
    try {
      const path = this.getFullPath(key);
      await remove(path);
    } catch (error: any) {
      // 检查是否是文件不存在的错误（Deno 和 Bun 的错误码不同）
      if (error?.code !== "ENOENT" && error?.name !== "NotFound") {
        throw error;
      }
    }
  }

  /**
   * 检查文件是否存在
   */
  async exists(key: string): Promise<boolean> {
    try {
      const path = this.getFullPath(key);
      const fileStat = await stat(path);
      return fileStat.isFile;
    } catch {
      return false;
    }
  }

  /**
   * 列出所有文件
   */
  async list(prefix?: string): Promise<string[]> {
    const basePath = this.basePath;
    const prefixPath = prefix ? this.getFullPath(prefix) : basePath;
    const files: string[] = [];

    async function walkDir(dir: string, relativePrefix: string): Promise<void> {
      try {
        const entries = await readdir(dir);
        for (const entry of entries) {
          const fullPath = `${dir}/${entry.name}`;
          const relativePath = relativePrefix
            ? `${relativePrefix}/${entry.name}`
            : entry.name;

          if (entry.isFile) {
            files.push(relativePath);
          } else if (entry.isDirectory) {
            await walkDir(fullPath, relativePath);
          }
        }
      } catch (error: any) {
        // 检查是否是目录不存在的错误（Deno 和 Bun 的错误码不同）
        if (error?.code !== "ENOENT" && error?.name !== "NotFound") {
          throw error;
        }
      }
    }

    await walkDir(prefixPath, prefix || "");
    return files;
  }
}

/**
 * 文件存储（服务端）
 */
export class FileStorage {
  private adapter: StorageAdapter;

  constructor(options: { basePath?: string; adapter?: StorageAdapter }) {
    if (options.adapter) {
      this.adapter = options.adapter;
    } else {
      this.adapter = new FileStorageAdapter({
        basePath: options.basePath || "./storage",
      });
    }
  }

  /**
   * 写入文件（支持对象自动序列化）
   */
  async write(
    key: string,
    data: string | Uint8Array | object,
  ): Promise<void> {
    let bytes: Uint8Array;
    if (typeof data === "string") {
      bytes = new TextEncoder().encode(data);
    } else if (data instanceof Uint8Array) {
      bytes = data;
    } else {
      bytes = new TextEncoder().encode(JSON.stringify(data));
    }
    await this.adapter.write(key, bytes);
  }

  /**
   * 读取文件（支持自动反序列化）
   */
  async read<T = unknown>(key: string): Promise<T | null> {
    const bytes = await this.adapter.read(key);
    if (!bytes) {
      return null;
    }
    try {
      const text = new TextDecoder().decode(bytes);
      return JSON.parse(text) as T;
    } catch {
      // 如果不是 JSON，返回原始文本
      return new TextDecoder().decode(bytes) as T;
    }
  }

  /**
   * 读取原始字节
   */
  async readBytes(key: string): Promise<Uint8Array | null> {
    return await this.adapter.read(key);
  }

  /**
   * 检查文件是否存在
   */
  async exists(key: string): Promise<boolean> {
    return await this.adapter.exists(key);
  }

  /**
   * 删除文件
   */
  async delete(key: string): Promise<void> {
    await this.adapter.delete(key);
  }

  /**
   * 列出目录下的所有文件
   */
  async list(prefix?: string): Promise<string[]> {
    return await this.adapter.list(prefix);
  }

  /**
   * 创建目录
   */
  async mkdir(path: string): Promise<void> {
    if (this.adapter instanceof FileStorageAdapter) {
      const fullPath = `${this.adapter.basePath}/${path}`;
      await mkdir(fullPath, { recursive: true });
    } else {
      throw new Error("mkdir is only supported with FileStorageAdapter");
    }
  }

  /**
   * 删除目录
   */
  async rmdir(path: string): Promise<void> {
    if (this.adapter instanceof FileStorageAdapter) {
      const fullPath = `${this.adapter.basePath}/${path}`;
      try {
        await remove(fullPath, { recursive: true });
      } catch (error: any) {
        // 检查是否是目录不存在的错误（Deno 和 Bun 的错误码不同）
        if (error?.code !== "ENOENT" && error?.name !== "NotFound") {
          throw error;
        }
      }
    } else {
      throw new Error("rmdir is only supported with FileStorageAdapter");
    }
  }
}

/**
 * 键值对存储项（带元数据）
 */
interface KeyValueItem {
  value: unknown;
  expiresAt?: number; // 过期时间戳（毫秒）
}

/** 主动扫盘的最短间隔。到期定时器触发的清扫不受这个间隔限制。 */
const PURGE_INTERVAL_MS = 30_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

function isExpired(expiresAt: number | undefined, now = Date.now()): boolean {
  return typeof expiresAt === "number" && expiresAt <= now;
}

function expiresAtFromTtl(ttl: number | undefined): number | undefined {
  if (!ttl) return undefined;
  return Date.now() + ttl * 1000;
}

/**
 * 安排一次性定时器，不阻止进程退出。
 * 时间到了就删过期项；测试进程不会被一个很长的 ttl 挂住。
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
 * 键值对存储（服务端，基于文件系统）
 */
export class KeyValueStorage {
  private adapter: StorageAdapter;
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
    basePath?: string;
    adapter?: StorageAdapter;
    /** 最多保留多少条。超出后丢掉最久没被读写的。不传则不限制条数。 */
    maxSize?: number;
    /** 未单独传 ttl 时的过期时间（秒）。不传则默认一直保留。 */
    defaultTtl?: number;
  }) {
    this.maxSize = options.maxSize;
    this.defaultTtl = options.defaultTtl;
    if (options.adapter) {
      this.adapter = options.adapter;
    } else {
      this.adapter = new FileStorageAdapter({
        basePath: options.basePath || "./kv-storage",
      });
    }
  }

  /** 最近使用的放在 Map 末尾。 */
  private touch(key: string, item: KeyValueItem): void {
    this.cache.delete(key);
    this.cache.set(key, item);
  }

  /** 丢掉内存里已经过期的项，并删掉对应文件。 */
  private async sweepMemory(now = Date.now()): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const [key, item] of this.cache) {
      if (isExpired(item.expiresAt, now)) {
        this.cache.delete(key);
        pending.push(this.adapter.delete(key));
      }
    }
    await Promise.all(pending);
  }

  /**
   * 扫一遍磁盘上的过期项。内存里还没过期的不再读文件。
   * 不是键值格式的文件留着，避免误删同目录下的其它数据。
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
    const keys = await this.adapter.list();
    for (const key of keys) {
      const cached = this.cache.get(key);
      if (cached) continue;
      const bytes = await this.adapter.read(key);
      if (!bytes) continue;
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as
          | KeyValueItem
          | null;
        if (
          parsed && typeof parsed === "object" && "value" in parsed &&
          isExpired(parsed.expiresAt, now)
        ) {
          await this.adapter.delete(key);
        }
      } catch {
        // 不是键值文件
      }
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
      await this.adapter.delete(oldest);
    }
  }

  /** 下一个过期点到了就清一次。没有过期时间就取消定时器。 */
  private scheduleSweep(): void {
    this.cancelSweep?.();
    this.cancelSweep = undefined;
    const now = Date.now();
    let soonest = Infinity;
    for (const item of this.cache.values()) {
      if (
        typeof item.expiresAt === "number" && item.expiresAt < soonest
      ) {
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
      await this.adapter.delete(key);
      this.scheduleSweep();
      return;
    }

    this.touch(key, item);
    const data = new TextEncoder().encode(JSON.stringify(item));
    await this.adapter.write(key, data);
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

    const bytes = await this.adapter.read(key);
    if (!bytes) {
      return null;
    }

    try {
      const item = JSON.parse(new TextDecoder().decode(bytes)) as KeyValueItem;
      if (isExpired(item.expiresAt)) {
        await this.adapter.delete(key);
        return null;
      }
      this.touch(key, item);
      await this.evictOverflow();
      this.scheduleSweep();
      return item.value as T;
    } catch {
      return null;
    }
  }

  /**
   * 检查键是否存在
   */
  async has(key: string): Promise<boolean> {
    const value = await this.get(key);
    return value !== null;
  }

  /**
   * 删除键
   */
  async delete(key: string): Promise<void> {
    this.cache.delete(key);
    await this.adapter.delete(key);
    this.scheduleSweep();
  }

  /**
   * 获取所有键。过期的会先删掉，不再出现在结果里。
   */
  async keys(): Promise<string[]> {
    await this.purgeExpired();
    return await this.adapter.list();
  }

  /**
   * 清空所有数据
   */
  async clear(): Promise<void> {
    this.cancelSweep?.();
    this.cancelSweep = undefined;
    this.cache.clear();
    const keys = await this.adapter.list();
    for (const key of keys) {
      await this.adapter.delete(key);
    }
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
 * 存储管理器配置选项
 */
export interface StorageManagerOptions {
  /** 管理器名称（用于服务容器识别） */
  name?: string;
  /** 默认文件存储基础路径 */
  defaultBasePath?: string;
  /** 默认键值存储基础路径 */
  defaultKVBasePath?: string;
}

/**
 * 存储管理器
 *
 * 管理多个 FileStorage 和 KeyValueStorage 实例
 */
export class StorageManager {
  /** 文件存储实例映射表 */
  private fileStorages: Map<string, FileStorage> = new Map();
  /** 键值存储实例映射表 */
  private kvStorages: Map<string, KeyValueStorage> = new Map();
  /** 默认文件存储基础路径 */
  private defaultBasePath: string;
  /** 默认键值存储基础路径 */
  private defaultKVBasePath: string;
  /** 服务容器实例 */
  private container?: ServiceContainer;
  /** 管理器名称 */
  private readonly managerName: string;

  /**
   * 创建存储管理器实例
   * @param options 管理器配置选项
   */
  constructor(options: StorageManagerOptions = {}) {
    this.managerName = options.name || "default";
    this.defaultBasePath = options.defaultBasePath || "./storage";
    this.defaultKVBasePath = options.defaultKVBasePath || "./kv-storage";
  }

  /**
   * 获取管理器名称
   * @returns 管理器名称
   */
  getName(): string {
    return this.managerName;
  }

  /**
   * 设置服务容器
   * @param container 服务容器实例
   */
  setContainer(container: ServiceContainer): void {
    this.container = container;
  }

  /**
   * 获取服务容器
   * @returns 服务容器实例，如果未设置则返回 undefined
   */
  getContainer(): ServiceContainer | undefined {
    return this.container;
  }

  /**
   * 从服务容器创建 StorageManager 实例
   * @param container 服务容器实例
   * @param name 管理器名称（默认 "default"）
   * @returns 关联了服务容器的 StorageManager 实例
   */
  static fromContainer(
    container: ServiceContainer,
    name = "default",
  ): StorageManager | undefined {
    const serviceName = `storage:${name}`;
    return container.tryGet<StorageManager>(serviceName);
  }

  /**
   * 获取或创建文件存储
   * @param name 存储名称
   * @param basePath 基础路径（可选，未提供时使用默认路径加名称）
   * @returns FileStorage 实例
   */
  getFileStorage(name: string, basePath?: string): FileStorage {
    let storage = this.fileStorages.get(name);
    if (!storage) {
      storage = new FileStorage({
        basePath: basePath || `${this.defaultBasePath}/${name}`,
      });
      this.fileStorages.set(name, storage);
    }
    return storage;
  }

  /**
   * 获取或创建键值存储
   * @param name 存储名称
   * @param basePath 基础路径（可选，未提供时使用默认路径加名称）
   * @returns KeyValueStorage 实例
   */
  getKVStorage(name: string, basePath?: string): KeyValueStorage {
    let storage = this.kvStorages.get(name);
    if (!storage) {
      storage = new KeyValueStorage({
        basePath: basePath || `${this.defaultKVBasePath}/${name}`,
      });
      this.kvStorages.set(name, storage);
    }
    return storage;
  }

  /**
   * 检查是否存在指定名称的文件存储
   * @param name 存储名称
   * @returns 是否存在
   */
  hasFileStorage(name: string): boolean {
    return this.fileStorages.has(name);
  }

  /**
   * 检查是否存在指定名称的键值存储
   * @param name 存储名称
   * @returns 是否存在
   */
  hasKVStorage(name: string): boolean {
    return this.kvStorages.has(name);
  }

  /**
   * 移除文件存储
   * @param name 存储名称
   */
  removeFileStorage(name: string): void {
    this.fileStorages.delete(name);
  }

  /**
   * 移除键值存储
   * @param name 存储名称
   */
  removeKVStorage(name: string): void {
    this.kvStorages.delete(name);
  }

  /**
   * 获取所有文件存储名称
   * @returns 存储名称数组
   */
  getFileStorageNames(): string[] {
    return Array.from(this.fileStorages.keys());
  }

  /**
   * 获取所有键值存储名称
   * @returns 存储名称数组
   */
  getKVStorageNames(): string[] {
    return Array.from(this.kvStorages.keys());
  }

  /**
   * 清空所有存储实例
   */
  clear(): void {
    this.fileStorages.clear();
    this.kvStorages.clear();
  }
}

/**
 * 创建 StorageManager 的工厂函数
 * 用于服务容器注册
 * @param options 存储管理器配置选项
 * @returns StorageManager 实例
 */
export function createStorageManager(
  options?: StorageManagerOptions,
): StorageManager {
  return new StorageManager(options);
}
