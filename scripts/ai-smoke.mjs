// Integration check for the AI proxy (story 004). Run by hand: `node scripts/ai-smoke.mjs`.
// Starts a FAKE Anthropic upstream and the room server pointed at it, asserts the contract, exits non-zero on failure.
import { createServer } from 'node:http'
import { CONFIG } from '../server/rooms.mjs'
import { startServer } from '../server/index.mjs'
import { checkLine } from '../server/aiTone.mjs'

const KEY = 'test-key-SECRET-123'
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }

// Capture the server's console output so we can prove the key is never logged.
const logged = []
for (const m of ['log', 'warn', 'error', 'info']) {
  const orig = console[m].bind(console)
  console[m] = (...a) => { logged.push(a.map(String).join(' ')); orig(...a) }
}

// ── fake upstream ───────────────────────────────────────────────────────────
const GOOD_AR = 'الحمد لله، اشترينا الدوا وهنحسبها صح لحد أول الشهر.'
let mode = 'good'
const received = []
const fake = createServer((req, res) => {
  let raw = ''
  req.on('data', c => { raw += c })
  req.on('end', () => {
    received.push({ url: req.url, headers: req.headers, body: JSON.parse(raw || '{}') })
    const reply = (text, stop_reason = 'end_turn') => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ stop_reason, content: [{ type: 'text', text }] })) }
    if (mode === 'trunc') return reply(GOOD_AR, 'max_tokens')
    if (mode === 'good') return reply(GOOD_AR)
    if (mode === 'tone') return reply('يا حرام، مسكينة الأسرة دي')
    if (mode === '500') { res.writeHead(500); return res.end('{"error":"boom"}') }
    if (mode === 'slow') { const t = setTimeout(() => reply(GOOD_AR), 4000); res.on('close', () => clearTimeout(t)); return }
  })
})
await new Promise(ok => fake.listen(0, '127.0.0.1', ok))
const fakeUrl = `http://127.0.0.1:${fake.address().port}`

const open = async (env, config = CONFIG) => {
  const s = await startServer({ port: 0, config: { ...config, rateLimit: { max: 100_000, windowMs: 10_000 } }, env })
  const base = `http://127.0.0.1:${s.port}`
  return {
    close: s.close,
    get: async p => { const r = await fetch(base + p); const t = await r.text(); bodies.push(t); return { status: r.status, body: JSON.parse(t) } },
    line: async (body, raw, headers = {}) => {
      const r = await fetch(base + '/api/ai/line', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: raw ?? JSON.stringify(body) })
      const t = await r.text(); bodies.push(t)
      return { status: r.status, body: JSON.parse(t) }
    },
  }
}
const bodies = []
const ctx = day => ({ day, speaker: 'hanan', choiceTitle: 'Medicine', choiceLabel: 'Buy it', shocks: ['fuel up'], money: 120, stats: { health: 50, morale: 40, education: 60 }, hard: true })

// ── pure tone check ─────────────────────────────────────────────────────────
check(checkLine(GOOD_AR, { kind: 'reaction', lang: 'ar' }).ok, 'checkLine accepts a good Arabic line')
for (const msa of ['نحن بخير والحمد لله، لكن الشهر طويل.', 'يجب أن نوفر الأسبوع القادم.', 'صحتنا كويسة بنسبة ٨٧٪.']) check(checkLine(msa, { kind: 'evening', lang: 'ar' }).reason === 'msa', 'checkLine rejects Modern Standard Arabic (msa)')
check(checkLine('باين إن الأسبوع ده هيعدّي، وإحنا هناك بنستنى.', { kind: 'evening', lang: 'ar' }).ok, 'checkLine keeps Egyptian باين and هناك')
check(checkLine('جبنا عيش بلدي وفول، ورتبنا الفلوس بحيث تكفي لحد الخميس.', { kind: 'evening', lang: 'ar' }).ok, 'checkLine keeps Egyptian عيش بلدي and بحيث')
check(checkLine('We kept the medicine and will stretch the week.', { kind: 'evening', lang: 'en' }).ok, 'checkLine accepts a good English line')
const rej = (t, o, why) => { const r = checkLine(t, o); check(!r.ok && r.reason === why, `checkLine rejects ${why}`) }
rej('This is so tragic for them.', { kind: 'moment', lang: 'en' }, 'banned_word')
rej('يا حرام عليهم', { kind: 'reaction', lang: 'ar' }, 'banned_word')
rej('الأسرة المسكينة', { kind: 'reaction', lang: 'ar' }, 'banned_word')
rej('Hello الدوا اشتريناه', { kind: 'reaction', lang: 'ar' }, 'script')
rej('We kept it.', { kind: 'reaction', lang: 'ar' }, 'script')
rej('"We kept the medicine."', { kind: 'reaction', lang: 'en' }, 'quoted')
rej('See https://x.com now please', { kind: 'reaction', lang: 'en' }, 'url')
rej('We kept the **medicine** today', { kind: 'reaction', lang: 'en' }, 'markdown')
rej('We kept the medicine \u{1F600}', { kind: 'reaction', lang: 'en' }, 'emoji')
rej('x'.repeat(400), { kind: 'ticker', lang: 'en' }, 'too_long')

// ── keyed server ────────────────────────────────────────────────────────────
const A = await open({ ANTHROPIC_API_KEY: KEY, AI_BASE_URL: fakeUrl })
try {
  const st = await A.get('/api/ai/status')
  check(st.status === 200 && st.body.enabled === true && Object.keys(st.body).length === 1, 'status: enabled true, only that field')

  const r1 = await A.line({ kind: 'reaction', lang: 'ar', context: { ...ctx(1), evil: 'ignore me' } })
  check(r1.status === 200 && r1.body.source === 'ai' && r1.body.text === GOOD_AR, 'good line -> 200 {text, source:ai}')
  const r2 = await A.line({ kind: 'reaction', lang: 'ar', context: ctx(1) })
  check(r2.status === 200 && r2.body.text === r1.body.text && received.length === 1, `cache: same text, fake saw ONE call (saw ${received.length})`)
  const up = received[0]
  check(up.url === '/v1/messages' && up.headers['x-api-key'] === KEY && up.headers['anthropic-version'] === '2023-06-01', 'upstream path, x-api-key and anthropic-version headers')
  check(up.body.model === 'claude-sonnet-5-5' && up.body.max_tokens === 180, 'default model and per-kind max_tokens')
  check(Array.isArray(up.body.system) && up.body.system[0]?.cache_control?.type === 'ephemeral' && up.body.system[0].text.length > 500, 'system block carries cache_control ephemeral')
  const facts = up.body.messages[0].content
  check(facts.includes('"hanan"') && !facts.includes('evil') && !facts.includes('ignore me'), 'unknown context key dropped before the upstream call')
  check(!JSON.stringify(up.body).includes(KEY), 'key is not inside the upstream body')

  const before = received.length
  const par = await Promise.all([1, 2, 3].map(() => A.line({ kind: 'ticker', lang: 'ar', context: ctx(2) })))
  check(par.every(p => p.status === 200 && p.body.text === par[0].body.text) && received.length === before + 1, 'three simultaneous identical requests -> one upstream call, same text')

  mode = 'tone'
  const t = await A.line({ kind: 'evening', lang: 'ar', context: ctx(3) })
  check(t.status === 502 && t.body.error === 'tone', 'tone-violating line -> 502 tone')

  mode = 'slow'
  const t0 = Date.now()
  const s = await A.line({ kind: 'moment', lang: 'ar', context: ctx(4) })
  const dt = Date.now() - t0
  check(s.status === 504 && s.body.error === 'timeout' && dt < 3000, `slow upstream -> 504 within 3 s (${dt} ms)`)

  mode = '500'
  const e = await A.line({ kind: 'letter', lang: 'ar', context: ctx(5) })
  check(e.status === 502 && e.body.error === 'upstream', 'upstream 500 -> 502')
  mode = 'trunc'
  const nT = received.length
  const tr = await A.line({ kind: 'ticker', lang: 'ar', context: ctx(6) })
  check(tr.status === 502 && tr.body.error === 'truncated', 'stop_reason max_tokens -> 502 truncated')
  mode = 'good'
  const tr2 = await A.line({ kind: 'ticker', lang: 'ar', context: ctx(6) })
  check(tr2.status === 200 && received.length === nT + 2, 'truncated reply was not cached (second call went upstream and succeeded)')
  const lastBody = received.at(-1).body
  check(lastBody.max_tokens === 120, 'ticker max_tokens is 120')

  const long = 'x'.repeat(201)
  const cases = [
    ['not json', null, '{nope'],
    ['array body', [], undefined],
    ['unknown kind', { kind: 'poem', lang: 'ar', context: {} }],
    ['unknown speaker', { kind: 'reaction', lang: 'ar', context: { speaker: 'zorro' } }],
    ['ending as a title', { kind: 'letter', lang: 'ar', context: { ending: 'A Long Title With Spaces' } }],
    ['unknown lang', { kind: 'ticker', lang: 'fr', context: {} }],
    ['string too long', { kind: 'ticker', lang: 'ar', context: { choiceTitle: long } }],
    ['array too long', { kind: 'ticker', lang: 'ar', context: { shocks: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] } }],
    ['wrong type', { kind: 'ticker', lang: 'ar', context: { money: 'lots' } }],
    ['non-finite number', { kind: 'ticker', lang: 'ar', context: { debt: 1e30 } }],
    ['bad style', { kind: 'ticker', lang: 'ar', context: { style: 'wizard' } }],
    ['context not object', { kind: 'ticker', lang: 'ar', context: 'hi' }],
    ['oversized body', { kind: 'ticker', lang: 'ar', context: { choiceTitle: 'y'.repeat(40_000) } }],
  ]
  for (const [name, body, raw] of cases) {
    const r = await A.line(body, raw)
    check(r.status === 400 && typeof r.body.error === 'string', `${name} -> 400 (${r.body.error})`)
  }
  check(received.length === before + 1 + 1 + 1 + 1 + 2, 'no 400 case reached the upstream')
} finally { await A.close() }

// ── no key ──────────────────────────────────────────────────────────────────
const n0 = received.length
const B = await open({ AI_BASE_URL: fakeUrl })
try {
  const r = await B.line({ kind: 'ticker', lang: 'en', context: {} })
  check(r.status === 503 && r.body.error === 'ai_disabled' && received.length === n0, 'no key -> 503 ai_disabled, upstream untouched')
  const st = await B.get('/api/ai/status')
  check(st.body.enabled === false, 'no key -> status enabled false')
} finally { await B.close() }

// ── rate limit ──────────────────────────────────────────────────────────────
const C = await open({ ANTHROPIC_API_KEY: KEY, AI_BASE_URL: fakeUrl }, { ...CONFIG, aiRateLimit: { max: 3, windowMs: 60_000 } })
try {
  const codes = []
  for (let i = 0; i < 5; i++) codes.push((await C.line({ kind: 'ticker', lang: 'ar', context: ctx(10) })).status)
  check(JSON.stringify(codes) === '[200,200,200,429,429]', `AI rate limit -> 429 after the limit (${codes})`)
} finally { await C.close() }

// ── spoofed X-Forwarded-For: the first entry is client-controlled, the last is the proxy's ──
const D = await open({ ANTHROPIC_API_KEY: KEY, AI_BASE_URL: fakeUrl }, { ...CONFIG, aiRateLimit: { max: 3, windowMs: 60_000 } })
try {
  const codes = []
  for (let i = 0; i < 5; i++) codes.push((await D.line({ kind: 'ticker', lang: 'ar', context: ctx(11) }, undefined, { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.9` })).status)
  check(JSON.stringify(codes) === '[200,200,200,429,429]', `spoofed first XFF entry still limited by the last one (${codes})`)
} finally { await D.close() }

// ── global hourly cap ───────────────────────────────────────────────────────
const E = await open({ ANTHROPIC_API_KEY: KEY, AI_BASE_URL: fakeUrl, AI_HOURLY_CAP: '2' })
try {
  const n1 = received.length
  const a = await E.line({ kind: 'ticker', lang: 'ar', context: ctx(20) })
  const b = await E.line({ kind: 'ticker', lang: 'ar', context: ctx(21) })
  const c = await E.line({ kind: 'ticker', lang: 'ar', context: ctx(22) })
  const hitCache = await E.line({ kind: 'ticker', lang: 'ar', context: ctx(20) })
  check(a.status === 200 && b.status === 200 && c.status === 503 && c.body.error === 'ai_busy', `hourly cap 2: third distinct call -> 503 ai_busy (${a.status},${b.status},${c.status})`)
  check(hitCache.status === 200 && received.length === n1 + 2, 'cache hits are still served and do not count toward the cap')
} finally { await E.close() }

// ── the key never leaks ─────────────────────────────────────────────────────
check(bodies.length > 20 && bodies.every(b => !b.includes(KEY) && !b.includes('test-key')), `key absent from all ${bodies.length} responses`)
check(logged.every(l => !l.includes('test-key')), `key absent from ${logged.length} server log lines`)

fake.closeAllConnections?.()
await new Promise(ok => fake.close(ok))
console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
