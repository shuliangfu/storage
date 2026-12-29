/**
 * @fileoverview 客户端 IndexedDB：适配器本身，以及 BrowserStorage 的过期和条数上限
 */

import { describe, expect, it } from "@dreamer/test";
import { BrowserStorage, IndexedDBAdapter } from "../src/client/mod.ts";
import { installFakeIndexedDB } from "./fake-indexeddb.ts";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("IndexedDBAdapter", () => {
  it("能读写删除，并且保留 0、false 和空字符串", async () => {
    const restore = installFakeIndexedDB();
    try {
      const adapter = new IndexedDBAdapter({
        dbName: "adapter-" + Math.random().toString(36).slice(2),
        storeName: "box",
      });
      await adapter.set("flag", false);
      await adapter.set("zero", 0);
      await adapter.set("empty", "");
      expect(await adapter.get("flag")).toBe(false);
      expect(await adapter.get("zero")).toBe(0);
      expect(await adapter.get("empty")).toBe("");
      expect(await adapter.get("missing")).toBeNull();
      expect(await adapter.has("flag")).toBe(true);
      expect(await adapter.has("empty")).toBe(true);
      expect(await adapter.has("missing")).toBe(false);

      await adapter.delete("flag");
      expect(await adapter.get("flag")).toBeNull();
      expect(await adapter.keys()).toEqual(["zero", "empty"]);

      await adapter.clear();
      expect(await adapter.keys()).toEqual([]);
    } finally {
      restore();
    }
  });
});

describe("BrowserStorage indexedDB", () => {
  it("能存对象和 false，过期项会从 keys 里消失", async () => {
    const restore = installFakeIndexedDB();
    try {
      const storage = new BrowserStorage({
        adapter: "indexedDB",
        dbName: "browser-" + Math.random().toString(36).slice(2),
      });
      await storage.set("a", { n: 1 });
      expect(await storage.get("a")).toEqual({ n: 1 });

      await storage.set("flag", false);
      expect(await storage.get("flag")).toBe(false);
      expect(await storage.has("flag")).toBe(true);

      await storage.set("gone", "x", { ttl: -1 });
      expect(await storage.get("gone")).toBeNull();
      expect(await storage.keys()).not.toContain("gone");

      await storage.set("temp", "old", { ttl: 1 });
      await storage.set("keep", "yes");
      await delay(1200);
      const keys = await storage.keys();
      expect(keys).not.toContain("temp");
      expect(keys).toContain("keep");
      expect(keys).toContain("a");
      expect(await storage.get("keep")).toBe("yes");
    } finally {
      restore();
    }
  });

  it("超过 maxSize 时淘汰最久没使用的条目", async () => {
    const restore = installFakeIndexedDB();
    try {
      const storage = new BrowserStorage({
        adapter: "indexedDB",
        dbName: "lru-" + Math.random().toString(36).slice(2),
        maxSize: 2,
      });
      await storage.set("a", { n: 1 });
      await storage.set("b", "b");
      await storage.get("a");
      await storage.set("c", "c");
      expect(await storage.get("b")).toBeNull();
      expect(await storage.get("a")).toEqual({ n: 1 });
      expect(await storage.get("c")).toBe("c");
    } finally {
      restore();
    }
  });
});
