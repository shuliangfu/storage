/**
 * 内存版 IndexedDB。Deno / Bun / Node 测试里没有浏览器 IndexedDB。
 * 只覆盖 storage client 实际调用的那几个方法。
 */

interface FakeRequest {
  result: unknown;
  error: Error | null;
  onsuccess: ((ev: { target: FakeRequest }) => void) | null;
  onerror: ((ev: { target: FakeRequest }) => void) | null;
  onupgradeneeded: ((ev: { target: FakeRequest }) => void) | null;
}

function createRequest(): FakeRequest {
  return {
    result: undefined,
    error: null,
    onsuccess: null,
    onerror: null,
    onupgradeneeded: null,
  };
}

function succeed(request: FakeRequest, result: unknown): void {
  queueMicrotask(() => {
    request.result = result;
    request.onsuccess?.({ target: request });
  });
}

/**
 * 装上假的 indexedDB。返回还原函数。
 * 每次调用都是一块新的内存，库名互不影响。
 */
export function installFakeIndexedDB(): () => void {
  const databases = new Map<
    string,
    { version: number; stores: Map<string, Map<string, unknown>> }
  >();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");

  const indexedDB = {
    open(name: string, version = 1): FakeRequest {
      const request = createRequest();
      queueMicrotask(() => {
        let record = databases.get(name);
        const oldVersion = record?.version ?? 0;
        if (!record) {
          record = { version: 0, stores: new Map() };
          databases.set(name, record);
        }
        const db = createDatabase(record);
        request.result = db;
        if (version > oldVersion) {
          record.version = version;
          request.onupgradeneeded?.({ target: request });
        }
        request.onsuccess?.({ target: request });
      });
      return request;
    },
  };

  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    writable: true,
    value: indexedDB,
  });

  return () => {
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else delete (globalThis as { indexedDB?: unknown }).indexedDB;
  };
}

function createDatabase(record: {
  version: number;
  stores: Map<string, Map<string, unknown>>;
}): {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): void;
  transaction(
    names: string[],
    _mode?: string,
  ): { objectStore(name: string): FakeStore };
  onclose: (() => void) | null;
  close(): void;
} {
  return {
    objectStoreNames: {
      contains(name: string) {
        return record.stores.has(name);
      },
    },
    createObjectStore(name: string) {
      if (!record.stores.has(name)) record.stores.set(name, new Map());
    },
    transaction(names: string[]) {
      const storeName = names[0] ?? "";
      const rows = record.stores.get(storeName);
      return {
        objectStore() {
          if (!rows) throw new Error(`missing object store: ${storeName}`);
          return createStore(rows);
        },
      };
    },
    onclose: null,
    close() {},
  };
}

interface FakeStore {
  get(key: string): FakeRequest;
  put(value: unknown, key: string): FakeRequest;
  delete(key: string): FakeRequest;
  clear(): FakeRequest;
  getAllKeys(): FakeRequest;
}

function createStore(rows: Map<string, unknown>): FakeStore {
  return {
    get(key) {
      const request = createRequest();
      succeed(request, rows.get(String(key)));
      return request;
    },
    put(value, key) {
      rows.set(String(key), value);
      const request = createRequest();
      succeed(request, key);
      return request;
    },
    delete(key) {
      rows.delete(String(key));
      const request = createRequest();
      succeed(request, undefined);
      return request;
    },
    clear() {
      rows.clear();
      const request = createRequest();
      succeed(request, undefined);
      return request;
    },
    getAllKeys() {
      const request = createRequest();
      succeed(request, [...rows.keys()]);
      return request;
    },
  };
}
