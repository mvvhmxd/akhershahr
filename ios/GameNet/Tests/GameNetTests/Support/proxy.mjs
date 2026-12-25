// TCP proxy between a test client and the room server, so tests can lose the network without losing
// the server. stdin: down | up | drop | stall | missing (answer 404). stdout: PORT n, then OK <command> and REQ <base64>.
import { createConnection, createServer } from 'node:net'

const target = Number(process.argv[2])
const pairs = new Set()
let down = false
let missing = false
const server = createServer(client => {
  if (down) return client.destroy()
  const upstream = createConnection(target, '127.0.0.1')
  const pair = { client, upstream, stalled: false }
  pairs.add(pair)
  const end = () => { pairs.delete(pair); client.destroy(); upstream.destroy() }
  client.on('data', d => {
    console.log(`REQ ${d.toString('base64')}`)
    if (!missing) return upstream.write(d)
    // Answer each new request as a server that has no such room would. Open streams carry on.
    if (!/^(GET|POST) /.test(d.toString('latin1'))) return
    const body = '{"error":"room_not_found"}'
    client.write(`HTTP/1.1 404 Not Found\r\ncontent-type: application/json\r\ncontent-length: ${body.length}\r\nconnection: close\r\n\r\n${body}`)
    client.end()
  })
  upstream.on('data', d => { if (!pair.stalled) client.write(d) })
  for (const s of [client, upstream]) { s.on('error', end); s.on('close', end) }
})
server.listen(0, '127.0.0.1', () => console.log(`PORT ${server.address().port}`))
let buffer = ''
process.stdin.on('data', chunk => {
  buffer += chunk
  let i
  while ((i = buffer.indexOf('\n')) >= 0) {
    const command = buffer.slice(0, i)
    buffer = buffer.slice(i + 1)
    if (command === 'down') down = true
    if (command === 'up') down = missing = false
    if (command === 'missing') missing = true
    if (command === 'down' || command === 'drop') for (const p of [...pairs]) { p.client.destroy(); p.upstream.destroy() }
    if (command === 'stall') for (const p of pairs) p.stalled = true
    console.log(`OK ${command}`)
  }
})
process.stdin.on('end', () => process.exit(0))
