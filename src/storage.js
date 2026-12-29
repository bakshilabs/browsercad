// Project storage in IndexedDB: every project, plus timestamped snapshots of each
// one (version history). The model also mirrors the open project to localStorage
// synchronously on every change, so an edit survives even if the tab dies before
// the asynchronous IndexedDB write lands.

const DB_NAME = 'browsercad';
const SNAPSHOT_LIMIT = 50;

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class ProjectStore {
  async open() {
    if (!('indexedDB' in globalThis)) throw new Error('This browser has no IndexedDB');
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      db.createObjectStore('snapshots', { keyPath: 'key', autoIncrement: true }).createIndex('project', 'projectId');
    };
    this.db = await req(r);
    // Ask the browser not to evict this data under storage pressure. Not awaited:
    // some browsers show a permission prompt and saving must not wait for it.
    navigator.storage?.persist?.().catch(() => {});
  }

  store(name, mode = 'readonly') { return this.db.transaction(name, mode).objectStore(name); }

  /** Resolves only once the write transaction has actually committed. */
  write(names, fn) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction(names, 'readwrite');
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('Storage write failed'));
      fn(tx);
    });
  }

  async list() {
    const all = await req(this.store('projects').getAll());
    return all.map(({ id, name, updatedAt }) => ({ id, name, updatedAt })).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id) { return req(this.store('projects').get(id)); }

  all() { return req(this.store('projects').getAll()); }

  /** Atomic read-modify-write: fn gets the stored record (or undefined) and returns what to store. */
  update(id, fn) {
    let out;
    return this.write('projects', (tx) => {
      const st = tx.objectStore('projects');
      const g = st.get(id);
      g.onsuccess = () => { out = fn(g.result); if (out) st.put(out); };
    }).then(() => out);
  }

  put(project) { return this.write('projects', (tx) => tx.objectStore('projects').put(project)); }

  async remove(id) {
    const keys = await req(this.store('snapshots').index('project').getAllKeys(id));
    return this.write(['projects', 'snapshots'], (tx) => {
      tx.objectStore('projects').delete(id);
      for (const k of keys) tx.objectStore('snapshots').delete(k);
    });
  }

  async snapshots(projectId) {
    const all = await req(this.store('snapshots').index('project').getAll(projectId));
    return all.sort((a, b) => b.at - a.at);
  }

  /** Add a snapshot unless it is identical to the newest one; keep the most recent few dozen. */
  async addSnapshot(projectId, json, reason) {
    const existing = await this.snapshots(projectId);
    if (existing[0]?.json === json) return false;
    const drop = existing.slice(SNAPSHOT_LIMIT - 1).map((s) => s.key);
    await this.write('snapshots', (tx) => {
      tx.objectStore('snapshots').add({ projectId, at: Date.now(), reason, json });
      for (const k of drop) tx.objectStore('snapshots').delete(k);
    });
    return true;
  }
}
