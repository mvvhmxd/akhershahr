// Two fakes on one port, no real key or network anywhere:
//  /v1/messages  the Anthropic API, as scripts/ai-smoke.mjs fakes it (the room server calls this)
//  /api/ai/*     a stand-in room server for answers the real one never gives
// The reply text is chosen by the request's choiceTitle. stdout: PORT n, then BODY <base64>.
import { createServer } from 'node:http'

const server = createServer((req, res) => {
  let raw = ''
  req.on('data', c => { raw += c })
  req.on('end', () => {
    console.log(`BODY ${Buffer.from(`${req.url}\n${raw}`).toString('base64')}`)
    const json = body => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.url === '/api/ai/status') return json({ enabled: true })
    if (req.url === '/api/ai/line') {
      const title = JSON.parse(raw).context.choiceTitle
      return json({ text: title === 'long' ? 'x'.repeat(151) : ' a line ', source: title === 'script' ? 'script' : 'ai' })
    }
    const text = raw.includes('tone') ? 'This is so tragic for them.' : 'We kept the medicine and will stretch the week.'
    const reply = () => json({ stop_reason: 'end_turn', content: [{ type: 'text', text }] })
    if (raw.includes('slow')) { const t = setTimeout(reply, 2000); res.on('close', () => clearTimeout(t)); return }
    reply()
  })
})
server.listen(0, '127.0.0.1', () => console.log(`PORT ${server.address().port}`))
process.stdin.on('end', () => process.exit(0))
process.stdin.resume()
