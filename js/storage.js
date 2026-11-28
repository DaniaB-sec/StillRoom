// StillRoom Local Persistence, Recovery, Sync Queue & Version History (IndexedDB)

const DB_NAME = "stillroom_db";
const DB_VERSION = 1;
const SETTINGS_KEY = "stillroom:page";
const FALLBACK_PREFIX = "stillroom:draft:";
const MAX_VERSIONS_PER_DRAFT = 25;

export class StillRoomStorage {
  constructor() {
    this.dbPromise = this.openDB();
  }

  openDB() {
    if (typeof indexedDB === "undefined") {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains("drafts")) {
            db.createObjectStore("drafts", { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains("syncQueue")) {
            db.createObjectStore("syncQueue", { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains("versions")) {
            const vs = db.createObjectStore("versions", {
              keyPath: "versionId",
              autoIncrement: true,
            });
            vs.createIndex("projectId", "projectId", { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn("IndexedDB open failed, using localStorage fallback:", req.error);
          resolve(null);
        };
      } catch (err) {
        console.warn("IndexedDB unavailable:", err);
        resolve(null);
      }
    });
  }

  async withStore(storeName, mode, fn) {
    const db = await this.dbPromise;
    if (!db) return null;
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        tx.oncomplete = () => resolve(req ? req.result : true);
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  // --------------------------------------------------------------------------
  // Per-Draft Local Persistence & Recovery
  // --------------------------------------------------------------------------
  async saveDraftLocal(draft) {
    const record = {
      id: draft.id,
      title: draft.title || "New Draft",
      content: draft.content ?? "",
      folderId: draft.folderId ?? null,
      customTitle: !!draft.customTitle,
      updatedAt: draft.updatedAt || new Date().toISOString(),
      syncedAt: draft.syncedAt || null,
      dirty: !!draft.dirty,
    };

    try {
      const res = await this.withStore("drafts", "readwrite", (s) => s.put(record));
      if (res !== null) return true;
    } catch (err) {
      console.warn("IndexedDB saveDraftLocal failed:", err);
    }

    // Fallback to per-draft localStorage
    try {
      localStorage.setItem(FALLBACK_PREFIX + record.id, JSON.stringify(record));
      return true;
    } catch (err) {
      console.error("Local storage fallback failed:", err);
      return false;
    }
  }

  async getDraftLocal(id) {
    if (!id) return null;
    try {
      const res = await this.withStore("drafts", "readonly", (s) => s.get(id));
      if (res) return res;
    } catch (err) {
      console.warn("IndexedDB getDraftLocal failed:", err);
    }

    try {
      const raw = localStorage.getItem(FALLBACK_PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  async getAllDraftsLocal() {
    try {
      const res = await this.withStore("drafts", "readonly", (s) => s.getAll());
      if (Array.isArray(res)) return res;
    } catch (_) {}

    const list = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(FALLBACK_PREFIX)) {
          const parsed = JSON.parse(localStorage.getItem(k));
          if (parsed) list.push(parsed);
        }
      }
    } catch (_) {}
    return list;
  }

  async deleteDraftLocal(id) {
    try {
      await this.withStore("drafts", "readwrite", (s) => s.delete(id));
    } catch (_) {}
    try {
      localStorage.removeItem(FALLBACK_PREFIX + id);
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // Pending Sync Queue (Project updates & Analytics events)
  // --------------------------------------------------------------------------
  async queueSyncItem(item) {
    const record = {
      id: item.id,
      type: item.type, // "project" | "stats"
      payload: item.payload,
      queuedAt: new Date().toISOString(),
    };
    try {
      await this.withStore("syncQueue", "readwrite", (s) => s.put(record));
      return true;
    } catch (err) {
      try {
        localStorage.setItem("stillroom:sync:" + record.id, JSON.stringify(record));
        return true;
      } catch (_) {
        return false;
      }
    }
  }

  async getSyncQueue() {
    try {
      const res = await this.withStore("syncQueue", "readonly", (s) => s.getAll());
      if (Array.isArray(res)) return res;
    } catch (_) {}

    const list = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("stillroom:sync:")) {
          const parsed = JSON.parse(localStorage.getItem(k));
          if (parsed) list.push(parsed);
        }
      }
    } catch (_) {}
    return list;
  }

  async removeSyncItem(id) {
    try {
      await this.withStore("syncQueue", "readwrite", (s) => s.delete(id));
    } catch (_) {}
    try {
      localStorage.removeItem("stillroom:sync:" + id);
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // Version History Snapshots
  // --------------------------------------------------------------------------
  async saveVersionSnapshot(projectId, title, content, reason = "auto") {
    if (!projectId || typeof content !== "string") return null;
    const versions = await this.getVersions(projectId);
    // Skip duplicate consecutive snapshot if content is identical
    if (versions.length > 0 && versions[0].content === content && reason === "auto") {
      return versions[0];
    }

    const record = {
      projectId,
      title: title || "New Draft",
      content,
      reason,
      createdAt: new Date().toISOString(),
    };

    try {
      const db = await this.dbPromise;
      if (db) {
        const versionId = await new Promise((resolve, reject) => {
          const tx = db.transaction("versions", "readwrite");
          const store = tx.objectStore("versions");
          const req = store.add(record);
          tx.oncomplete = () => resolve(req.result);
          tx.onerror = () => reject(tx.error);
        });
        await this.pruneVersions(projectId);
        return { ...record, versionId };
      }
    } catch (err) {
      console.warn("IndexedDB saveVersionSnapshot failed:", err);
    }

    // Fallback localStorage versions
    try {
      const key = `stillroom:versions:${projectId}`;
      const existing = JSON.parse(localStorage.getItem(key) || "[]");
      const entry = { ...record, versionId: Date.now() };
      existing.unshift(entry);
      localStorage.setItem(key, JSON.stringify(existing.slice(0, MAX_VERSIONS_PER_DRAFT)));
      return entry;
    } catch (_) {
      return null;
    }
  }

  async getVersions(projectId) {
    if (!projectId) return [];
    try {
      const db = await this.dbPromise;
      if (db) {
        const list = await new Promise((resolve, reject) => {
          const tx = db.transaction("versions", "readonly");
          const idx = tx.objectStore("versions").index("projectId");
          const req = idx.getAll(IDBKeyRange.only(projectId));
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        });
        return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }
    } catch (_) {}

    try {
      const raw = localStorage.getItem(`stillroom:versions:${projectId}`);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  async pruneVersions(projectId) {
    try {
      const all = await this.getVersions(projectId);
      if (all.length <= MAX_VERSIONS_PER_DRAFT) return;
      const toDelete = all.slice(MAX_VERSIONS_PER_DRAFT);
      const db = await this.dbPromise;
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction("versions", "readwrite");
        const store = tx.objectStore("versions");
        for (const v of toDelete) {
          store.delete(v.versionId);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // Settings Persistence (Separated from manuscript text!)
  // --------------------------------------------------------------------------
  static loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed?.settings || null;
      }
    } catch (_) {}
    return null;
  }

  static saveSettings(settings) {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          settings,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch (_) {}
  }
}
