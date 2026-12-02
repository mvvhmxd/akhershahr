# آخر الشهر · End of the Month

A short 3D browser game about one Cairo household making one salary last 30 days. You run the
money of Mahmoud's family in Shubra through November 2026: one salary on day 1, prices that move,
and 1 to 3 everyday choices per day. Egyptian Arabic by default (RTL) with an English toggle.
Static site, no backend. All game content lives in JSON under `src/content/`.

```bash
pnpm install
pnpm dev        # local dev server
pnpm test       # content validation, simulation rules, determinism, balance targets
pnpm tune       # salary tuning report: 2,000 runs each for the careful / typical / comfortable bots
pnpm build      # typecheck + production build into dist/
pnpm smoke      # after build: headless playthrough with screenshots in shots/
```

Add `?seed=1234` to the URL to replay the same month. Runs save to `localStorage`, so a refresh keeps the run.

## Edit prices — `src/content/config.json`

Every number the player pays lives in `prices`, each with a unit, a category and its source:

```json
"chickenKg": { "value": 90, "unit": "per kg", "category": "food", "source": "Ahram Agri, 2 Nov 2026" }
```

- Change `value` and update `source`. Text uses prices through placeholders such as `{p:chickenKg}`, so labels update by themselves.
- `category` (`food`, `transport`, `energy`, `gas`, `medicine`, `other`, `fixed`) controls which shocks move the price. A fuel hike multiplies `transport`; `fixed` never moves.
- `salary.value` is the monthly pay. After changing prices or salary, run `pnpm tune`. Targets: the careful bot's median ends near zero (±300 EGP) and at least 65% of typical runs end in debt. `pnpm test` checks both.
- `rules` holds the daily stat drift, cards per day, shock rate, bonus day and the stat reset values after a "zero" event.

## Add a decision — `src/content/decisions.json`

```json
{
  "id": "D53", "kind": "decision", "icon": "school", "who": "mariam",
  "window": [5, 25], "weight": 1,
  "title": { "ar": "...", "en": "..." },
  "text":  { "ar": "...", "en": "..." },
  "options": [
    { "id": "pay",  "label": { "ar": "...", "en": "..." }, "cost": "schoolTrip", "show": ["morale"], "effects": { "morale": 4 } },
    { "id": "skip", "label": { "ar": "...", "en": "..." }, "effects": { "morale": -3 },
      "note": { "ar": "...", "en": "..." } }
  ]
}
```

- **When it appears:** `days` (exact days), `window` (random day in a range), `guaranteed` (always appears once in that range), `when` (a condition such as `{ "flag": "fuelHike" }` or `{ "stat": "health", "lt": 30 }`), `repeat` and `weight`. `chainOnly: true` cards appear only when another choice schedules them.
- **Cost:** a number, a price key (`"cost": "clinicVisit"`) or `{ "price": "beefKg", "mult": 2 }`. The cost is always shown on the button.
- **Effects:** `health`, `morale`, `education` (deltas), `income`, `debt` / `repay`, `plan` (changes a daily habit such as the commute), `set` / `clear` flags, `deduction` (pay docked next month), and `schedule` to bring a follow-up card back later: `{ "card": "D30", "in": [3, 6], "chance": 0.5 }`.
- **Hidden effects:** `show` lists the stats whose direction the player can see. Everything else shows as "?".
- `outcomes` gives an option random results: `[{ "chance": 0.6, "effects": {...}, "note": {...} }, ...]`.
- `icon` names are in `src/ui/icons.ts` (microbus, food, pill, ration, meter, gas, school, phone and others). `who` is `mahmoud`, `hanan`, `youssef`, `mariam`, `teta` or `family`, and the 3D character reacts.

## Add an event — `src/content/events.json`

Events use the same card format with `"kind": "shock"` or `"good"`, plus:

- `chance`: probability per eligible day. `guaranteed: [from, to]` makes it certain (the fuel hike, the old-rent increase and the ration-card cancellation work this way).
- `onShow`: effects applied when the card appears, before the player chooses. Price shocks use `"mult": { "transport": 1.17 }`, and food follows two days later with `"delayedMult": { "in": 2, "mult": { "food": 1.05 } }`.
- `ticker`: the next morning's one-line headline.
- `critical: true` events can end the month early (for example rent you can't pay).

## Other content

`endings.json` holds the 9 endings. They're picked by `when` conditions in order, and each ending has real facts with sources for the last screen. `moments.json` holds news-ticker lines and the evening "human moments". `pnpm test` validates every card reference, price key, placeholder and translation, so a typo fails the tests instead of breaking the game.

## Code map

| Path | Role |
| --- | --- |
| `src/sim/` | Pure, seeded month simulation (`engine.ts`), types, content validator, balance bots |
| `src/ui/` | Card UI, HUD, strings, flat SVG icons, share-image card |
| `src/scene/` | The live 3D Shubra apartment, family animation, asset table |
| `src/game/config.ts`, `tuning.ts` | Cosmetic and next-month tuning values exposed in the Preview's Tweak panel |
| `docs/DESIGN_REVIEW.md` | Approved design: prices with sources, decision list, events, salary logic |

3D characters and props are AI-generated GLB models stored in project storage (`assets.lock.json`). Fonts: Lalezar and Cairo (SIL Open Font License).
