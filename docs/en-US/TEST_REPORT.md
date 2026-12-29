# 📊 Test Report — @dreamer/storage

## 📋 Overview

| Item                 | Details                            |
| -------------------- | ---------------------------------- |
| **Package version**  | `@dreamer/storage@1.2.0`           |
| **Service version**  | `@dreamer/service@1.1.0`           |
| **Test date**        | 2026-12-29                         |
| **Test framework**   | `@dreamer/test@^1.2.3`             |
| **Test environment** | Deno 2.9+ / Bun 1.3+ / Node.js 22+ |
| **Total tests**      | 53 (Deno) / 51 (Bun) / 51 (Node)   |
| **Passed**           | 53 / 51 / 51                       |
| **Failed**           | 0 / 0 / 0                          |
| **Line coverage**    | 79.4% of `src/`                    |

> 51 cases across 2 files. Deno also runs one `@dreamer/test` cleanup step per
> file, so its total is 53. Bun and Node count the 51 cases. **0 failures** on
> all three runtimes.

## 📁 Test files

| File                             | Test count |
| -------------------------------- | ---------- |
| `tests/mod.test.ts`              | 48         |
| `tests/client-indexeddb.test.ts` | 3          |

## ✅ Test case details

### Storage

#### FileStorageAdapter (6 tests)

| Test name                               | Status |
| --------------------------------------- | ------ |
| Should create adapter                   | ✅     |
| Should write and read data              | ✅     |
| Should check if key exists              | ✅     |
| Should delete data                      | ✅     |
| Should list all keys                    | ✅     |
| Should support prefix filter (dir path) | ✅     |

#### FileStorage (10 tests)

| Test name                        | Status |
| -------------------------------- | ------ |
| Should create FileStorage        | ✅     |
| Should write and read string     | ✅     |
| Should write and read object     | ✅     |
| Should write and read Uint8Array | ✅     |
| Should check if file exists      | ✅     |
| Should delete file               | ✅     |
| Should list all files            | ✅     |
| Should create directory          | ✅     |
| Should delete directory          | ✅     |
| Should support custom adapter    | ✅     |

#### KeyValueStorage (14 tests)

| Test name                                          | Status |
| -------------------------------------------------- | ------ |
| Should create KeyValueStorage                      | ✅     |
| Should set and get value                           | ✅     |
| Should support object value                        | ✅     |
| Should support TTL expiry                          | ✅     |
| Expired key is gone from keys, permanent key stays | ✅     |
| A value that is already expired is not stored      | ✅     |
| maxSize drops the least recently used key          | ✅     |
| Should check if key exists                         | ✅     |
| Should delete key                                  | ✅     |
| Should get all keys                                | ✅     |
| Should clear all data                              | ✅     |
| Should support batch set                           | ✅     |
| Should support batch get                           | ✅     |
| Should support custom adapter                      | ✅     |

### Browser IndexedDB (3 tests)

| Test name                                            | Status |
| ---------------------------------------------------- | ------ |
| Read, write, delete; keep 0, false, and ""           | ✅     |
| Object and false round-trip; expired key leaves keys | ✅     |
| maxSize drops the least recently used key            | ✅     |

### StorageManager (9 tests)

| Test name                              | Status |
| -------------------------------------- | ------ |
| Should create StorageManager instance  | ✅     |
| Should get default manager name        | ✅     |
| Should get custom manager name         | ✅     |
| Should get or create file storage      | ✅     |
| Should get or create key-value storage | ✅     |
| Should check if storage exists         | ✅     |
| Should remove storage                  | ✅     |
| Should get all storage names           | ✅     |
| Should clear all storage instances     | ✅     |

### StorageManager ServiceContainer integration (4 tests)

| Test name                                           | Status |
| --------------------------------------------------- | ------ |
| Should set and get service container                | ✅     |
| Should get StorageManager from container            | ✅     |
| Should return undefined when service does not exist | ✅     |
| Should support multiple StorageManager instances    | ✅     |

### createStorageManager factory (5 tests)

| Test name                             | Status |
| ------------------------------------- | ------ |
| Should create StorageManager instance | ✅     |
| Should use default name               | ✅     |
| Should use custom name                | ✅     |
| Should be registerable in container   | ✅     |
| Should support custom path            | ✅     |

## 📈 Coverage

| Module                       | Test count | Status  |
| ---------------------------- | ---------- | ------- |
| FileStorageAdapter           | 6          | ✅ Done |
| FileStorage                  | 10         | ✅ Done |
| KeyValueStorage              | 14         | ✅ Done |
| BrowserStorage IndexedDB     | 3          | ✅ Done |
| StorageManager               | 9          | ✅ Done |
| ServiceContainer integration | 4          | ✅ Done |
| createStorageManager factory | 5          | ✅ Done |

## 🎯 Conclusion

- ✅ All three runtimes (Deno/Bun/Node) passed: 53 / 51 / 51, 0 failures
- ✅ IndexedDB keeps `0`, `false`, and `""`; ttl and maxSize apply on that
  adapter too
- ✅ File storage adapter behavior covered
- ✅ File storage behavior covered
- ✅ Key-value storage behavior covered
- ✅ StorageManager behavior covered
- ✅ ServiceContainer integration covered
- ✅ Factory tests covered

---

_Test report last updated: 2026-12-29 (v1.2.0, three-runtime verification)_
