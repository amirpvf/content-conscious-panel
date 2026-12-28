/* Where the files come from and where changes go.
   Signed in: the private repo, through the project's "content" function.
   Preview on this computer (data.js is loaded): this browser only.
   Both offer the same: all, read, open, save, plus the sign-in calls. */
(() => {
'use strict';

/* This key is made to be public: it only lets a page ask, and sign-in decides the answer. */
const PROJECT = 'https://pwyxflddsitytjbynijp.supabase.co';
const PUBLIC_KEY = 'sb_publishable_1bckUSKaJ3bgf4Se06x5fQ_VKKbGbsl';
/* The address an AI app is given to connect to (server/mcp). */
const DOOR = PROJECT + '/functions/v1/mcp';

function preview(base) {
  const KEY = 'content-conscious-changes';
  let changes = {};
  try { changes = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { changes = {}; }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(changes)); return true; } catch (e) { return false; } };
  return {
    local: true, role: 'owner', door: DOOR,
    async connections() { return { ok: true, list: [] }; },
    all() {
      const out = { ...base };
      for (const [p, t] of Object.entries(changes)) { if (t === null) delete out[p]; else out[p] = t; }
      return out;
    },
    read: p => p in changes ? changes[p] : base[p],
    async open() { return { ok: true, fresh: false }; },
    async save(writes) {
      for (const [p, t] of writes) { if (t === null && !(p in base)) delete changes[p]; else changes[p] = t; }
      return keep() ? { ok: true } : { ok: false, code: 'browser' };
    },
    changed: () => Object.keys(changes).length
  };
}

function online() {
  if (!window.supabase) return { broken: true, all: () => ({}), read: () => undefined };
  const client = window.supabase.createClient(PROJECT, PUBLIC_KEY);
  let files = {}, ids = {}, commit = '', turn = 0;
  const forget = () => { files = {}; ids = {}; commit = ''; me.role = ''; turn++; };
  async function call(options) {
    const { data, error } = await client.functions.invoke('content', options);
    if (!error) return { ok: true, data };
    if (!error.context || !error.context.status) return { ok: false, code: 'offline' };
    let body = {};
    try { body = await error.context.json(); } catch (e) { /* no details came with it */ }
    return { ok: false, code: error.context.status === 401 ? 'signed-out' : typeof body.error === 'string' ? body.error : 'server' };
  }
  const me = {
    local: false, role: '', door: DOOR,
    all: () => ({ ...files }),
    read: p => files[p],
    async signedIn() { const { data } = await client.auth.getSession(); return !!data.session; },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (!error) return { ok: true };
      return { ok: false, code: error.status === 429 ? 'wait' : error.status >= 400 && error.status < 500 ? 'wrong' : 'offline' };
    },
    /* This device only; other devices stay signed in. */
    async signOut() { await client.auth.signOut({ scope: 'local' }); forget(); },
    onSignedOut(run) { client.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') { forget(); run(); } }); },
    /* An app asks to connect: who asks, where the answer goes, and what the person says. */
    async asked(id) {
      const { data, error } = await client.auth.oauth.getAuthorizationDetails(id);
      if (error || !data) return { ok: false, code: error && !error.status ? 'offline' : error && error.status === 401 ? 'signed-out' : 'gone' };
      return data.authorization_id ? { ok: true, name: (data.client && data.client.name) || '', to: data.redirect_uri || '' } : { ok: true, back: data.redirect_url };
    },
    async answer(id, yes) {
      const { data, error } = await client.auth.oauth[yes ? 'approveAuthorization' : 'denyAuthorization'](id, { skipBrowserRedirect: true });
      return error || !data ? { ok: false, code: error && !error.status ? 'offline' : 'gone' } : { ok: true, back: data.redirect_url };
    },
    async connections() {
      const { data, error } = await client.auth.oauth.listGrants();
      if (error) return { ok: false };
      return { ok: true, list: (Array.isArray(data) ? data : data.grants || []).map(g => ({ id: g.client.id, name: g.client.name || '', since: g.granted_at || '' })) };
    },
    async disconnect(id) { const { error } = await client.auth.oauth.revokeGrant({ clientId: id }); return !error; },
    /* An answer that a later save, open or sign-out has overtaken is dropped. */
    async open(wanted) {
      const mine = ++turn, r = await call({ method: 'GET' });
      if (!r.ok) return r;
      if (mine !== turn || (wanted && !wanted())) return { ok: true, fresh: false };
      const fresh = r.data.commit !== commit;
      commit = r.data.commit; me.role = r.data.role; files = {}; ids = {};
      for (const [p, f] of Object.entries(r.data.files)) { files[p] = f.text; ids[p] = f.id; }
      return { ok: true, fresh };
    },
    async save(writes) {
      turn++;
      const r = await call({ method: 'POST', body: { changes: writes.map(([path, text]) => ({ path, text, was: ids[path] || null })) } });
      if (!r.ok) return r;
      commit = r.data.commit;
      for (const [p, t] of writes) { if (t === null) { delete files[p]; delete ids[p]; } else { files[p] = t; ids[p] = r.data.saved[p]; } }
      return { ok: true };
    }
  };
  return me;
}

window.CC_STORE = window.CC_FILES ? preview({ ...window.CC_FILES }) : online();
})();
