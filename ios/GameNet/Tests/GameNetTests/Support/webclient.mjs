// Runs the website's own client, src/net/roomClient.ts, unchanged, as one phone. Node only lacks an
// origin for its relative URLs and a localStorage. stdin: one JSON command per line. stdout: REPLY <json>.
const [base, source] = process.argv.slice(2)
const nodeFetch = globalThis.fetch
globalThis.fetch = (path, init) => nodeFetch(new URL(path, base), init)
const NodeEventSource = globalThis.EventSource
globalThis.EventSource = class extends NodeEventSource {
  constructor(path) { super(new URL(path, base)) }
}
const store = new Map()
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }
const { RoomClient, createRoom } = await import(source)

let client, hostToken
const run = async c => {
  switch (c.op) {
    case 'create': { const r = await createRoom(); hostToken = r.hostToken; return { code: r.code } }
    case 'join': { client = new RoomClient(c.code); const r = await client.join(c.name); return { playerId: r.playerId, floor: r.floor } }
    case 'start': await client.start(hostToken); return {}
    case 'report': client.report(c.progress); return {}
    case 'week': return client.weekFeatures(c.week)
    case 'state': return client.state
  }
}
let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', async chunk => {
  buffer += chunk
  let i
  while ((i = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, i)
    buffer = buffer.slice(i + 1)
    const reply = await run(JSON.parse(line)).catch(e => ({ error: String(e) }))
    console.log(`REPLY ${JSON.stringify(reply)}`)
  }
})
process.stdin.on('end', () => process.exit(0))
