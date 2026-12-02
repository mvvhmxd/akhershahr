// Evidence chart for story 003: the four bots play N seeds with adaptation off and on; card mix and outcomes are compared.
// Writes adapt-chart.png (SVG rendered with Playwright) and adapt-chart.md to production/qa/evidence/story-003-month-reads-player/.
// Usage: node scripts/adapt-chart.mjs [N=300]
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const N = Number(process.argv[2] ?? 300)
const OUT = 'production/qa/evidence/story-003-month-reads-player'
const BOTS = ['careful', 'typical', 'comfortable', 'borrower']
const server = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const results = {}
try {
  const { content } = await server.ssrLoadModule('/src/content/index.ts')
  const { playRun } = await server.ssrLoadModule('/src/sim/bots.ts')
  const { net } = await server.ssrLoadModule('/src/sim/engine.ts')
  const { scoreRun } = await server.ssrLoadModule('/src/sim/score.ts')
  const { family, debt } = content.config.adapt.groups
  const med = a => { const x = [...a].sort((m, n) => m - n); return x[Math.round(0.5 * (x.length - 1))] }
  const shown = (s, ids) => ids.reduce((n, id) => n + (s.seen[id] ?? 0), 0)
  for (const on of [false, true]) {
    content.config.adapt.enabled = on
    for (const bot of BOTS) {
      const runs = []
      for (let seed = 1; seed <= N; seed += 1) runs.push(playRun(content, seed, bot))
      const mean = a => a.reduce((n, v) => n + v, 0) / a.length
      results[`${on ? 'on' : 'off'}/${bot}`] = {
        family: mean(runs.map(s => shown(s, family))), debt: mean(runs.map(s => shown(s, debt))),
        net: med(runs.map(net)), score: med(runs.map(s => scoreRun(content, s).total)),
        health: med(runs.map(s => s.stats.health)), morale: med(runs.map(s => s.stats.morale)), education: med(runs.map(s => s.stats.education)),
        inDebt: runs.filter(s => net(s) < 0).length / N,
      }
    }
  }
} finally { await server.close() }

const r1 = v => Math.round(v * 10) / 10
const panels = [
  { title: 'Family-need cards shown per month', unit: '', get: x => r1(x.family) },
  { title: 'Debt-pressure cards shown per month', unit: '', get: x => r1(x.debt) },
  { title: 'Months ending in debt', unit: '%', get: x => Math.round(x.inDebt * 100) },
  { title: 'Median month result (EGP)', unit: '', get: x => Math.round(x.net) },
  { title: 'Median wellbeing score', unit: '', get: x => Math.round(x.score) },
  { title: 'Median family stat (avg of 3)', unit: '', get: x => r1((x.health + x.morale + x.education) / 3) },
]
const COLORS = { off: '#8fb3a5', on: '#d98a1f' }
const W = 1400, H = 860, PW = 420, PH = 250
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Cairo, Segoe UI, Tahoma, sans-serif">
<rect width="${W}" height="${H}" fill="#f6f2ea"/>
<text x="${W / 2}" y="52" text-anchor="middle" font-size="34" font-weight="800" fill="#2b2622">The month reads the player: adaptation on vs off</text>
<text x="${W / 2}" y="84" text-anchor="middle" font-size="17" fill="#5a524a">Four bot players, ${N} months each (seeds 1-${N}). From week 2 the shocks lean toward what the player has shown.</text>
<rect x="${W / 2 - 150}" y="102" width="20" height="20" rx="4" fill="${COLORS.off}"/><text x="${W / 2 - 122}" y="119" font-size="18" fill="#2b2622">Adaptation off</text>
<rect x="${W / 2 + 40}" y="102" width="20" height="20" rx="4" fill="${COLORS.on}"/><text x="${W / 2 + 68}" y="119" font-size="18" fill="#2b2622">Adaptation on</text>\n`
panels.forEach((p, i) => {
  const ox = 40 + (i % 3) * 450, oy = 150 + Math.floor(i / 3) * 345
  const vals = BOTS.flatMap(b => ['off', 'on'].map(m => p.get(results[`${m}/${b}`])))
  const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals)
  const span = (hi - lo) || 1
  const top = oy + 72, bottom = oy + PH - 14
  const y = v => top + (hi - v) / span * (bottom - top)
  svg += `<g><rect x="${ox}" y="${oy}" width="${PW}" height="${PH + 60}" rx="14" fill="#fffaf0" stroke="#d6cdbd"/>
<text x="${ox + PW / 2}" y="${oy + 30}" text-anchor="middle" font-size="19" font-weight="700" fill="#2b2622">${p.title}</text>
<line x1="${ox + 40}" y1="${y(0)}" x2="${ox + PW - 16}" y2="${y(0)}" stroke="#2b2622" stroke-width="1.5"/>
<line x1="${ox + 40}" y1="${top}" x2="${ox + 40}" y2="${bottom}" stroke="#2b2622" stroke-width="1.5"/>
<text x="${ox + 34}" y="${top + 5}" text-anchor="end" font-size="12" fill="#5a524a">${hi}</text>
<text x="${ox + 34}" y="${y(0) + 4}" text-anchor="end" font-size="12" fill="#5a524a">0</text>
${lo < 0 ? `<text x="${ox + 34}" y="${bottom + 4}" text-anchor="end" font-size="12" fill="#5a524a">${lo}</text>` : ''}\n`
  BOTS.forEach((b, j) => {
    const gx = ox + 52 + j * 90
    ;['off', 'on'].forEach((m, k) => {
      const v = p.get(results[`${m}/${b}`])
      const x = gx + k * 34, yy = Math.min(y(v), y(0)), h = Math.max(1, Math.abs(y(v) - y(0)))
      svg += `<rect x="${x}" y="${yy}" width="30" height="${h}" rx="3" fill="${COLORS[m]}"/>
<text x="${x + 15}" y="${v >= 0 ? yy - 5 : yy + h + 13}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#2b2622">${v}${p.unit}</text>\n`
    })
    svg += `<text x="${gx + 32}" y="${bottom + 40}" text-anchor="middle" font-size="14" fill="#2b2622">${b}</text>\n`
  })
  svg += '</g>\n'
})
svg += `<text x="${W / 2}" y="${H - 18}" text-anchor="middle" font-size="14" fill="#5a524a">Source: node scripts/adapt-chart.mjs. Bots: careful (saver), typical (balanced), comfortable (spender), borrower. Score = wellbeing score (scoreRun).</text></svg>`

mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}/adapt-chart.svg`, svg)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  await page.setContent(`<body style="margin:0">${svg}</body>`)
  await page.screenshot({ path: `${OUT}/adapt-chart.png` })
} finally { await browser.close() }

const md = [`# Story 003 evidence: adaptation on vs off`, '', `${N} months per bot and setting (seeds 1-${N}). Generated by \`node scripts/adapt-chart.mjs\`. Cards shown are the per-month mean count of cards in the config's family-need group and debt-pressure group.`, '',
  '| Bot | Adapt | Family cards | Debt cards | Median net | Median score | Health | Morale | Education | In debt |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|']
for (const b of BOTS) for (const m of ['off', 'on']) {
  const x = results[`${m}/${b}`]
  md.push(`| ${b} | ${m} | ${r1(x.family)} | ${r1(x.debt)} | ${Math.round(x.net)} | ${Math.round(x.score)} | ${r1(x.health)} | ${r1(x.morale)} | ${r1(x.education)} | ${Math.round(x.inDebt * 100)}% |`)
}
writeFileSync(`${OUT}/adapt-chart.md`, md.join('\n') + '\n')
console.log(md.join('\n'))
