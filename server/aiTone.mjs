// Scripted tone check for AI family lines (story 004). Pure: no I/O, no clock. The model is told the tone rules in
// the system prompt (server/ai.mjs); this is the second, mechanical line of defence. A failed check means the
// server answers 502 {error:'tone'} and the client shows its scripted line instead.
// All limits and word lists live in TONE below.

export const TONE = {
  /** Length bounds per kind. Words are whitespace-separated tokens. Letter is ~90 words, so 110 leaves slack. */
  bounds: {
    reaction: { minChars: 6, maxChars: 240, maxWords: 45, multiline: false },
    evening: { minChars: 6, maxChars: 240, maxWords: 45, multiline: false },
    ticker: { minChars: 6, maxChars: 150, maxWords: 25, multiline: false },
    moment: { minChars: 10, maxChars: 280, maxWords: 50, multiline: false },
    letter: { minChars: 40, maxChars: 800, maxWords: 110, multiline: true },
  },
  /** Quote characters that must not wrap a line (opening or closing). */
  quoteChars: '"“”«»‘’„\'`',
  /** Banned Arabic fragments, matched as substrings AFTER normalisation (see normAr), so prefixes like ال are covered. */
  bannedAr: [
    'بائس', 'يائس', 'مسكين', 'مسكينة', 'يا حرام', 'ياحرام', 'غلبان', 'تعيس', 'تعيسة', 'فقير', 'فقراء', 'معدم',
    'مأساة', 'مأساوي', 'دموع', 'منكوب', 'قلب مكسور', 'ضحية',
  ],
  /**
   * Modern Standard Arabic words the Egyptian dialect does not use (or uses with another meaning). The family speaks pure
   * Cairene Egyptian, so a line with any of these is rejected and the scripted Egyptian line is shown instead. Matched as
   * whole words after normalisation, also with a و/ف/ل/ب prefix.
   */
  msaAr: [
    'هذا', 'هذه', 'هؤلاء', 'ذلك', 'تلك', 'الذي', 'التي', 'الذين', 'اللذان', 'سوف', 'لماذا', 'ماذا', 'كيف', 'متى',
    'الآن', 'لكن', 'لكنّ', 'لكنه', 'لكنها', 'لكننا', 'ليس', 'ليست', 'لسنا', 'نحن', 'يجب', 'ينبغي', 'يوجد', 'توجد',
    'أيضا', 'أيضاً', 'فقط', 'جدا', 'جداً', 'عندما', 'هكذا', 'لقد', 'لدينا', 'لدي', 'لديه', 'لديها',
    'سنحاول', 'سنعمل', 'سنكمل', 'سندفع', 'سنجد', 'سيكون', 'ستكون', 'سنكون', 'لأننا', 'لكي', 'حيث', 'بينما', 'مازلنا', 'لازلنا',
    'نستطيع', 'يستطيع', 'نريد', 'يريد', 'بنسبة', 'المساء', 'جلس', 'جلست', 'جلسوا',
  ],
  /** Banned English words; a few inflections (s, ing, ed, ly, ness) are matched too. */
  bannedEn: [
    'poor', 'miserable', 'pathetic', 'tragic', 'tragedy', 'suffer', 'wretched', 'hopeless', 'helpless', 'desperate',
    'despair', 'pity', 'heartbreaking', 'heartbroken', 'devastating', 'devastated', 'victim', 'charity', 'unfortunate',
  ],
}

/** Arabic normalisation for matching only: drop diacritics/tatweel, unify alef, ya and ta marbuta, collapse spaces. */
const normAr = s => s
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ')

const BANNED_AR = TONE.bannedAr.map(normAr)
const MSA_AR = new Set(TONE.msaAr.map(normAr))
/** True when an Arabic line uses a Modern Standard Arabic word (whole word, optionally behind one of و ف ل ب). */
const hasMsa = t => normAr(t).split(/[^\u0621-\u064a]+/).some(w => w && (MSA_AR.has(w) || (w.length > 3 && 'وفلب'.includes(w[0]) && MSA_AR.has(w.slice(1)))))
const BANNED_EN = new RegExp(`\\b(?:${TONE.bannedEn.join('|')})(?:s|es|ing|ed|ly|ness)?\\b`, 'i')

/**
 * Checks one generated line.
 * @param {unknown} text the model output, already trimmed or not
 * @param {{kind: string, lang: string}} opts kind: reaction|evening|ticker|moment|letter, lang: ar|en
 * @returns {{ok: boolean, reason?: string}} reason is a short code when not ok
 */
export function checkLine(text, { kind, lang } = {}) {
  const fail = reason => ({ ok: false, reason })
  const b = TONE.bounds[kind]
  if (!b) return fail('bad_kind')
  if (lang !== 'ar' && lang !== 'en') return fail('bad_lang')
  if (typeof text !== 'string') return fail('not_text')
  const t = text.trim()
  if (t.length < b.minChars) return fail('too_short')
  if (t.length > b.maxChars) return fail('too_long')
  if (t.split(/\s+/).length > b.maxWords) return fail('too_many_words')
  if (!b.multiline && /[\r\n]/.test(t)) return fail('multiline')
  if (/\n\s*\n/.test(t)) return fail('blank_line')
  if (/https?:|www\.|\.(?:com|net|org|io)\b|@\w/i.test(t)) return fail('url')
  if (/[*_#`~>|]|\[[^\]]*\]|^\s*(?:[-•]|\d+[.)])\s/m.test(t)) return fail('markdown')
  if (/\p{Extended_Pictographic}|️/u.test(t)) return fail('emoji')
  if (TONE.quoteChars.includes(t[0]) || TONE.quoteChars.includes(t.at(-1))) return fail('quoted')
  const hasArabic = /[؀-ۿ]/.test(t)
  const hasLatin = /[A-Za-z]/.test(t)
  if (lang === 'ar' && (!hasArabic || hasLatin)) return fail('script')
  if (lang === 'en' && (hasArabic || !hasLatin)) return fail('script')
  if (lang === 'ar' && BANNED_AR.some(w => normAr(t).includes(w))) return fail('banned_word')
  if (lang === 'ar' && hasMsa(t)) return fail('msa')
  if (lang === 'en' && BANNED_EN.test(t)) return fail('banned_word')
  return { ok: true }
}
