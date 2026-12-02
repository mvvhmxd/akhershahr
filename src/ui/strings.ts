import type { Lang, Text } from '../sim/types'

/** Interface text. Card, event and ending text live in `src/content/*.json`. */
export const UI = {
  title: { ar: 'آخر الشهر', en: 'End of the Month' },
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
  playSeed: { ar: 'العب شهر رقم {seed}', en: 'Play month #{seed}' },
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
  tuned: { ar: 'شهر متعدّل (Tweak)', en: 'Tuned run (Tweak)' },
  score: { ar: 'نقط الشهر', en: 'Month score' },
  scoreStat: { ar: '{stat} {v} × {w}', en: '{stat} {v} × {w}' },
  scoreZero: { ar: '{stat} وصلت للصفر × {n}', en: '{stat} hit zero × {n}' },
  scoreTotal: { ar: 'المجموع', en: 'Total' },
  scoreRent: { ar: 'الإيجار مندفعش: الشهر ده ترتيبه تحت أي شهر كمل للآخر.', en: 'Rent went unpaid: this month ranks below every month that made it to payday.' },
  scoreUnranked: { ar: 'شهر متعدّل: النقط مش داخلة الترتيب.', en: 'Tuned run: this score is not ranked.' },
  loading: { ar: 'بنفتح باب الشقة…', en: 'Opening the flat…' },
  retry: { ar: 'حاول تاني', en: 'Retry' },
  loadFailed: { ar: 'التحميل وقف. النت غالبًا.', en: 'Loading stopped. Probably the internet.' },
  no3d: { ar: 'الشقة الـ3D مش شغالة على الجهاز ده، بس اللعبة شغالة عادي.', en: 'The 3D flat cannot run on this device, but the game works fine.' },
  family: { ar: 'العيلة', en: 'The family' },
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
