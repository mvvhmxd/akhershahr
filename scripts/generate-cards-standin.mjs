// Local stand-in upstream for scripts/generate-cards.mjs (story 006). Serves Anthropic /v1/messages and Ollama /api/chat
// with a few good cards and several deliberately bad ones; then runs the pipeline against itself and exits with its code.
// Usage: node scripts/generate-cards-standin.mjs [mixed|breaking] [anthropic|ollama] [--out path] [--report-dir path]
// No real API is contacted and no real key is used.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [scenario = 'mixed', provider = 'anthropic', ...rest] = process.argv.slice(2)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const T = (ar, en) => ({ ar, en })
const good = (id, icon, who, tAr, tEn, textAr, textEn, opts) => ({ id, kind: 'decision', icon, who, title: T(tAr, tEn), text: T(textAr, textEn), options: opts })
const GOOD = [
  good('G01', 'phone', 'youssef', 'باقة النت بتخلص', 'The data pack runs out', 'باقة النت خلصت قبل آخر الشهر وعند يوسف واجب لازم يتسلم أونلاين.', 'The data pack ended before month end and Youssef has homework due online.', [
    { id: 'topup', label: T('اشحن باقة ({p:mobileBundles} ج)', 'Top up the pack ({p:mobileBundles})'), cost: 'mobileBundles', effects: { education: 3 } },
    { id: 'neighbor', label: T('اطلب الواي فاي من الجيران', "Ask the neighbours for their wifi"), effects: { morale: -3, education: 1 } },
  ]),
  good('G02', 'food', 'hanan', 'حنان بتعمل كحك لحد', 'Hanan bakes for a neighbour', 'جارة في الدور التالت عايزة طبق بسكويت للضيوف وحنان فاضية الصبح.', 'A neighbour on the third floor wants a tray of biscuits for guests and Hanan is free in the morning.', [
    { id: 'bake', label: T('اعمليه (الخامات ٢٠٠ ج)', 'Bake it (ingredients 200)'), cost: 200, effects: { income: 450, health: -2 } },
    { id: 'no', label: T('اعتذري بلطف', 'Politely decline'), effects: { morale: 1 } },
  ]),
  good('G03', 'shoe', 'mariam', 'جزمة مريم اتقطعت', "Mariam's shoe split", 'نعل جزمة مريم اتفتح في الطريق للمدرسة والامتحان بكره.', 'The sole of Mariam\'s shoe opened on the way to school and the exam is tomorrow.', [
    { id: 'cobbler', label: T('الاسكافي ({p:cobbler} ج)', 'The cobbler ({p:cobbler})'), cost: 'cobbler', effects: { morale: 2 } },
    { id: 'tape', label: T('لزق وخلاص', 'Tape and move on'), effects: { morale: -3, health: -1 } },
  ]),
]
const BAD = [
  { ...GOOD[0], id: 'G04', title: T('رسالة الكهربا', 'Electricity message'), options: [{ id: 'pay', label: T('ادفع ({p:noSuchPrice} ج)', 'Pay ({p:noSuchPrice})'), effects: { morale: -1 } }, { id: 'wait', label: T('استنى', 'Wait'), effects: { morale: -2 } }] },
  { ...GOOD[1], id: 'G05', title: T('طلب من الحارة', ''), },
  { ...GOOD[2], id: 'G06', title: T('جار محتاج', 'A neighbour in need'), text: T('جارنا مسكين ومحتاج مساعدة في نقل الأثاث.', 'Our neighbour is poor and needs help moving furniture.') },
  { ...GOOD[0], id: 'G01', title: T('نفس الرقم', 'Same id again') },
  { ...GOOD[1], id: 'G08', title: T('جائزة كبيرة', 'Huge prize'), options: [{ id: 'take', label: T('خدها', 'Take it'), effects: { income: 90000 } }, { id: 'skip', label: T('سيبها', 'Leave it'), effects: { morale: -1 } }] },
]
const BREAKING = ['G01', 'G02', 'G03'].map((id, i) => ({
  id, kind: 'decision', icon: 'coin', who: 'family', weight: 2, title: T(`مكافأة ${i + 1}`, `Bonus ${i + 1}`),
  text: T('فلوس زيادة جت من شغل جانبي الأسبوع ده من غير أي تعب.', 'Extra money arrived from a side job this week without any strain.'),
  options: [{ id: 'a', label: T('خدها', 'Take it'), effects: { income: 1500 } }, { id: 'b', label: T('خدها برضه', 'Take it anyway'), effects: { income: 1500 } }],
}))
const queue = scenario === 'breaking' ? BREAKING : [...GOOD, ...BAD]
let call = 0
const reply = (res, obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
const srv = createServer((req, res) => {
  let raw = ''
  req.on('data', c => { raw += c })
  req.on('end', () => {
    const wanted = Number(/Write (\d+) new cards/.exec(JSON.parse(raw || '{}').messages?.at(-1)?.content ?? '')?.[1] ?? 3)
    const cards = queue.slice(call * 3, call * 3 + wanted)
    call += 1
    const text = `Here you go:\n\`\`\`json\n${JSON.stringify({ cards })}\n\`\`\``
    if (req.url === '/v1/messages') return reply(res, { stop_reason: 'end_turn', content: [{ type: 'text', text }] })
    if (req.url === '/api/chat') return reply(res, { message: { role: 'assistant', content: JSON.stringify({ cards }) }, done: true })
    res.writeHead(404); res.end('{}')
  })
})
await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${srv.address().port}`
const cenv = { ...process.env, ...(provider === 'ollama' ? { OLLAMA_BASE_URL: url, OLLAMA_API_KEY: 'test' } : { AI_BASE_URL: url, ANTHROPIC_API_KEY: 'test' }) }
const child = spawn(process.execPath, [resolve(root, 'scripts/generate-cards.mjs'), '--provider', provider, '--stub', '--model', 'standin-model', '--count', String(queue.length), '--batch-size', '3', ...rest], { env: cenv, stdio: 'inherit' })
child.on('exit', code => { srv.close(); process.exit(code ?? 1) })
