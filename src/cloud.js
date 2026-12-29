// Account sync. The browser database stays the working copy (so editing never
// waits on the network); this pushes changes to the signed-in person's account
// and pulls changes made on their other devices. Every project carries the server
// revision it was last in step with, and the server only accepts a change based
// on its current revision, so two devices can never silently overwrite each other:
// the loser's work is kept as a "conflicted copy".
import { normalize, uid } from './model.js';

const PUSH_DELAY = 1500;
const POLL_EVERY = 60000;
const DELETES_KEY = 'browsercad.pendingDeletes';

/** Fingerprint of a project's saved JSON, used to tell real edits from re-saves. */
export function signature(json) {
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) | 0;
  return json.length + ':' + h;
}

const record = (id, server) => {
  const data = normalize(server.data);
  return { id, name: server.name, data, updatedAt: server.updatedAt, revision: server.revision, dirty: false, sig: signature(JSON.stringify(data)) };
};

export class Sync {
  /**
   * hooks: onState(), currentId(), canReplaceOpen(), flushOpen(), openSig(), onOpenReplaced(record, why), flash(msg)
   * mode: 'off' (no account service here) | 'on' | 'offline' | 'signed-out'
   */
  constructor(store, hooks) {
    this.store = store;
    this.hooks = hooks;
    this.mode = 'off';
    this.email = null;
    this.pending = new Set();
    this.timers = new Map();
    this.busy = Promise.resolve();
  }

  async api(method, path, body) {
    const headers = { accept: 'application/json' };
    if (body) headers['content-type'] = 'application/json';
    if (method !== 'GET') headers['x-browsercad'] = '1';
    const r = await fetch('/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual', cache: 'no-store' });
    // An expired sign-in shows up as a redirect to the login page.
    if (r.type === 'opaqueredirect' || r.status === 401) throw Object.assign(new Error('signed out'), { kind: 'signed-out' });
    if (!(r.headers.get('content-type') ?? '').includes('json')) throw Object.assign(new Error('no account service'), { kind: 'off' });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'request failed'), { status: r.status, body: j });
    return j;
  }

  fail(err) {
    if (err.kind === 'signed-out') this.mode = 'signed-out';
    else if (err.kind === 'off') this.mode = 'off';
    else if (err instanceof TypeError) this.mode = 'offline'; // fetch could not reach the network
    else console.error('Sync error', err);
    this.hooks.onState();
  }

  /** Run sync steps one at a time. */
  run(fn) {
    this.busy = this.busy.then(fn).catch((err) => this.fail(err));
    return this.busy;
  }

  async connect() {
    try {
      this.email = (await this.api('GET', '/me')).email;
      this.mode = 'on';
    } catch (err) { this.fail(err); }
    this.hooks.onState();
  }

  /** One sync round: reconnect if needed, send pending deletes, then reconcile with the account. */
  tick() {
    return this.run(async () => {
      if (this.mode !== 'on') await this.connect();
      if (this.mode !== 'on') return;
      await this.flushDeletes();
      await this.pull();
    });
  }

  async start() {
    if (!this.email) await this.connect();
    if (this.mode === 'off') return; // plain static hosting: local saving only
    await this.tick();
    setInterval(() => this.tick(), POLL_EVERY);
    addEventListener('online', () => this.tick());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick(); });
  }

  get state() {
    if (this.mode !== 'on') return this.mode;
    return this.pending.size ? 'syncing' : 'synced';
  }

  /** A project changed locally: push it shortly. */
  queue(id) {
    if (this.mode === 'off') return;
    this.pending.add(id);
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => this.run(() => this.push(id)), PUSH_DELAY));
    this.hooks.onState();
  }

  async push(id) {
    if (this.mode !== 'on') return;
    const local = await this.store.get(id);
    if (!local || !local.dirty) { this.pending.delete(id); this.hooks.onState(); return; }
    let res;
    try {
      res = await this.api('PUT', '/projects/' + id, { name: local.name, data: local.data, baseRevision: local.revision || 0 });
    } catch (err) {
      if (err.status === 409) return this.resolveConflict(id);
      throw err; // stays pending; retried on the next tick
    }
    // If more edits arrived while the request was in flight, keep the project dirty.
    const after = await this.store.update(id, (now) => now && { ...now, revision: res.revision, dirty: now.sig !== local.sig });
    if (after?.dirty) this.queue(id);
    else { this.pending.delete(id); this.hooks.onState(); }
  }

  async resolveConflict(id) {
    let server = null;
    try { server = await this.api('GET', '/projects/' + id); } catch (err) { if (err.status !== 404) throw err; }
    // Take the local state only now, after the network round trip. For the open project,
    // flush what is in memory and loop until the stored copy matches it exactly; the swap
    // below then follows that check with no pause in between, so no edit can slip through.
    const open = this.hooks.currentId() === id;
    let local;
    for (;;) {
      if (open) await this.hooks.flushOpen();
      local = await this.store.get(id);
      if (!local) return;
      if (!open || this.hooks.openSig() === local.sig) break;
    }
    const name = local.name + ' (conflicted copy)';
    const copy = { ...local, id: uid(), name, data: { ...local.data, settings: { ...local.data.settings, name } }, revision: 0, dirty: true, updatedAt: Date.now() };
    copy.sig = signature(JSON.stringify(normalize(copy.data)));
    const rec = server ? record(id, server) : null;
    if (open) this.hooks.onOpenReplaced(rec ?? copy);
    await this.store.put(copy);
    if (rec) await this.store.put(rec); else await this.store.remove(id);
    this.pending.delete(id);
    this.hooks.flash(`"${local.name}" was changed on another device. Your version is kept as "${name}".`);
    this.queue(copy.id);
  }

  async pull() {
    const { projects } = await this.api('GET', '/projects');
    const locals = new Map((await this.store.all()).map((p) => [p.id, p]));
    for (const remote of projects) {
      const local = locals.get(remote.id);
      locals.delete(remote.id);
      const open = this.hooks.currentId() === remote.id;
      if (remote.deleted) {
        // Deleted on another device. Unsaved local edits win and are re-uploaded as a new project.
        if (local && !local.dirty && !open) await this.store.remove(remote.id);
        else if (local?.dirty) this.queue(remote.id);
        continue;
      }
      if (local && (local.revision || 0) >= remote.revision) { if (local.dirty) this.queue(local.id); continue; }
      if (local?.dirty) { this.queue(local.id); continue; } // will be resolved as a conflict
      if (open && !this.hooks.canReplaceOpen()) continue;    // mid-edit: look again next time
      const rec = record(remote.id, await this.api('GET', '/projects/' + remote.id));
      // Edits may have been made while that was downloading: if so, leave it to the conflict path.
      const fresh = await this.store.get(remote.id);
      if (fresh?.dirty) { this.queue(remote.id); continue; }
      if (open) {
        // Checked and swapped without a pause, so an edit cannot land in between.
        if (!this.hooks.canReplaceOpen() || (fresh && this.hooks.openSig() !== fresh.sig)) continue;
        this.hooks.onOpenReplaced(rec, 'Updated from your other device');
      }
      await this.store.put(rec);
    }
    // Anything the account has never seen gets uploaded.
    for (const local of locals.values()) {
      if (local.revision) await this.store.update(local.id, (now) => now && { ...now, revision: 0, dirty: true });
      else if (!local.dirty) await this.store.update(local.id, (now) => now && { ...now, dirty: true });
      this.queue(local.id);
    }
    this.hooks.onState();
  }

  /** Delete from the account too (kept there as a recoverable tombstone). Survives being offline. */
  remove(id) {
    if (this.mode === 'off') return;
    const list = this.deletes();
    if (!list.includes(id)) list.push(id);
    try { localStorage.setItem(DELETES_KEY, JSON.stringify(list)); } catch { /* optional */ }
    this.pending.delete(id);
    this.run(() => this.flushDeletes());
  }

  deletes() {
    try { return JSON.parse(localStorage.getItem(DELETES_KEY) ?? '[]'); } catch { return []; }
  }

  async flushDeletes() {
    if (this.mode !== 'on') return;
    for (const id of this.deletes()) {
      await this.api('DELETE', '/projects/' + id);
      try { localStorage.setItem(DELETES_KEY, JSON.stringify(this.deletes().filter((x) => x !== id))); } catch { /* optional */ }
    }
  }

  versions(id) { return this.api('GET', `/projects/${id}/versions`).then((r) => r.versions); }
  version(id, vid) { return this.api('GET', `/projects/${id}/versions/${vid}`); }
}
