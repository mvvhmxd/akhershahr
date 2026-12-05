/**
 * Content and state types for the month simulation. Content lives in `src/content/*.json`;
 * the engine in `engine.ts` reads it and mutates a JSON-serializable `RunState`.
 */
export type Lang = 'ar' | 'en'
export type Text = { ar: string; en: string }
export type StatKey = 'health' | 'morale' | 'education'
export const STATS: StatKey[] = ['health', 'morale', 'education']
export type PriceCategory = 'food' | 'transport' | 'energy' | 'gas' | 'medicine' | 'other' | 'fixed'
export const CATEGORIES: PriceCategory[] = ['food', 'transport', 'energy', 'gas', 'medicine', 'other', 'fixed']
export type DebtSource = 'brother' | 'grocer' | 'gameya'
export type Member = 'mahmoud' | 'hanan' | 'youssef' | 'mariam' | 'teta' | 'family'
export type PlanKey = 'commute' | 'food' | 'tutoring'

export type AdaptGroup = 'family' | 'debt'

/** Running totals of how a player has chosen so far; see `profile.ts`. Pure counters, no randomness. */
export type Profile = {
  /** Choices recorded. */
  n: number
  /** Choices that had at least two affordable options. */
  multi: number
  /** Of those, how many took the cheapest / the dearest option. */
  cheapest: number
  priciest: number
  spent: number
  familySpent: number
  /** Loans taken from the borrow card. */
  borrows: number
  /** Options that put the family on an installment or other debt. */
  debtOptions: number
  /** Sums sampled after each choice; divide by n for the averages. */
  statSum: number
  moneySum: number
  debtSum: number
}

export type Price = { value: number; unit: string; category: PriceCategory; source: string }

export type PlanEffect = { price?: string; health?: number; morale?: number; education?: number; late?: number }

export type Config = {
  month: { year: number; month: number; days: number; workdays: number[]; source: string }
  salary: { value: number; source: string }
  dayPay: { value: number; source: string }
  start: { health: number; morale: number; education: number; meter: number; gas: number }
  rules: {
    drift: Record<StatKey, number>
    cardsPerDay: number[]
    shockRate: number
    maxCardsPerDay: number
    orderChance: number
    orderProfit: [number, number]
    bonusDay: number
    bonus: number
    meterDaily: number
    zeroReset: Record<StatKey, number>
    passiveShortfallPenalty: number
    awayTakeaway: number
    weeklyCreep: number
  }
  credit: { brotherMax: number; grocerMax: number; ringValue: number; source: string }
  /** End-of-month score weights. Read only by `score.ts`, never by the sim. */
  score: { money: number; stats: Record<StatKey, number>; zeroPenalty: number; source: string }
  /** Month-reads-the-player settings: which weeks adapt, which cards count as family needs or debt, and how hard each style shifts them. */
  adapt: {
    enabled: boolean
    startWeek: number
    weekDays: number
    minChoices: number
    minConfidence: number
    groups: Record<AdaptGroup, string[]>
    /** "card:option" pairs that put the family on an installment or other debt. */
    debtOptions: string[]
    multipliers: Record<string, Record<AdaptGroup, number>>
    source: string
  }
  /** Build-time AI card pipeline limits (story 006). Read only by `validate.ts` and `scripts/generate-cards.mjs`, never by the sim. */
  cardGen?: CardGenConfig
  plans: Record<PlanKey, Record<string, PlanEffect>>
  defaults: Record<PlanKey, string>
  prices: Record<string, Price>
  labels: Record<string, Text>
}

/** Limits for generated cards and the balance gate; values live in `config.json` under `cardGen`. */
export type CardGenConfig = {
  idPattern: string
  options: { min: number; max: number }
  /** Largest absolute stat change per option or outcome. */
  maxStatDelta: number
  maxIncome: number
  /** Largest plain-number cost. */
  maxCost: number
  weight: { min: number; max: number }
  maxOutcomes: number
  icons: string[]
  who: Member[]
  /** Effect keys a generated card may use. */
  allowedEffects: string[]
  /** Same targets as tests/balance.test.ts, with adaptation off. */
  balance: { runs: number; carefulMedianAbs: number; typicalDebtMin: number }
  defaults: { count: number; batchSize: number; maxTokens: number; timeoutMs: number; out: string; reportDir: string }
  source: string
}

export type CostSpec = number | string | { price: string; mult?: number; add?: number }

export type Cond = {
  flag?: string
  notFlag?: string
  tag?: string
  plan?: PlanKey
  is?: string | string[]
  stat?: StatKey | 'money' | 'debt' | 'loans' | 'net' | 'day' | 'meter' | 'gas' | 'grocer' | 'brother'
  counter?: string
  lt?: number
  lte?: number
  gt?: number
  gte?: number
  workday?: boolean
  weekday?: number[]
  seen?: string
  notSeen?: string
  all?: Cond[]
  any?: Cond[]
  not?: Cond
}

export type Schedule = { card: string; in: [number, number]; chance?: number }

export type Effects = {
  health?: number
  morale?: number
  education?: number
  setStat?: Partial<Record<StatKey, number>>
  income?: number
  debt?: Partial<Record<DebtSource, number>>
  repay?: Partial<Record<DebtSource, number | 'all' | 'half'>>
  savings?: number
  deduction?: number | 'day'
  set?: string[]
  clear?: string[]
  tags?: string[]
  plan?: Partial<Record<PlanKey, string>>
  schedule?: Schedule[]
  mult?: Partial<Record<PriceCategory, number>>
  delayedMult?: { in: number; mult: Partial<Record<PriceCategory, number>> }
  counter?: Record<string, number>
  meter?: number
  meterSet?: number
  gas?: number
  busy?: number
  away?: number
  orderBonus?: number
  orders?: number
  bonus?: number
  ring?: boolean
  end?: 'rent'
}

export type Outcome = { chance: number; effects?: Effects; note?: Text }

export type Option = {
  id: string
  label: Text
  note?: Text
  cost?: CostSpec
  effects?: Effects
  show?: StatKey[]
  when?: Cond
  outcomes?: Outcome[]
}

export type CardKind = 'decision' | 'shock' | 'good' | 'zero' | 'borrow'

export type Card = {
  id: string
  kind: CardKind
  icon: string
  who?: Member
  title: Text
  text: Text
  options: Option[]
  when?: Cond
  days?: number[]
  window?: [number, number]
  guaranteed?: [number, number]
  weight?: number
  chance?: number
  repeat?: number
  chainOnly?: boolean
  critical?: boolean
  ticker?: Text
  onShow?: Effects
  priority?: number
  /** True for a card written by the build-time AI pipeline (`scripts/generate-cards.mjs`); the card UI shows a tag. */
  aiGenerated?: boolean
}

export type Moment = { id: string; text: Text; when?: Cond; weight?: number }

export type Ending = { id: string; title: Text; text: Text; when?: Cond; tone: 'good' | 'mixed' | 'hard' }
export type Fact = { id: string; text: Text; source: string; url: string }

export type Content = {
  config: Config
  decisions: Card[]
  events: Card[]
  tickers: Text[]
  moments: Moment[]
  endings: Ending[]
  facts: Fact[]
}

export type LedgerLine = { label: Text; amount: number; note?: 'notebook' | 'short' | 'deduction' }

export type DaySnapshot = { day: number; money: number; net: number; debt: number } & Record<StatKey, number>

export type RunState = {
  v: 1
  seed: number
  rng: number
  day: number
  phase: 'morning' | 'cards' | 'evening' | 'ended'
  money: number
  savings: number
  deductions: number
  debts: Record<DebtSource, number>
  stats: Record<StatKey, number>
  flags: string[]
  counters: Record<string, number>
  plans: Record<PlanKey, string>
  mult: Record<PriceCategory, number>
  pendingMults: { day: number; mult: Partial<Record<PriceCategory, number>> }[]
  scheduled: { day: number; card: string }[]
  guaranteed: Record<string, number>
  seen: Record<string, number>
  queue: string[]
  current: string | null
  shownApplied: boolean
  pending: { card: string; option: string } | null
  meter: number
  gas: number
  busy: number
  away: number
  orderBonus: number
  extraOrders: number
  bonus: number
  zeroCount: Record<StatKey, number>
  ledger: LedgerLine[]
  dayStart: { money: number; net: number; debt: number; stats: Record<StatKey, number> }
  history: DaySnapshot[]
  ticker: Text | null
  momentsUsed: string[]
  moment: Text | null
  tags: string[]
  lastNote: Text | null
  endReason: 'rent' | 'month' | null
  ending: string | null
  choices: number
  unranked: boolean
  log: { day: number; card: string; option: string }[]
  /** The player's choices so far, summarised for the style classifier. */
  profile: Profile
  /** Whether this month adapts its shocks (fixed when the month starts, so a resumed month keeps it). */
  adapt: boolean
  /** True for a live-room month: the style comes from the room (`setWeekStyle`), never from this player's own profile. */
  roomRun: boolean
  /** Style the month used for each week (keyed by week number); a room host may set it before the week's first beginDay. */
  styleByWeek: Record<number, string>
}

/** A card ready for display: resolved costs, availability and visible effect hints. */
export type OptionView = {
  id: string
  label: Text
  cost: number
  income: number
  affordable: boolean
  needsBorrow: boolean
  arrows: Partial<Record<StatKey, number>>
  hidden: boolean
}

export type CardView = {
  id: string
  kind: CardKind
  icon: string
  who: Member
  title: Text
  text: Text
  options: OptionView[]
  vars: Record<string, number>
  /** Set when the card was written by the AI card pipeline. */
  aiGenerated?: boolean
}

export type DayResult = {
  ledger: LedgerLine[]
  income: number
  spent: number
  deltas: Record<StatKey, number>
  debtDelta: number
  moment: Text | null
  ended: boolean
}
