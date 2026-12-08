import type { Lang, Text } from '../sim/types'

/** Interface text. Card, event and ending text live in `src/content/*.json`. */
export const UI = {
  title: { ar: 'آخر الشهر', en: 'End of the Month' },
  joinTitle: { ar: 'انضم للشهر', en: 'Join the month' },
  joinHint: { ar: 'كله بيلعب نفس الشهر بنفس المرتب ونفس المفاجآت. اكتب اسمك وادخل.', en: 'Everyone plays the same month: same salary, same shocks. Type your name and come in.' },
  yourName: { ar: 'اسمك', en: 'Your name' },
  joinBtn: { ar: 'ادخل العمارة', en: 'Join the building' },
  roomEyebrow: { ar: 'أوضة {code}', en: 'Room {code}' },
  yourFloor: { ar: 'الدور {n}', en: 'Floor {n}' },
  waitHost: { ar: 'استنى اللي فاتح الأوضة يبدأ الشهر.', en: 'Waiting for whoever opened the room to start the month.' },
  readYou: { ar: 'الشهر قرأك على إنك {style}', en: 'The month read you as {style}' },
  readRoom: { ar: 'الشهر قرأ الأوضة على إنها {style}', en: 'The month read the room as {style}' },
  readingRoom: { ar: 'الشهر بيقرا الأوضة…', en: 'The month is reading the room…' },
  style_saver: { ar: 'بيحوّش', en: 'a saver' },
  style_borrower: { ar: 'بيستلف عشان يعدّي', en: 'a borrower' },
  style_spender: { ar: 'بيصرف على البيت', en: 'a spender on the home' },
  style_balanced: { ar: 'ماشي بالمعقول', en: 'a balanced one' },
  roomFinished: { ar: 'الشهر خلص في الأوضة دي. بص على الشاشة الكبيرة.', en: 'This room has finished its month. Look at the big screen.' },
  inRoom: { ar: 'في الأوضة: {n}', en: 'In the room: {n}' },
  connecting: { ar: 'بنوصّل بالأوضة...', en: 'Connecting to the room...' },
  roomChip: { ar: 'أوضة {code} · الدور {floor}', en: 'Room {code} · floor {floor}' },
  roomNotFound: { ar: 'الأوضة دي مش موجودة أو خلص وقتها. اسأل المضيف على كود جديد.', en: 'That room does not exist or has expired. Ask the host for a new code.' },
  roomFull: { ar: 'العمارة كاملة (٨ أدوار).', en: 'The building is full (8 floors).' },
  roomStarted: { ar: 'الشهر بدأ خلاص. تقدر تدخل بس لو كنت فيه قبل كده.', en: 'The month has already started. Only players who were already in can rejoin.' },
  roomNetwork: { ar: 'مفيش اتصال بالسيرفر. جرب تاني.', en: 'Cannot reach the server. Try again.' },
  hostOpen: { ar: 'افتح أوضة', en: 'Open a room' },
  singlePlayer: { ar: 'لعب فردي', en: 'Single player' },
  peekHide: { ar: 'شوف المشهد', en: 'See the scene' },
  peekShow: { ar: 'رجّع الكارت', en: 'Back to the card' },
  multiplayer: { ar: 'لعب جماعي', en: 'Multiplayer' },
  upToPlayers: { ar: 'لحد {n} لعيبة', en: 'up to {n} players' },
  multiHint: { ar: 'ادخل بكود الأوضة اللي على الشاشة الكبيرة، أو افتح أوضة من الجهاز ده.', en: 'Join with the code on the big screen, or open a room from this device.' },
  roomCodeLabel: { ar: 'كود الأوضة (٤ حروف)', en: 'Room code (4 letters)' },
  roomCodeBad: { ar: 'الكود ٤ حروف إنجليزي، زي KQRT.', en: 'The code is 4 letters, like KQRT.' },
  hostHere: { ar: 'افتح أوضة جديدة', en: 'Open a new room' },
  bigScreen: { ar: 'اعرض الأوضة على شاشة كبيرة', en: 'Show a room on a big screen' },
  roomOpenFailed: { ar: 'مش قادرين نفتح أوضة دلوقتي. جرب تاني.', en: 'Could not open a room right now. Try again.' },
  youHost: { ar: 'إنت فاتح الأوضة. قول لصحابك يفتحوا اللعبة، يدوسوا «لعب جماعي» ويكتبوا الكود ده:', en: 'You opened this room. Tell your friends to open the game, tap Multiplayer and type this code:' },
  hostStartPhone: { ar: 'ابدأ الشهر للكل', en: 'Start the month for everyone' },
  playAlone: { ar: 'العب لوحدك', en: 'Play alone' },
  hostIntro: { ar: 'شاشة كبيرة للعمارة، وكل عيلة تلعب الشهر من موبايلها. نفس المرتب ونفس المفاجآت للكل.', en: 'One big screen for the building; every family plays the month on a phone. Same salary, same shocks for all.' },
  hostOpenFailed: { ar: 'مش قادرين نفتح أوضة دلوقتي. جرب تاني.', en: 'Could not open a room right now. Try again.' },
  hostScan: { ar: 'افتح اللعبة، دوس «لعب جماعي» واكتب الكود', en: 'Open the game, tap Multiplayer and type the code' },
  hostOrOpen: { ar: 'أو افتح', en: 'or open' },
  hostFamilies: { ar: 'العيلات في العمارة: {n} من {max}', en: 'Families in the building: {n} of {max}' },
  hostWaiting: { ar: 'العمارة فاضية. مستنيين أول عيلة…', en: 'The building is empty. Waiting for the first family…' },
  hostStart: { ar: 'يلا نبدأ الشهر', en: 'Start the month' },
  hostFinish: { ar: 'خلّص الشهر', en: 'Finish now' },
  hostSure: { ar: 'متأكد؟ دوس تاني', en: 'Sure? Tap again' },
  hostNewRoom: { ar: 'أوضة جديدة', en: 'New room' },
  hostBadToken: { ar: 'الجهاز ده مش هو اللي فتح الأوضة.', en: 'This screen did not open the room.' },
  hostMoveIn: { ar: 'عيلة {name} سكنت الدور {n}', en: "{name}'s family moved into floor {n}" },
  hostStandings: { ar: 'الترتيب', en: 'Standings' },
  roomBoard: { ar: 'ترتيب الأوضة دلوقتي', en: 'Room standings so far' },
  roomBoardFinal: { ar: 'الترتيب النهائي للأوضة', en: 'Final room standings' },
  roomBoardWait: { ar: 'لسه فيه عيلات بتلعب. الترتيب بيتحدث لوحده.', en: 'Some families are still playing. The board updates by itself.' },
  you: { ar: 'إنت', en: 'you' },
  hostFinal: { ar: 'الترتيب في آخر الشهر', en: 'Standings at the end of the month' },
  hostTop: { ar: 'الأول في العمارة', en: 'Top of the building' },
  hostDay: { ar: 'يوم {d}', en: 'Day {d}' },
  hostNotYet: { ar: 'لسه', en: 'Not yet' },
  hostDone: { ar: 'خلّص', en: 'Done' },
  hostStopped: { ar: 'وقف عند يوم {d}', en: 'Stopped on day {d}' },
  hostRent: { ar: 'الإيجار مندفعش', en: 'Rent unpaid' },
  hostOffline: { ar: 'مش متصل', en: 'Offline' },
  hostFloorShort: { ar: 'د{n}', en: 'F{n}' },
  hostPts: { ar: 'نقطة', en: 'pts' },
  tagline: { ar: '٣٠ يوم. مرتب واحد. وأسعار مابتستناش حد.', en: '30 days. One salary. Prices that wait for no one.' },
  intro: {
    ar: 'إنت مسؤول عن فلوس بيت محمود. محمود موظف إداري في شركة في مدينة نصر، والمرتب {salary} جنيه بينزل أول الشهر. في البيت حنان ويوسف ومريم وتيتة، والشقة إيجار قديم في شبرا. المطلوب: توصلوا للمرتب الجاي.',
    en: "You run the money for Mahmoud's household. Mahmoud is an admin assistant in Nasr City; his salary of {salary} pounds lands on the 1st. At home: Hanan, Youssef, Mariam and Teta, in an old-rent flat in Shubra. The job: make it to the next payday.",
  },
  how: {
    ar: 'كل يوم فيه قرار أو اتنين. كل اختيار بيوجع حاجة. الأسهم بتوري اللي باين، و«؟» معناها إن فيه حاجات هتبان بعدين.',
    en: 'Every day brings a decision or two. Every choice hurts something. Arrows show what you can see; "?" means some effects show up later.',
  },
  newMonth: { ar: 'ابدأ شهر جديد', en: 'Start a new month' },
  continue: { ar: 'كمّل الشهر', en: 'Continue the month' },
  playSeed: { ar: 'العب الشهر اللي اتبعتلك', en: 'Play the shared month' },
  monthNo: { ar: 'شهر رقم {seed}', en: 'Month #{seed}' },
  dayOf: { ar: 'يوم {d} من {n}', en: 'Day {d} of {n}' },
  morning: { ar: 'صباح الخير', en: 'Good morning' },
  wallet: { ar: 'في المحفظة', en: 'In the wallet' },
  breaking: { ar: 'عاجل', en: 'Breaking' },
  letsGo: { ar: 'يلا بينا', en: "Let's go" },
  evening: { ar: 'آخر اليوم', en: 'End of the day' },
  sleep: { ar: 'ننام', en: 'Sleep' },
  payday: { ar: 'المرتب نزل!', en: 'Payday!' },
  toPayday: { ar: 'يوم المرتب', en: 'To payday' },
  nothingToday: { ar: 'يوم هادي. محدش صرف حاجة غير الأساسيات.', en: 'A quiet day. Nothing beyond the basics.' },
  onTab: { ar: 'على النوتة', en: 'on the tab' },
  noMoney: { ar: 'مفيش فلوس', en: 'no money' },
  deducted: { ar: 'هيتخصم', en: 'Deducted' },
  todayIn: { ar: 'دخل', en: 'In' },
  todayOut: { ar: 'خرج', en: 'Out' },
  health: { ar: 'الصحة', en: 'Health' },
  morale: { ar: 'المعنويات', en: 'Morale' },
  education: { ar: 'المذاكرة', en: 'Schooling' },
  debt: { ar: 'الديون', en: 'Debt' },
  free: { ar: 'ببلاش', en: 'Free' },
  daily: { ar: 'من النهارده كل يوم', en: 'Every day from now' },
  hidden: { ar: 'فيه حاجات مش باينة', en: 'Some effects are hidden' },
  next: { ar: 'كمّل', en: 'Continue' },
  needsBorrow: { ar: 'محتاج تستلف', en: 'You would need to borrow' },
  short: { ar: 'ناقصك {n}', en: 'You are {n} short' },
  endEarly: { ar: 'الشهر خلص بدري', en: 'The month ended early' },
  monthNet: { ar: 'صافي الشهر', en: "The month's net" },
  cash: { ar: 'في الإيد', en: 'Cash' },
  owed: { ar: 'عليك', en: 'Owed' },
  facts: { ar: 'أرقام حقيقية', en: 'Real numbers' },
  source: { ar: 'المصدر', en: 'Source' },
  share: { ar: 'شارك النتيجة', en: 'Share your result' },
  shareLine: { ar: 'خلّصت الشهر بـ {n} جنيه. تقدر تعمل أحسن؟', en: 'I ended the month at {n} EGP. Could you do better?' },
  shareSaved: { ar: 'الصورة اتحفظت', en: 'Image saved' },
  linkCopied: { ar: 'اللينك اتنسخ', en: 'Link copied' },
  replay: { ar: 'نفس الشهر تاني', en: 'Replay this month' },
  again: { ar: 'شهر جديد', en: 'New month' },
  menu: { ar: 'القايمة', en: 'Menu' },
  back: { ar: 'رجوع', en: 'Back' },
  restart: { ar: 'ابدأ الشهر من الأول', en: 'Restart this month' },
  quit: { ar: 'الشاشة الرئيسية', en: 'Main screen' },
  language: { ar: 'English', en: 'عربي' },
  sound: { ar: 'الصوت', en: 'Sound' },
  creditsTitle: { ar: 'الشكر والحقوق', en: 'Credits' },
  tuned: { ar: 'شهر متعدّل (Tweak)', en: 'Tuned run (Tweak)' },
  score: { ar: 'نقط الشهر', en: 'Month score' },
  scoreStat: { ar: '{stat} {v} × {w}', en: '{stat} {v} × {w}' },
  scoreZero: { ar: '{stat} وصلت للصفر × {n}', en: '{stat} hit zero × {n}' },
  scoreTotal: { ar: 'المجموع', en: 'Total' },
  scoreRent: { ar: 'الإيجار مندفعش: الشهر ده ترتيبه تحت أي شهر كمل للآخر.', en: 'Rent went unpaid: this month ranks below every month that made it to payday.' },
  scoreUnranked: { ar: 'شهر متعدّل: النقط مش داخلة الترتيب.', en: 'Tuned run: this score is not ranked.' },
  loading: { ar: 'بنقلب في النتيجة…', en: 'Flipping the calendar…' },
  retry: { ar: 'حاول تاني', en: 'Retry' },
  loadFailed: { ar: 'التحميل وقف. النت غالبًا.', en: 'Loading stopped. Probably the internet.' },
  no3d: { ar: 'الشقة الـ3D مش شغالة على الجهاز ده، بس اللعبة شغالة عادي.', en: 'The 3D flat cannot run on this device, but the game works fine.' },
  family: { ar: 'العيلة', en: 'The family' },
  aiTag: { ar: 'مكتوب بالذكاء الاصطناعي', en: 'AI-written' },
  letterTitle: { ar: 'جواب من البيت', en: 'A letter from home' },
  letterFrom: { ar: 'محمود وحنان والعيال', en: 'Mahmoud, Hanan and the kids' },
  credits: { ar: 'عيلة خيالية. أسعار حقيقية من نوفمبر ٢٠٢٦.', en: 'A fictional family. Real prices from November 2026.' },
} satisfies Record<string, Text>

export type UiKey = keyof typeof UI

export const WHO: Record<string, Text> = {
  mahmoud: { ar: 'محمود', en: 'Mahmoud' },
  hanan: { ar: 'حنان', en: 'Hanan' },
  youssef: { ar: 'يوسف', en: 'Youssef' },
  mariam: { ar: 'مريم', en: 'Mariam' },
  teta: { ar: 'تيتة', en: 'Teta' },
  family: { ar: 'العيلة', en: 'The family' },
}

const WEEKDAYS: Record<Lang, string[]> = {
  ar: ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
}
const MONTHS: Record<Lang, string[]> = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}

const formatters: Partial<Record<Lang, Intl.NumberFormat>> = {}
export function num(n: number, lang: Lang): string {
  formatters[lang] ??= new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US', { maximumFractionDigits: 0 })
  return formatters[lang]!.format(Math.round(n))
}

/** Money with an explicit sign when asked: "−450 ج" / "−450 EGP". */
export function money(n: number, lang: Lang, signed = false): string {
  const sign = signed ? (n > 0 ? '+' : n < 0 ? '−' : '') : n < 0 ? '−' : ''
  const unit = lang === 'ar' ? 'ج' : 'EGP'
  return `${sign}${num(Math.abs(n), lang)} ${unit}`
}

export function t(key: UiKey, lang: Lang, vars: Record<string, string | number> = {}): string {
  return fill(UI[key][lang], lang, vars)
}

export function fill(text: string, lang: Lang, vars: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = vars[k]
    if (v === undefined) return m
    return typeof v === 'number' ? num(v, lang) : v
  })
}

export function dateLine(year: number, month: number, day: number, lang: Lang): string {
  const wd = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return lang === 'ar' ? `${WEEKDAYS.ar[wd]} ${num(day, 'ar')} ${MONTHS.ar[month - 1]}` : `${WEEKDAYS.en[wd]}, ${MONTHS.en[month - 1]} ${day}`
}

export const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
