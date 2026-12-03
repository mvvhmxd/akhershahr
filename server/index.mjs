// One origin for the built game (dist/) and the room API. Node ESM, node:http only, no dependencies.
// Run: `pnpm run server` (after `pnpm run build`). Env: PORT (8787), ROOM_TTL (seconds), optional ANTHROPIC_API_KEY / AI_MODEL / AI_BASE_URL (AI proxy). Protocol: server/PROTOCOL.md.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream'
import { stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONFIG, RoomError, createRooms } from './rooms.mjs'
import { AI_LIMITS, createAiService } from './ai.mjs'

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
}
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/**
 * Starts the server. Options: `port` (0 = any free port), `config` (replacement for rooms CONFIG), `distDir`.
 * Resolves to `{ server, port, rooms, close() }`.
 */
export async function startServer({ port = Number(process.env.PORT) || 8787, config = CONFIG, distDir = join(ROOT, 'dist'), env = process.env } = {}) {
  const ai = createAiService({ env, rate: config.aiRateLimit ?? AI_LIMITS.rate })
  /** room code -> Set<{res, playerId}> */
  const streams = new Map()
  const send = (res, data) => res.write(`event: state\ndata: ${JSON.stringify(data)}\n\n`)
  const rooms = createRooms({
    config,
    onChange: room => {
      const set = streams.get(room.code)
      if (!set) return
      const data = rooms.stateOf(room)
      for (const s of set) send(s.res, data)
    },
  })
  const hits = new Map() // ip -> { n, reset }

  const limited = ip => {
    const t = Date.now()
    let h = hits.get(ip)
    if (!h || t > h.reset) hits.set(ip, (h = { n: 0, reset: t + config.rateLimit.windowMs }))
    return ++h.n > config.rateLimit.max
  }
  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    res.end(JSON.stringify(body))
  }
  const readBody = (req, maxBytes = config.bodyMaxBytes) => new Promise((ok, no) => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size > maxBytes) { no(new RoomError(413, 'body_too_large')); req.pause(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!size) return ok({})
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('shape')
        ok(v)
      } catch { no(new RoomError(400, 'bad_json')) }
    })
    req.on('error', no)
  })

  function events(req, res, code, playerId) {
    const room = rooms.get(code) // 404 if unknown
    rooms.stream(code, playerId, +1) // 404 if the player is unknown
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' })
    res.write('retry: 2000\n\n')
    const entry = { res, playerId }
    if (!streams.has(room.code)) streams.set(room.code, new Set())
    streams.get(room.code).add(entry)
    send(res, rooms.stateOf(room))
    const ka = setInterval(() => res.write(': ka\n\n'), config.keepAliveMs)
    res.on('close', () => {
      clearInterval(ka)
      streams.get(room.code)?.delete(entry)
      if (rooms.rooms.has(room.code)) rooms.stream(room.code, playerId, -1)
    })
  }

  async function api(req, res, url, ip) {
    if (limited(ip)) { res.setHeader('retry-after', '10'); throw new RoomError(429, 'rate_limited') }
    const parts = url.pathname.split('/').filter(Boolean) // api rooms [code] [action]
    const [, , code, action] = parts
    if (req.method === 'GET' && code && action === 'events') return events(req, res, code, url.searchParams.get('playerId'))
    if (req.method === 'GET' && code && !action) return json(res, 200, rooms.stateOf(rooms.get(code)))
    if (req.method !== 'POST') throw new RoomError(405, 'method_not_allowed')
    const body = await readBody(req)
    if (!code && parts.length === 2) return json(res, 201, rooms.create())
    if (code && action === 'join') return json(res, 200, rooms.join(code, body))
    if (code && action === 'start') return json(res, 200, rooms.start(code, body.hostToken))
    if (code && action === 'finish') return json(res, 200, rooms.finish(code, body.hostToken))
    if (code && action === 'progress') return json(res, 200, rooms.progress(code, body))
    if (code && action === 'week') return json(res, 200, rooms.week(code, body))
    throw new RoomError(404, 'not_found')
  }

  /** /api/ai/status and /api/ai/line (story 004). Own rate limit and body cap; oversized input is a 400. */
  async function aiApi(req, res, url, ip) {
    if (url.pathname === '/api/ai/status') {
      if (req.method !== 'GET') throw new RoomError(405, 'method_not_allowed')
      return json(res, 200, ai.status())
    }
    if (url.pathname !== '/api/ai/line') throw new RoomError(404, 'not_found')
    if (req.method !== 'POST') throw new RoomError(405, 'method_not_allowed')
    if (ai.limited(ip)) { res.setHeader('retry-after', '30'); throw new RoomError(429, 'rate_limited') }
    const body = await readBody(req, AI_LIMITS.bodyMaxBytes).catch(err => { throw err.status === 413 ? new RoomError(400, 'too_large') : err })
    return json(res, 200, await ai.line(body))
  }

  async function files(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new RoomError(405, 'method_not_allowed')
    let rel
    try { rel = decodeURIComponent(url.pathname) } catch { throw new RoomError(400, 'bad_path') }
    if (rel.endsWith('/')) rel += 'index.html'
    const path = normalize(join(distDir, rel))
    if (path !== distDir && !path.startsWith(distDir + sep)) throw new RoomError(403, 'forbidden')
    let file = path
    let info = await stat(file).catch(() => null)
    if (info?.isDirectory()) { file = join(path, 'index.html'); info = await stat(file).catch(() => null) }
    if (!info) throw new RoomError(404, 'not_found')
    res.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': info.size,
      'x-content-type-options': 'nosniff', 'cache-control': extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600',
    })
    if (req.method === 'HEAD') return res.end()
    pipeline(createReadStream(file), res, () => {}) // closes the file if the phone aborts the download
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x')
      // Behind Render the proxy APPENDS the real client address, so the LAST X-Forwarded-For entry is trustworthy; earlier ones are client-supplied.
      const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim() || req.socket.remoteAddress || '?'
      if (url.pathname === '/healthz') return json(res, 200, { ok: true, rooms: rooms.rooms.size })
      if (url.pathname === '/api/ai' || url.pathname.startsWith('/api/ai/')) return await aiApi(req, res, url, ip)
      if (url.pathname.startsWith('/api/rooms')) return await api(req, res, url, ip)
      await files(req, res, url)
    } catch (err) {
      if (res.headersSent) return res.end()
      if (err instanceof RoomError) return json(res, err.status, { error: err.error })
      console.error('request failed', err)
      json(res, 500, { error: 'server_error' })
    }
  })
  const timer = setInterval(() => {
    for (const code of rooms.sweep(room => (streams.get(room.code)?.size ?? 0) > 0)) {
      for (const s of streams.get(code) ?? []) s.res.end()
      streams.delete(code)
    }
    ai.sweep()
    const t = Date.now()
    for (const [ip, h] of hits) if (t > h.reset) hits.delete(ip)
  }, config.sweepMs)
  timer.unref()

  await new Promise((ok, no) => { server.once('error', no); server.listen(port, ok) })
  return {
    server, rooms, port: server.address().port,
    close: () => new Promise(ok => {
      clearInterval(timer)
      for (const set of streams.values()) for (const s of set) s.res.end()
      server.close(() => ok())
      server.closeAllConnections?.()
    }),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await startServer()
  console.log(`End of the Month server on http://localhost:${port} (rooms expire after ${CONFIG.ttlMs / 1000}s idle)`)
}
