/* The door for AIs: Claude, ChatGPT, Gemini and any other app that speaks MCP.
   Signing in goes through the project's own OAuth server, so an app only gets in after
   the person says yes on the panel's page. Reading and saving go through the "content"
   function with that person's own access; this function holds no key.
   Three files make up this function: index.ts, tools.js and the panel's own files.js. */
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.6.0'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@^4.3.6'
import './files.js'
import { GUIDE, TOOLS } from './tools.js'

const SAY: Record<string, string> = {
  'no-access': 'This account has no access to the panel.',
  'read-only': 'This account can only look; it cannot save.',
  'signed-out': 'The connection has ended. Ask the person to connect this app again.',
  'key-refused': 'GitHub did not accept the panel\'s key. It may have expired; tell Amir.',
  conflict: 'Someone else kept changing the same file. Try again in a moment.'
}
class Refused extends Error { constructor(public code: string) { super(SAY[code] || 'The store could not be reached. Nothing was saved; try again.') } }

type Files = Record<string, { text: string; id: string }>
// deno-lint-ignore no-explicit-any
async function content(supabase: any, options: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('content', options)
  if (!error) return data
  const res = error.context
  let code = ''
  try { code = (await res.json()).error } catch { /* no details came with it */ }
  code = res?.status === 401 ? 'signed-out' : typeof code === 'string' ? code : 'server'
  console.error('content', res?.status, code)
  throw new Refused(code)
}
/* The day as Amir's calendar has it; the server's own clock is UTC. */
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: Deno.env.get('TIME_ZONE') || 'UTC' }).format(new Date())

// deno-lint-ignore no-explicit-any
async function use(tool: any, args: any, supabase: any): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const { files } = await content(supabase, { method: 'GET' }) as { files: Files }
    const texts = Object.fromEntries(Object.entries(files).map(([p, f]) => [p, f.text]))
    const { text, writes = [] } = tool.run(texts, args, today())
    if (!writes.length) return text
    try {
      await content(supabase, { method: 'POST', body: { by: args.ai, changes: writes.map(([path, now]: [string, string | null]) => ({ path, text: now, was: files[path]?.id ?? null })) } })
      return text
    } catch (e) {
      /* The file changed in between: start again from what is there now, so nobody's words are lost. */
      if (!(e instanceof Refused && e.code === 'conflict' && attempt < 3)) throw e
    }
  }
}

export default {
  fetch: withOAuthProtectedResource(withSupabase({ auth: 'user' }, (req, ctx) => createMcpHandler(() => {
    const server = new McpServer({ name: 'content-conscious', title: 'Content Conscious', version: '1.0.0' }, { instructions: GUIDE })
    for (const tool of TOOLS) {
      server.registerTool(tool.name, {
        title: tool.title, description: tool.about, inputSchema: z.object(tool.input(z)),
        annotations: { title: tool.title, readOnlyHint: !tool.write, destructiveHint: false, idempotentHint: !tool.write, openWorldHint: false }
      }, async (args: unknown) => ({ content: [{ type: 'text' as const, text: await use(tool, args, ctx.supabase) }] }))
    }
    return server
  }, { onerror: e => console.error('mcp', e.message) }).fetch(req)))
}
