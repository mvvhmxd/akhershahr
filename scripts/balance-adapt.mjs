// Balance check with adaptation on and off (story 003): median net per bot and the share of typical runs in debt.
// Usage: node scripts/balance-adapt.mjs [N]
import { createServer } from 'vite'

const N = Number(process.argv[2] ?? 400)
const server = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { content } = await server.ssrLoadModule('/src/content/index.ts')
  const { playRun, STYLE_BOTS } = await server.ssrLoadModule('/src/sim/bots.ts')
  const { net } = await server.ssrLoadModule('/src/sim/engine.ts')
  for (const on of [false, true]) {
    content.config.adapt.enabled = on
    for (const bot of STYLE_BOTS) {
      const nets = []
      for (let seed = 1; seed <= N; seed += 1) nets.push(net(playRun(content, seed, bot)))
      nets.sort((a, b) => a - b)
      console.log(`adapt ${on ? 'ON ' : 'OFF'} ${bot.padEnd(12)} median ${String(nets[Math.round(0.5 * (N - 1))]).padStart(6)}  in debt ${Math.round(nets.filter(n => n < 0).length / N * 100)}%`)
    }
  }
} finally { await server.close() }
