// Build-time AI card pipeline (story 006). NEVER run during play and never imported by src/ or server/.
//   ANTHROPIC_API_KEY=... node scripts/generate-cards.mjs [--count 6] [--batch-size 3] [--model id] [--out path]
//   pnpm generate-cards -- --provider groq     (GROQ_API_KEY; model cardGen.defaults.groqModel, or --model / GROQ_MODEL)
//   pnpm generate-cards -- --provider ollama   (OLLAMA_API_KEY from .env; model cardGen.defaults.ollamaModel, or --model / OLLAMA_MODEL)
// Asks the model for new decision cards (Egyptian Arabic + English, the card JSON shape of decisions.json), validates
// each (src/sim/validate.ts validateGeneratedCard), tone-checks each (server/aiTone.mjs), then plays the balance bots with
// the survivors in the pool. The batch ships to --out only when the balance targets in config.cardGen.balance still hold.
// Writes report.md and report.json to --report-dir. The API key comes only from process.env, is never printed or written.
//   --stub : the upstream is a local stand-in (scripts/generate-cards-standin.mjs); loopback URL required, key optional,
//            the report says so.
// Exit codes: 0 ran (shipped or not), 1 no usable model output / error, 2 missing key, model or option.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { AI_LIMITS } from '../server/ai.mjs'
import { TONE, checkLine } from '../server/aiTone.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = process.env
const die = (code, msg) => { console.error(msg); process.exit(code) }
/** Inside the vite block: stop without process.exit, so vite closes first (exiting with it open crashes libuv on Windows). */
class Stop extends Error { constructor(code, msg) { super(msg); this.code = code } }

// ── options ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2).filter(a => a !== '--') // pnpm passes a bare --
const flag = name => {
  const i = args.indexOf(`--${name}`)
  if (i < 0) return undefined
  const v = args[i + 1]
  if (v === undefined || v.startsWith('--')) die(2, `--${name} needs a value`)
  return v
}
const has = name => args.includes(`--${name}`)
const KNOWN = ['count', 'batch-size', 'model', 'provider', 'out', 'report-dir', 'runs', 'stub']
for (const a of args.filter(x => x.startsWith('--'))) if (!KNOWN.includes(a.slice(2))) die(2, `Unknown option ${a}. Known: ${KNOWN.map(k => `--${k}`).join(' ')}`)
const posInt = (name, dflt) => { const v = flag(name) === undefined ? dflt : Number(flag(name)); if (!Number.isInteger(v) || v < 1) throw new Stop(2, `--${name} must be a positive integer`); return v }

const provider = flag('provider') ?? 'anthropic'
if (!['anthropic', 'ollama', 'groq'].includes(provider)) die(2, '--provider must be anthropic, ollama or groq')
const stub = has('stub')
const keyName = { anthropic: 'ANTHROPIC_API_KEY', ollama: 'OLLAMA_API_KEY', groq: 'GROQ_API_KEY' }[provider]
const apiKey = (env[keyName] ?? '').trim() || (stub ? 'stub' : '')
const redact = text => (apiKey === 'stub' ? String(text) : String(text).replaceAll(apiKey, '[key]'))
if (!apiKey) die(2, `${keyName} is not set. Set it in the environment for this run (it is never written to a file), or use --stub with a local stand-in upstream.`)
const baseUrl = ({ ollama: env.OLLAMA_BASE_URL || 'https://ollama.com', groq: env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1' }[provider] ?? (env.AI_BASE_URL || AI_LIMITS.defaultBaseUrl)).replace(/\/+$/, '')
if (stub && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(baseUrl)) die(2, `--stub needs a loopback ${{ ollama: 'OLLAMA_BASE_URL', groq: 'GROQ_BASE_URL' }[provider] ?? 'AI_BASE_URL'} (got ${baseUrl}).`)
const genDefaults = JSON.parse(readFileSync(resolve(root, 'src/content/config.json'), 'utf8')).cardGen.defaults
const model = flag('model') || { ollama: env.OLLAMA_MODEL || genDefaults.ollamaModel, groq: env.GROQ_MODEL || genDefaults.groqModel }[provider] || env.AI_MODEL || AI_LIMITS.defaultModel
if (!model) die(2, 'No model: pass --model <name> or set OLLAMA_MODEL.')

// ── load the game's own modules through vite (TypeScript + JSON) ─────────────
const vite = await createServer({ root, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { content } = await vite.ssrLoadModule('/src/content/index.ts')
  const { validateGeneratedCard } = await vite.ssrLoadModule('/src/sim/validate.ts')
  const { playRun, BOTS } = await vite.ssrLoadModule('/src/sim/bots.ts')
  const { net } = await vite.ssrLoadModule('/src/sim/engine.ts')
  const gen = content.config.cardGen
  const count = posInt('count', gen.defaults.count)
  const batchSize = posInt('batch-size', gen.defaults.batchSize)
  const runs = posInt('runs', gen.balance.runs)
  const outPath = resolve(flag('out') ?? resolve(root, gen.defaults.out))
  const reportDir = resolve(flag('report-dir') ?? resolve(root, gen.defaults.reportDir))

  // Existing generated cards in --out join the pool too (re-runs add cards, never overwrite or clash).
  const existing = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : []
  if (!Array.isArray(existing)) throw new Stop(1, `${outPath} is not a JSON array`)
  let pool = [...content.decisions]
  for (const c of existing) if (!pool.some(p => p.id === c.id)) pool.push(c)

  // ── prompt ─────────────────────────────────────────────────────────────────
  const example = content.decisions.find(c => c.id === 'D39')
  const system = `You write new decision cards for a narrative budget game set in a Cairo family's November. The family is competent and under pressure from prices and shocks, never weak. Tone: dry, specific, warm, no melodrama, no pity, no stereotypes, no moralising. Everyday Egyptian detail (Shubra, microbuses, the building's WhatsApp group).
Output ONLY one JSON object: {"cards":[ ... ]}. No prose, no code fences.
Each card has exactly this shape (example from the game):
${JSON.stringify(example)}
Rules:
- id: "G" + two or more digits, starting at the first id you are given, increasing by one.
- kind is always "decision". icon is one of: ${gen.icons.join(', ')}. who is one of: ${gen.who.join(', ')}.
- Every title, text, option label and note has both "ar" (Egyptian Arabic, Arabic script only, colloquial) and "en" (plain English, Latin script only).
- ${gen.options.min} to ${gen.options.max} options, each with a unique id. Option effects may only use: ${gen.allowedEffects.join(', ')}. health/morale/education within +-${gen.maxStatDelta}; income 0..${gen.maxIncome}. "income" is money the family GAINS and is never negative. Money the family SPENDS goes in the option's "cost" field (a positive number up to ${gen.maxCost}, or a price key), never as negative income.
- A price key may appear in text as {p:key} (and as "cost":"key"). Valid keys only: ${Object.keys(content.config.prices).join(', ')}.
- Optional "weight" ${gen.weight.min}..${gen.weight.max}, optional "window":[firstDay,lastDay] within 1..${content.config.month.days}. Do not use any other card field.
- Every option should cost something (money, health, morale or time): no free windfalls.
- Money must roughly balance: the month is already tight, so each card needs at least one option that BRINGS MONEY IN ("income" 100..600: a side job, selling something, an extra shift, a favour repaid) and pays for it with a negative health or morale, or "busy": 1..3 (the number of days Hanan is too busy to cook or take orders; never negative). An option that earns income never also raises morale for free. Other options cost money: keep those costs 50..400. Across a card, the money earned and spent should be about even.
- Never use these words or their stems. Arabic: ${TONE.bannedAr.join(', ')}. English: ${TONE.bannedEn.join(', ')}.
- Do not copy the titles already in the game.`
  const titles = pool.map(c => c.title.en).join('; ')

  const ask = async (n, firstId) => {
    const user = `Write ${n} new cards. First id: ${firstId}. Titles already in the game: ${titles}`
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }]
    const bearer = { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }
    // Ollama cloud: no structured outputs (no `format`). Groq: OpenAI-compatible chat completions, JSON mode.
    const { url, headers, body } = {
      ollama: { url: `${baseUrl}/api/chat`, headers: bearer, body: { model, messages, stream: false, think: false } },
      groq: { url: `${baseUrl}/chat/completions`, headers: bearer, body: { model, messages, max_completion_tokens: gen.defaults.maxTokens, response_format: { type: 'json_object' }, ...(gen.defaults.groqReasoningEffort ? { reasoning_effort: gen.defaults.groqReasoningEffort } : {}) } },
      anthropic: { url: `${baseUrl}/v1/messages`, headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': AI_LIMITS.anthropicVersion }, body: { model, max_tokens: gen.defaults.maxTokens, system, messages: [{ role: 'user', content: user }] } },
    }[provider]
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(gen.defaults.timeoutMs) })
    const raw = await res.text()
    if (!res.ok) {
      const why = { 401: 'key wrong or missing', 402: 'add usage credits to the account', 404: `model "${model}" not found`, 413: 'request too large for this plan', 429: 'rate or usage limit reached' }[res.status] ?? 'upstream error'
      throw new Error(`upstream HTTP ${res.status} (${why}): ${redact(raw).slice(0, 200)}`)
    }
    const json = JSON.parse(raw)
    if (provider === 'ollama') return String(json.message?.content ?? '')
    if (provider === 'groq') return String(json.choices?.[0]?.message?.content ?? '')
    return (json.content ?? []).filter(b => b.type === 'text').map(b => b.text).join('')
  }

  /** Pulls the card array out of a model reply: tolerates code fences, prose around the JSON, and `{cards:[...]}` or a bare array. */
  const parseCards = text => {
    const t = text.replace(/```(?:json)?/gi, '')
    const attempts = [t]
    for (const [a, b] of [['{', '}'], ['[', ']']]) { const i = t.indexOf(a), j = t.lastIndexOf(b); if (i >= 0 && j > i) attempts.push(t.slice(i, j + 1)) }
    for (const s of attempts) {
      try {
        const v = JSON.parse(s)
        const list = Array.isArray(v) ? v : v?.cards ?? v?.decisions
        if (Array.isArray(list)) return list
      } catch { /* try the next slice */ }
    }
    throw new Error('no JSON card list found in the reply')
  }

  /** Tone check over every text of a card, in both languages, with the server's rules (server/aiTone.mjs). Returns a reason or null. */
  const toneProblem = card => {
    const pieces = []
    const add = (t, kind) => { if (t) pieces.push([t, kind]) }
    add(card.title, 'ticker'); add(card.text, 'moment')
    for (const o of card.options) {
      add(o.label, 'ticker'); add(o.note, 'moment')
      for (const out of o.outcomes ?? []) add(out.note, 'moment')
    }
    for (const [t, kind] of pieces) for (const lang of ['ar', 'en']) {
      // Price placeholders are not words; very short titles are padded so the min-length rule does not hide the word check.
      let s = String(t[lang]).replace(/\{p:[a-zA-Z0-9]+\}/g, lang === 'ar' ? '٥' : '5').trim()
      const min = TONE.bounds[kind].minChars
      while (s.length < min) s = `${s} ${s}`
      const r = checkLine(s, { kind, lang })
      if (!r.ok) return `tone (${lang}, ${r.reason}): "${String(t[lang]).slice(0, 60)}"`
    }
    return null
  }

  // ── balance ────────────────────────────────────────────────────────────────
  /** One mode's numbers per bot. `adapt` true is the game as shipped (what tests/balance.test.ts plays). */
  const balanceMode = (decisions, adapt) => {
    const config = structuredClone(content.config)
    config.adapt.enabled = adapt
    const c = { ...content, config, decisions }
    const out = {}
    for (const bot of BOTS) {
      const nets = []
      for (let seed = 1; seed <= runs; seed += 1) nets.push(net(playRun(c, seed, bot)))
      nets.sort((a, b) => a - b)
      out[bot] = { median: nets[Math.round(0.5 * (runs - 1))], inDebt: nets.filter(n => n < 0).length / runs }
    }
    return out
  }
  /** The worst of adaptation on and off, per bot: a batch ships only if the targets hold in both. */
  const balance = decisions => {
    const on = balanceMode(decisions, content.config.adapt.enabled), off = balanceMode(decisions, false)
    const out = {}
    for (const bot of BOTS) out[bot] = Math.abs(on[bot].median) >= Math.abs(off[bot].median) ? { ...on[bot], mode: 'adapt on' } : { ...off[bot], mode: 'adapt off' }
    if (on.typical.inDebt < out.typical.inDebt) out.typical = { ...out.typical, inDebt: on.typical.inDebt }
    if (off.typical.inDebt < out.typical.inDebt) out.typical = { ...out.typical, inDebt: off.typical.inDebt }
    return out
  }
  const holds = b => Math.abs(b.careful.median) <= gen.balance.carefulMedianAbs && b.typical.inDebt >= gen.balance.typicalDebtMin

  // ── run ────────────────────────────────────────────────────────────────────
  const rejected = []
  const accepted = []
  let requested = 0
  let received = 0
  const batchErrors = []
  const nextId = () => {
    const nums = [...pool, ...accepted].map(c => /^G(\d+)$/.exec(c.id)?.[1]).filter(Boolean).map(Number)
    return `G${String(Math.max(0, ...nums) + 1).padStart(2, '0')}`
  }
  console.log(`Provider ${provider}, model ${model}${stub ? ' (LOCAL STAND-IN)' : ''}, asking for ${count} cards in batches of ${batchSize}`)
  for (let left = count; left > 0; left -= batchSize) {
    const n = Math.min(batchSize, left)
    requested += n
    let list
    try { list = parseCards(await ask(n, nextId())) } catch (e) { batchErrors.push(redact(e.message)); console.error(`batch failed: ${batchErrors.at(-1)}`); continue }
    received += list.length
    for (const card of list) {
      const label = card?.id ?? '(no id)'
      let problems, tone
      try {
        problems = validateGeneratedCard({ ...content, decisions: [...pool, ...accepted] }, card)
        tone = problems.length ? null : toneProblem(card)
      } catch (e) { problems = [`malformed card (${e.message})`]; tone = null }
      if (problems.length || tone) { rejected.push({ id: label, title: card?.title?.en ?? null, reasons: problems.length ? problems : [tone], card }); console.log(`REJECT ${label}: ${(problems.length ? problems : [tone]).join(' | ')}`); continue }
      accepted.push({ ...card, aiGenerated: true })
      console.log(`ok     ${label}: ${card.title.en}`)
    }
  }
  if (received === 0) throw new Stop(1, `No cards received (${batchErrors.join('; ') || 'empty replies'}). Nothing written.`)

  const before = balance(pool)
  let after = null
  let shipped = []
  let verdict
  if (!accepted.length) verdict = 'Nothing shipped: no candidate passed validation and the tone check.'
  else {
    // Add valid cards one at a time; keep a card only if the targets still hold with it. Two passes, so a card
    // that only fits once another card has balanced the money gets a second chance.
    let left = [...accepted]
    for (let pass = 0; pass < 2 && left.length; pass += 1) {
      const next = []
      for (const card of left) {
        const b = balance([...pool, ...shipped, card])
        if (holds(b)) { shipped.push(card); after = b; console.log(`keep   ${card.id}: careful median ${b.careful.median}`) }
        else { next.push(card); console.log(`hold   ${card.id}: careful median would be ${b.careful.median}`) }
      }
      left = next
    }
    for (const card of left) rejected.push({ id: card.id, title: card.title.en, reasons: [`balance: the targets fail with this card added`] })
    if (!after) after = balance([...pool, ...accepted])
    verdict = shipped.length
      ? `Shipped ${shipped.length} of ${accepted.length} valid card(s): balance targets hold with them${left.length ? `; ${left.length} held back for balance` : ''}.`
      : `Nothing shipped: no valid card keeps the balance targets (careful median within +-${gen.balance.carefulMedianAbs}, typical in debt at least ${Math.round(gen.balance.typicalDebtMin * 100)}%).`
  }
  if (shipped.length) {
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, `${JSON.stringify([...existing, ...shipped], null, 2)}\n`)
  }
  console.log(verdict)

  // ── report ─────────────────────────────────────────────────────────────────
  const report = {
    generatedAt: new Date().toISOString(),
    source: stub ? 'LOCAL TEST STAND-IN, NOT THE REAL MODEL' : `${provider} / ${model}`,
    provider, model, standIn: stub,
    counts: { requested, received, rejected: rejected.length, accepted: accepted.length, shipped: shipped.length },
    targets: gen.balance, runsPerBot: runs, adaptation: 'worst of on and off',
    balanceBefore: before, balanceAfter: after,
    shipped: shipped.map(c => ({ id: c.id, title: c.title })), rejected, batchErrors, verdict,
    out: shipped.length ? outPath : null,
  }
  const pct = x => `${Math.round(x * 100)}%`
  const row = (b, name) => b ? `| ${name} | ${BOTS.map(k => `${k} median ${b[k].median}, in debt ${pct(b[k].inDebt)}`).join(' | ')} |` : `| ${name} | not run (no valid cards) | | |`
  const md = [
    '# Story 006: AI card pipeline report',
    '',
    ...(stub ? ['> **GENERATED BY A LOCAL TEST STAND-IN, NOT THE REAL MODEL.** The cards below were written by `scripts/generate-cards-standin.mjs`, a tiny http server with a few deliberately good and bad cards. They prove the pipeline, not the model.', ''] : []),
    `- Provider / model: ${provider} / ${model}${stub ? ' (stand-in)' : ''}`,
    `- Run: ${report.generatedAt}`,
    `- Requested ${requested}, received ${received}, rejected ${rejected.length}, valid ${accepted.length}, shipped ${shipped.length}`,
    `- Verdict: ${verdict}`,
    `- Output file: ${report.out ?? 'none written'}`,
    '',
    `## Balance (worst of adaptation on and off, ${runs} runs per bot, seeds 1..${runs})`,
    `Targets: careful median within +-${gen.balance.carefulMedianAbs} of zero; typical in debt at least ${pct(gen.balance.typicalDebtMin)}.`,
    '',
    `| pool | ${BOTS.join(' | ')} |`, `| --- | ${BOTS.map(() => '---').join(' | ')} |`,
    row(before, 'before (without new cards)'), row(after, 'after (with valid cards)'),
    '',
    '## Shipped',
    ...(shipped.length ? shipped.map(c => `- ${c.id}: ${c.title.en} / ${c.title.ar}`) : ['- none']),
    '',
    '## Rejected',
    ...(rejected.length ? rejected.map(r => `- ${r.id}${r.title ? ` (${r.title})` : ''}: ${r.reasons.join('; ')}`) : ['- none']),
    ...(batchErrors.length ? ['', '## Batch errors', ...batchErrors.map(e => `- ${e}`)] : []),
    '',
  ].join('\n')
  mkdirSync(reportDir, { recursive: true })
  writeFileSync(resolve(reportDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(resolve(reportDir, 'report.md'), md)
  console.log(`Report: ${resolve(reportDir, 'report.md')}`)
} catch (e) {
  if (!(e instanceof Stop)) throw e
  console.error(e.message)
  process.exitCode = e.code
} finally { await vite.close() }
