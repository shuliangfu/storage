# @dreamer/storage

> 一个兼容 Deno 和 Bun 的存储工具库，提供统一的存储接口，支持服务端文件存储

**English**: [README](../../README.md) · **Test report (EN)**:
[en-US/TEST_REPORT.md](../en-US/TEST_REPORT.md)

## [![JSR](https://jsr.io/badges/@dreamer/storage)](https://jsr.io/@dreamer/storage) [![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](../../LICENSE)

## 🎯 功能

存储工具库，提供统一的存储抽象层，支持文件系统存储。

## 特性

- **文件存储**：
  - 文件读写操作
  - 目录创建和删除
  - 文件/目录遍历
  - 文件权限管理
  - 文件元数据操作
- **键值对存储**：
  - 基于文件的键值存储，或任意自定义 `StorageAdapter`
  - 类似 Redis 的接口
  - 可选的 `set` `ttl`，以及可选的 `defaultTtl`。`0` 表示不过期
  - 过期键会从内存和底层存储里删除
  - 可选的 `maxSize`。超出后丢掉最久没被读写的键
  - `FileStorage` 本身不处理 `ttl` 和 `maxSize`
- **存储适配器**：
  - 文件系统适配器（默认）
  - 可扩展的适配器接口
  - 支持自定义存储后端
- **服务容器集成**：
  - 支持 `@dreamer/service` 依赖注入
  - StorageManager 管理多个存储实例
  - 提供 `createStorageManager` 工厂函数

## 设计原则

__所有 @dreamer/_ 库都遵循以下原则_*：

- **主包（@dreamer/xxx）**：用于服务端（兼容 Deno 和 Bun 运行时）
- **客户端子包（@dreamer/xxx/client）**：用于客户端（浏览器环境）

这样可以：

- 明确区分服务端和客户端代码
- 避免在客户端代码中引入服务端依赖
- 提供更好的类型安全和代码提示
- 支持更好的 tree-shaking

## 使用场景

- **文件存储**：文件上传、文件管理、静态资源存储
- **数据持久化**：应用数据存储、配置存储
- **缓存**：文件缓存、数据缓存
- **日志存储**：日志文件管理

## 安装

```bash
deno add jsr:@dreamer/storage
```

## 环境兼容性

- **运行时要求**：Deno 2.6+ 或 Bun 1.3.5
- **服务端**：✅ 支持（兼容 Deno 和 Bun 运行时，文件存储功能，使用文件系统 API）
- **客户端**：✅ 支持（浏览器环境，通过 `jsr:@dreamer/storage/client`
  使用浏览器存储 API）
- **依赖**：无外部依赖（纯 TypeScript 实现）

---

## 🚀 快速开始

### 文件存储

```typescript
import { FileStorage } from "jsr:@dreamer/storage";

// 创建文件存储实例
const storage = new FileStorage({
  basePath: "./storage", // 存储根目录
});

// 写入文件
await storage.write("users/123.json", {
  id: 123,
  name: "Alice",
  email: "alice@example.com",
});

// 读取文件
const user = await storage.read("users/123.json");
console.log(user); // { id: 123, name: "Alice", email: "alice@example.com" }

// 检查文件是否存在
const exists = await storage.exists("users/123.json");
console.log(exists); // true

// 删除文件
await storage.delete("users/123.json");

// 列出目录下的所有文件
const files = await storage.list("users");
console.log(files); // ["123.json", "456.json", ...]

// 创建目录
await storage.mkdir("logs/2024");

// 删除目录
await storage.rmdir("logs/2024");
```

### 键值对存储

```typescript
import { KeyValueStorage } from "jsr:@dreamer/storage";

// 创建键值存储实例（基于文件系统）
const kv = new KeyValueStorage({
  basePath: "./kv-storage",
  defaultTtl: 86400, // 可选；set() 没写 ttl 时使用
  maxSize: 10000, // 可选；丢掉最久没被读写的键
});

// 设置值（带 TTL）。不写 ttl 时用 defaultTtl，也可以一直保留。
await kv.set("user:123", { name: "Alice", age: 30 }, {
  ttl: 3600, // 1 小时后过期
});

// 获取值
const user = await kv.get("user:123");
console.log(user); // { name: "Alice", age: 30 }

// 检查键是否存在
const exists = await kv.has("user:123");
console.log(exists); // true

// 删除键
await kv.delete("user:123");

// 获取所有键
const keys = await kv.keys();
console.log(keys); // ["user:123", "user:456", ...]

// 清空所有数据
await kv.clear();
```

### 存储适配器

```typescript
import { FileStorageAdapter, StorageAdapter } from "jsr:@dreamer/storage";

// 使用默认的文件系统适配器
const adapter = new FileStorageAdapter({
  basePath: "./storage",
});

// 或者实现自定义适配器
class CustomStorageAdapter implements StorageAdapter {
  async read(key: string): Promise<Uint8Array | null> {
    // 自定义读取逻辑
  }

  async write(key: string, data: Uint8Array): Promise<void> {
    // 自定义写入逻辑
  }

  async delete(key: string): Promise<void> {
    // 自定义删除逻辑
  }

  async exists(key: string): Promise<boolean> {
    // 自定义存在检查逻辑
  }

  async list(prefix?: string): Promise<string[]> {
    // 自定义列表逻辑
  }
}

const customAdapter = new CustomStorageAdapter();
const storage = new FileStorage({ adapter: customAdapter });

// ttl 和 maxSize 写在 KeyValueStorage 上，自定义适配器同样生效。
const customKv = new KeyValueStorage({
  adapter: customAdapter,
  maxSize: 1000,
});
```

## 存储适配器接口

所有存储适配器都实现统一的接口：

```typescript
interface StorageAdapter {
  // 读取数据
  get(key: string): Promise<any> | any;

  // 写入数据
  set(key: string, value: any, options?: StorageOptions): Promise<void> | void;

  // 删除数据
  delete(key: string): Promise<void> | void;

  // 检查键是否存在
  has(key: string): Promise<boolean> | boolean;

  // 获取所有键
  keys(): Promise<string[]> | string[];

  // 清空所有数据
  clear(): Promise<void> | void;
}

interface StorageOptions {
  ttl?: number; // 过期时间（秒）
  [key: string]: any;
}
```

## 🔗 ServiceContainer 集成

### 使用 createStorageManager 工厂函数

```typescript
import { ServiceContainer } from "@dreamer/service";
import { createStorageManager, StorageManager } from "@dreamer/storage";

// 创建服务容器
const container = new ServiceContainer();

// 注册 StorageManager
container.registerSingleton(
  "storage:main",
  () => createStorageManager({ name: "main" }),
);

// 获取 StorageManager
const manager = container.get<StorageManager>("storage:main");

// 使用存储
const fileStorage = manager.getFileStorage("uploads");
const kvStorage = manager.getKVStorage("cache");
```

### StorageManager API

| 方法                              | 说明                 |
| --------------------------------- | -------------------- |
| `getName()`                       | 获取管理器名称       |
| `setContainer(container)`         | 设置服务容器         |
| `getContainer()`                  | 获取服务容器         |
| `fromContainer(container, name?)` | 从服务容器获取实例   |
| `getFileStorage(name, basePath?)` | 获取或创建文件存储   |
| `getKVStorage(name, basePath?)`   | 获取或创建键值存储   |
| `hasFileStorage(name)`            | 检查文件存储是否存在 |
| `hasKVStorage(name)`              | 检查键值存储是否存在 |
| `removeFileStorage(name)`         | 移除文件存储         |
| `removeKVStorage(name)`           | 移除键值存储         |
| `getFileStorageNames()`           | 获取所有文件存储名称 |
| `getKVStorageNames()`             | 获取所有键值存储名称 |
| `clear()`                         | 清空所有存储实例     |

## 性能优化

- **批量操作**：支持批量读写，减少 I/O 操作
- **缓存机制**：内置 LRU 缓存，提高读取性能
- **异步操作**：所有操作都是异步的，不阻塞主线程
- **内存管理**：及时清理过期数据，避免内存泄漏

## 客户端支持

客户端存储支持请查看 [client/README.md](./client/README.md)。

## 📝 备注

- **服务端和客户端分离**：通过 `/client` 子路径明确区分服务端和客户端代码
- **统一接口**：服务端和客户端使用相同的 API 接口，降低学习成本
- **适配器模式**：支持多种存储后端，易于扩展
- **类型安全**：完整的 TypeScript 类型支持
- **无外部依赖**：纯 TypeScript 实现，不依赖外部库

---

## 📋 变更日志

### [1.2.0] - 2026-12-29

- **新增**：服务端 `KeyValueStorage` 和浏览器 `BrowserStorage` 可选
  `defaultTtl`、`maxSize`。过期项会从内存和底层存储删除。
- **变更**：`ttl`、`defaultTtl`、`maxSize` 适用于文件适配器、localStorage、
  sessionStorage、IndexedDB 和自定义适配器。`FileStorage` 仍然只存字节，不过期，
  也不限制条数。
- **修复**：IndexedDB 的 `get` 会保留存进去的 `0`、`false` 和 `""`。

完整历史见 [CHANGELOG.md](./CHANGELOG.md)。

## 📊 测试报告

- **日期**：2026-12-29
- **总计**：51 个用例，Deno、Bun、Node 均为 0 失败。Deno 连清理共 53。`src/`
  行覆盖率 79.4%。
- **详情**：[TEST_REPORT.md](./TEST_REPORT.md)

---

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

## 📄 许可证

Apache License 2.0 - 详见 [LICENSE](../../LICENSE)

---

<div align="center">

**Made with ❤️ by Dreamer Team**

</div>
