// Trains the player-style classifier offline and writes src/content/styleModel.json (story 003).
// Every bot plays the same seeds; after each day its profile (src/sim/profile.ts) is recorded and labelled with the
// bot's style. A multinomial logistic regression (plain JS, full-batch gradient descent, no randomness) is fitted on
// the training seeds and scored on held-out seeds, overall and by day. Adaptation is switched off while generating
// data so the model learns the player, not the shocks it caused. Deterministic: fixed seed lists, fixed start weights.
// Usage: node scripts/train-style.mjs
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'

const TRAIN = [1, 400]
const TEST = [10001, 10200]
const BOT_STYLE = { careful: 'saver', typical: 'balanced', comfortable: 'spender', borrower: 'borrower' }
const LABELS = ['saver', 'borrower', 'spender', 'balanced']
const EPOCHS = 600
const RATE = 0.4
const L2 = 0.001

const server = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { content } = await server.ssrLoadModule('/src/content/index.ts')
  const { pick } = await server.ssrLoadModule('/src/sim/bots.ts')
  const eng = await server.ssrLoadModule('/src/sim/engine.ts')
  const { features, FEATURE_NAMES } = await server.ssrLoadModule('/src/sim/profile.ts')
  content.config.adapt.enabled = false

  /** Plays one month with a bot; returns the feature vector after each day. */
  const play = (seed, bot) => {
    const s = eng.createRun(content, seed)
    const days = []
    for (let g = 0; s.phase !== 'ended'; g += 1) {
      if (g > 5000) throw new Error(`${bot}/${seed} did not finish`)
      if (s.phase === 'morning') eng.startCards(content, s)
      else if (s.phase === 'cards') {
        if (s.current) eng.choose(content, s, pick(bot, content, s, eng.currentView(content, s)))
        else { eng.endDay(content, s); days.push({ day: s.day, f: features(s.profile) }) }
      } else eng.nextDay(content, s)
    }
    return days
  }
  const dataset = ([a, b]) => {
    const rows = []
    for (let seed = a; seed <= b; seed += 1) for (const [bot, style] of Object.entries(BOT_STYLE)) {
      for (const d of play(seed, bot)) if (d.f.some(v => v !== 0)) rows.push({ day: d.day, f: d.f, y: LABELS.indexOf(style) })
    }
    return rows
  }
  const train = dataset(TRAIN)
  const test = dataset(TEST)

  const dim = FEATURE_NAMES.length
  const mean = Array.from({ length: dim }, (_, i) => train.reduce((n, r) => n + r.f[i], 0) / train.length)
  const std = mean.map((m, i) => Math.sqrt(train.reduce((n, r) => n + (r.f[i] - m) ** 2, 0) / train.length) || 1)
  const z = r => r.f.map((v, i) => (v - mean[i]) / std[i])
  const X = train.map(z)
  const W = LABELS.map(() => new Array(dim).fill(0))
  const B = LABELS.map(() => 0)
  const logits = x => W.map((w, k) => w.reduce((n, wi, i) => n + wi * x[i], B[k]))
  const probs = x => { const l = logits(x), t = Math.max(...l), e = l.map(v => Math.exp(v - t)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s) }
  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    const gW = LABELS.map(() => new Array(dim).fill(0))
    const gB = LABELS.map(() => 0)
    X.forEach((x, n) => {
      const p = probs(x)
      for (let k = 0; k < LABELS.length; k += 1) {
        const e = p[k] - (train[n].y === k ? 1 : 0)
        gB[k] += e
        for (let i = 0; i < dim; i += 1) gW[k][i] += e * x[i]
      }
    })
    for (let k = 0; k < LABELS.length; k += 1) {
      B[k] -= RATE * gB[k] / X.length
      for (let i = 0; i < dim; i += 1) W[k][i] -= RATE * (gW[k][i] / X.length + L2 * W[k][i])
    }
  }

  const predict = r => { const p = probs(z(r)); return p.indexOf(Math.max(...p)) }
  const acc = rows => rows.length ? rows.filter(r => predict(r) === r.y).length / rows.length : 0
  const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d
  const byDay = {}
  for (let d = 1; d <= content.config.month.days; d += 1) {
    const rows = test.filter(r => r.day === d)
    if (rows.length) byDay[d] = round(acc(rows))
  }
  const perStyle = Object.fromEntries(LABELS.map((l, k) => [l, round(acc(test.filter(r => r.y === k)))]))
  const lateDays = test.filter(r => r.day >= 8)
  const model = {
    version: 1,
    labels: LABELS,
    botStyle: BOT_STYLE,
    features: FEATURE_NAMES,
    mean: mean.map(v => round(v, 6)),
    std: std.map(v => round(v, 6)),
    weights: W.map(w => w.map(v => round(v, 6))),
    bias: B.map(v => round(v, 6)),
    training: { method: 'multinomial logistic regression, full-batch gradient descent', epochs: EPOCHS, rate: RATE, l2: L2,
      trainSeeds: TRAIN, heldOutSeeds: TEST, samples: train.length, heldOutSamples: test.length, adaptationDuringData: 'off' },
    accuracy: { overall: round(acc(test)), fromDay8: round(acc(lateDays)), perStyle, byDay },
  }
  writeFileSync('src/content/styleModel.json', JSON.stringify(model, null, 1) + '\n')
  console.log(`held-out accuracy ${model.accuracy.overall} (day 8+: ${model.accuracy.fromDay8}); per style ${JSON.stringify(perStyle)}`)
  console.log('by day', JSON.stringify(byDay))
} finally {
  await server.close()
}
