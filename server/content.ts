c.text !== null || changes.some(d => d.text !== null && [c, d].every(x => x.path.startsWith('methods/')) && nameOf/* The one door between the panel and the private content repo.
   GET  -> every Markdown file, for people listed in public.members
   POST -> saves a set of files as one commit, for owners only
   The AIs come through the "mcp" function, which asks here with the person's own access.
   The GitHub key lives in the project's secrets (GITHUB_TOKEN) and never leaves this function. */
import { withSupabase } from 'npm:@supabase/server@1'

const OWNER = 'amirpvf', NAME = 'content-conscious', BRANCH = 'main'
const REPO = `/repos/${OWNER}/${NAME}`
const MAX_FILES = 500, MAX_TEXT = 2_000_000

class Fail extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) { super(code) }
}

async function github(path: string, init: RequestInit = {}) {
  const token = Deno.env.get('GITHUB_TOKEN')
  if (!token) throw new Fail(503, 'not-connected')
  const res = await fetch('https://api.github.com' + path, {
    ...init,
    headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/vnd.github+json', 'User-Agent': 'content-panel' }
  })
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    console.error('github refused', res.status, path.split('?')[0])
    throw new Fail(503, 'key-refused')
  }
  if (!res.ok) { console.error('github failed', res.status, path.split('?')[0]); throw new Fail(502, 'github') }
  return res.json()
}
async function graphql(query: string, variables: Record<string, unknown>) {
  const out = await github('/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) })
  if (out.errors?.length) {
    const kinds = out.errors.map((e: { type?: string }) => e.type)
    console.error('github graphql', JSON.stringify(out.errors.map((e: { type?: string; message?: string }) => [e.type, e.message])))
    if (kinds.includes('STALE_DATA')) throw new Fail(409, 'moved')
    if (kinds.includes('FORBIDDEN') || kinds.includes('NOT_FOUND')) throw new Fail(503, 'key-refused')
    throw new Fail(502, 'github')
  }
  return out.data
}

const bytes = (text: string) => new TextEncoder().encode(text)
function base64(data: Uint8Array) {
  let s = ''
  for (let i = 0; i < data.length; i += 32768) s += String.fromCharCode(...data.subarray(i, i + 32768))
  return btoa(s)
}
/* The id git gives to a file's content. */
async function blobId(text: string) {
  const body = bytes(text), head = bytes(`blob ${body.length}\0`), all = new Uint8Array(head.length + body.length)
  all.set(head); all.set(body, head.length)
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(b => b.toString(16).padStart(2, '0')).join('')
}

async function snapshot() {
  const ref = await github(`${REPO}/git/ref/heads/${BRANCH}`)
  const commit: string = ref.object.sha
  const tree = await github(`${REPO}/git/trees/${commit}?recursive=1`)
  if (tree.truncated) throw new Fail(502, 'too-big')
  const ids = new Map<string, string>()
  for (const e of tree.tree) if (e.type === 'blob' && e.path.endsWith('.md')) ids.set(e.path, e.sha)
  return { commit, ids }
}

async function readAll() {
  const { commit, ids } = await snapshot()
  const texts = new Map<string, string>(), wanted = [...new Set(ids.values())]
  for (let i = 0; i < wanted.length; i += 80) {
    const part = wanted.slice(i, i + 80)
    const fields = part.map((id, n) => `f${n}: object(oid: "${id}") { ... on Blob { text isTruncated } }`).join(' ')
    const data = await graphql(`query($o: String!, $n: String!) { repository(owner: $o, name: $n) { ${fields} } }`, { o: OWNER, n: NAME })
    if (!data.repository) throw new Fail(503, 'key-refused')
    for (const [n, id] of part.entries()) {
      const f = data.repository[`f${n}`]
      if (f && typeof f.text === 'string' && !f.isTruncated) { texts.set(id, f.text); continue }
      const raw = await github(`${REPO}/git/blobs/${id}`)
      texts.set(id, new TextDecoder().decode(Uint8Array.from(atob(raw.content.replace(/\s/g, '')), c => c.charCodeAt(0))))
    }
  }
  const files: Record<string, { text: string; id: string }> = {}
  for (const [path, id] of ids) files[path] = { text: texts.get(id) ?? '', id }
  return { commit, files }
}

type Change = { path: string; text: string | null; was: string | null }
/* The panel may change content only. The rules files (AGENTS.md and the like) stay out of its reach. */
function checked(input: unknown): Change[] {
  const list = (input as { changes?: unknown })?.changes
  if (!Array.isArray(list) || !list.length || list.length > MAX_FILES) throw new Fail(400, 'bad-request')
  const seen = new Set<string>()
  return list.map(c => {
    const path = c?.path, parts = typeof path === 'string' ? path.split('/') : []
    const good = /^(formats|methods|projects)$/.test(parts[0] ?? '') && parts.length > 1 && path.endsWith('.md') &&
      !/[\\\0-\x1f]/.test(path) && parts.every((p: string) => p && p !== '.' && p !== '..') && !seen.has(path)
    const text = c?.text ?? null, was = c?.was ?? null
    if (!good || (text !== null && (typeof text !== 'string' || text.length > MAX_TEXT)) || (was !== null && typeof was !== 'string')) throw new Fail(400, 'bad-request')
    seen.add(path)
    return { path, text, was }
  })
}
/* An app may move a method to another category, never remove anything. */
const nameOf = (path: string) => path.split('/').pop()
const onlyMoves = (changes: Change[]) => changes.every(c => c.text !== null || changes.some(d => d.text !== null &&
  [c, d].every(x => x.path.startsWith('methods/')) && nameOf(d.path) === nameOf(c.path)))
function headline(changes: Change[], by: string) {
  const dirs = changes.map(c => c.path.split('/').slice(0, -1))
  let shared = dirs[0]
  for (const d of dirs) { let n = 0; while (n < shared.length && shared[n] === d[n]) n++; shared = shared.slice(0, n) }
  const where = changes.length === 1 ? changes[0].path : shared.join('/') || 'content'
  const saved = changes.filter(c => c.text !== null).length, gone = changes.length - saved
  return `[${by}] ${where}: ${[saved && `${saved} saved`, gone && `${gone} removed`].filter(Boolean).join(', ')}`
}
async function saveAll(changes: Change[], by: string) {
  for (let attempt = 1; ; attempt++) {
    const { commit, ids } = await snapshot()
    /* Someone else (an AI, another device) may have changed the same file since it was read. */
    const clash = changes.filter(c => (ids.get(c.path) ?? null) !== c.was).map(c => c.path)
    if (clash.length) throw new Fail(409, 'conflict', { paths: clash })
    const additions = changes.filter(c => c.text !== null).map(c => ({ path: c.path, contents: base64(bytes(c.text!)) }))
    const deletions = changes.filter(c => c.text === null && c.was !== null).map(c => ({ path: c.path }))
    const saved: Record<string, string | null> = {}
    for (const c of changes) saved[c.path] = c.text === null ? null : await blobId(c.text)
    if (!additions.length && !deletions.length) return { commit, saved }
    try {
      const data = await graphql('mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }', {
        input: {
          branch: { repositoryNameWithOwner: `${OWNER}/${NAME}`, branchName: BRANCH },
          expectedHeadOid: commit, message: { headline: headline(changes, by) }, fileChanges: { additions, deletions }
        }
      })
      return { commit: data.createCommitOnBranch.commit.oid, saved }
    } catch (e) {
      /* Another commit landed in between: look again, unless that keeps happening. */
      if (!(e instanceof Fail && e.code === 'moved' && attempt < 3)) throw e
    }
  }
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    try {
      /* A connected app carries its own id. Its access ends the moment the person disconnects it. */
      const app = ctx.jwtClaims?.client_id
      if (app) {
        const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
        const { error: ended } = await ctx.supabase.auth.getUser(token)
        if (ended) throw new Fail(401, 'signed-out')
      }
      const { data: member, error } = await ctx.supabase.from('members').select('role').maybeSingle()
      if (error) { console.error('members', error.message); throw new Fail(500, 'server') }
      if (!member) throw new Fail(403, 'no-access')
      if (req.method === 'GET') return Response.json({ role: member.role, ...(await readAll()) })
      if (req.method !== 'POST') throw new Fail(405, 'bad-request')
      if (member.role !== 'owner') throw new Fail(403, 'read-only')
      const body = await req.json().catch(() => null)
      const changes = checked(body), by = typeof body.by === 'string' && /^[a-z0-9]{2,20}$/.test(body.by) ? body.by : 'panel'
      if (app && !onlyMoves(changes)) throw new Fail(403, 'read-only')
      return Response.json(await saveAll(changes, by))
    } catch (e) {
      if (e instanceof Fail) return Response.json({ error: e.code, ...e.extra }, { status: e.status })
      console.error(e)
      return Response.json({ error: 'server' }, { status: 500 })
    }
  })
}
