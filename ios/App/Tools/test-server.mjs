// The game server on this machine for the app's room and live-line tests. Nothing public is contacted.
//   node ios/App/Tools/test-server.mjs        game on :8799 (through a proxy that can cut the line), control on :8798
// A second game on :8797 stops waiting for away players after a second, for rooms that finish by themselves.
// Control: GET /cut drops every connection and refuses new ones; GET /restore lets them through again.
// Live lines are answered by a stand-in model, so no AI key or account is involved.
import { createServer } from 'node:http'
import net from 'node:net'
import { startServer } from '../../../server/index.mjs'
import { CONFIG } from '../../../server/rooms.mjs'

const PORT = Number(process.env.PORT) || 8799
const CONTROL = Number(process.env.CONTROL_PORT) || PORT - 1

const model = createServer((req, res) => {
  let body = ''
  req.on('data', c => { body += c })
  req.on('end', () => {
    const arabic = body.includes('lang: ar')
    const text = arabic ? 'النهارده عدى على خير، وبكرة أحسن إن شاء الله.' : 'Today went by fine, and tomorrow will be kinder to us.'
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ content: [{ type: 'text', text }] }))
  })
})
await new Promise(ok => model.listen(0, '127.0.0.1', ok))

const game = await startServer({
  port: 0,
  config: { ...CONFIG, rateLimit: { windowMs: 10_000, max: 5000 } },
  env: { ANTHROPIC_API_KEY: 'local-test', AI_BASE_URL: `http://127.0.0.1:${model.address().port}` },
})

await startServer({
  port: PORT - 2,
  config: { ...CONFIG, rateLimit: { windowMs: 10_000, max: 5000 }, connectedWindowMs: 1000, awayGraceMs: 1000, sweepMs: 200 },
  env: {},
})

let cut = false
const open = new Set()
net.createServer(client => {
  if (cut) return client.destroy()
  const upstream = net.connect(game.port, '127.0.0.1')
  for (const s of [client, upstream]) {
    open.add(s)
    s.on('close', () => { open.delete(s); client.destroy(); upstream.destroy() })
    s.on('error', () => {})
  }
  client.pipe(upstream).pipe(client)
}).listen(PORT, '127.0.0.1')

createServer((req, res) => {
  if (req.url === '/cut') { cut = true; for (const s of open) s.destroy() }
  if (req.url === '/restore') cut = false
  res.end(cut ? 'cut' : 'open')
}).listen(CONTROL, '127.0.0.1', () => console.log(`game http://127.0.0.1:${PORT}  control http://127.0.0.1:${CONTROL}`))
