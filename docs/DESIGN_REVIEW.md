# آخر الشهر — End of the Month: Design Review (before code)

This document covers the three things you asked to see before I build: the price table with sources, the full list of decisions and shock events, and the salary tuning logic. Everything below will live in editable JSON (`config.json`, `decisions.json`, `events.json`, `endings.json`), so any number or card can be changed later without touching code.

The game month is **November 2026** (Sunday 1 Nov to Monday 30 Nov). Mahmoud works Sunday to Thursday, which gives 21 workdays. The salary arrives on day 1.

---

## 1. Price table (Cairo, 2026)

Each price in `config.json` gets a `source` field like the ones below. Where no reliable source exists, I mark the number as a **game estimate** and say what it is based on.

| Item | Game value (EGP) | Real 2026 figure | Source |
|---|---|---|---|
| Mahmoud's net salary | **9,000 / month** (tuned, see §4) | Admin-assistant net pay 6,000–10,000; private-sector minimum wage 7,000; Cairo average 9,780 gross | [AECID job notice, Aug 2026](https://www.facebook.com/aecidegypt/posts/job-opportunity-%EF%B8%8F-administrative-assistant-at-the-office-of-the-spanish-cooperat/1010578198632541/); [Pebl salary guide, Oct 2026](https://hellopebl.com/resources/blog/average-salary-egypt/); [Ahram, Jul 2026](https://english.ahram.org.eg/News/572096.aspx) |
| Rent after the old-rent law (Shubra, "middle" zone) | **450 / month** (10× an old rent of 45) | Middle zone: 10×, minimum 400. Prime zone: 20×, minimum 1,000. Economic zone: minimum 250. Shubra's streets fall in all three zones | [Egypt Independent](https://www.egyptindependent.com/how-to-calculate-your-monthly-rent-after-egypt-ratifies-its-old-rent-law/); [Akhbar El-Yom, Jan 2026](https://akhbarelyom.com/news/newdetails/4765382/1/) |
| Landlord's "prime zone" claim | **1,000 / month** | Prime-zone minimum | Same as above |
| Microbus ride (short line / long line) | **6 / 12** per ride | Lines that cost 5 now cost 6; lines that cost 10 now cost 12 (March 2026) | [Nabd, 14 Mar 2026](https://nabd.com/s/169491043-8dbd05) |
| Commute, Shubra to Nasr City by microbus (2 rides each way) | **36 / workday** | 6 + 12 each way | Derived from the row above |
| Commute: walk 40 minutes, then one microbus | **24 / workday** | Walking replaces the short ride | Derived |
| Commute: Uber split with a coworker | **80 / workday** (about 80 per trip, split) | UberX: base 12–15, then 3.10–4.20 per km plus a per-minute charge; about 60–100 for 15 km | [Kalam Saleem, Oct 2026](https://kalamsaleem.com/) |
| Metro ticket (fallback) | 15 | 10 for up to 9 stations, 12 up to 16, 15 up to 23, 20 up to 39 | [Cairo Governorate, Jun 2026](https://cairo.gov.eg/ar/governorate-services/transportation-services/metro/metro-tickets/) |
| Beef | **440 / kg** | 370–450; average 440 | [Al-Ahram Gate, 29 Sep 2026](https://gate.ahram.org.eg/News/5935772.aspx) |
| Whole chicken | **88 / kg** | 84–90 | [Al-Ahram Gate, 2 Nov 2026](https://gate.ahram.org.eg/News/5976590.aspx) |
| Chicken frames (هياكل) | **50 / kg** | 50 (a Luxor figure, used as a proxy) | [Youm7, 1 Nov 2026](https://www.youm7.com/story/2026/11/1/) |
| Lentils | **61 / kg** | 60.7 (Cabinet price portal) | [Masrawy, 9 Oct 2026](https://www.masrawy.com/news/news_economy/details/2026/10/9/3060211/) |
| Dry fava beans (foul) | **58 / kg** | 55–60 | [Masrawy, 23 Jun 2026](http://www.masrawy.com/news/news_economy/details/2026/6/23/3007165/) |
| Taameya sandwich | **10** | 9–15 | Same as above |
| Subsidized bread | **0.20 / loaf** (5 loaves per person per day) | 20 piastres | [Youm7, 17 Aug 2026](https://www.youm7.com/story/2026/8/17/) |
| Free-market bread (if the ration card is cut) | **1.5 / loaf** | 1–2, depending on weight | [Al-Masry Al-Youm, 11 Oct 2026](https://www.almasryalyoum.com/news/details/4379848) |
| Rice / sugar / oil, market price | 35 / kg, 34 / kg, 102 / L | 34.85, 34, 101.9 | [Masrawy, 9 Oct 2026](https://www.masrawy.com/news/news_economy/details/2026/10/9/3060211/) |
| Sugar / oil on the ration card | 12.6 / kg, 30 per 800 ml | November 2026 ration list | [Dostor](https://www.dostor.org/5759200); [Al-Masry Al-Youm](https://www.almasryalyoum.com/news/details/4398296) |
| Ration card value | **50 per person, 250 for the family** | 50 per person (unchanged since 2017); a cash subsidy of 200–300 per person has been proposed | [Reuters, 19 Aug 2026](https://www.reuters.com/world/africa/egypt-widen-cash-subsidy-scheme-cover-more-essential-foods-2026-08-19/); [Al Manassa](https://manassa.news/en/news/32301) |
| Eggs | 128 per tray of 30 | 125–130 | [Al-Mal News, 2 Nov 2026](https://almalnews.com/2144780/) |
| Daily staples (bread, vegetables, eggs, cheese, tea) | **110 / day** with the ration card | Game estimate built from the rows above (vegetables: tomatoes, potatoes and onions cost about 40–60 for 1 kg each, wholesale) | [Ahram Agri, 2 Nov 2026](https://agri.ahram.org.eg/News/170018.aspx) |
| Butagaz cylinder (official / delivery boy / shortage) | **275 / 325 / 375** | 275 official; 350–400 during shortages | [Al-Masry Al-Youm, 29 Oct 2026](https://www.almasryalyoum.com/news/details/4395927); [Al Manassa](https://manassa.news/en/news/30894) |
| Electricity (prepaid, about 300 kWh a month) | **400 / month** | 350 kWh costs 464.50; tiers run from 0.68 to 2.89 per kWh after a 12% increase in August 2026 | [Masrawy, 4 Aug 2026](https://www.masrawy.com/news/news_egypt/details/2026/8/4/3027807/); [Youm7, 1 Aug 2026](https://www.youm7.com/story/2026/8/1/) |
| Home internet (WE, 150 GB) | **296** | 296.4 including VAT | [El Balad, May 2026](https://www.elbalad.news/6971168) |
| Mobile data bundle | 37 | 37 for 1.4 GB | [El Watan, Jun 2026](https://www.elwatannews.com/news/details/8310486) |
| Tutoring, center (per subject per month) | **375** | 350–400 per subject per month (first year of secondary school) | [Masrawy, 11 Aug 2026](https://www.masrawy.com/news/news_economy/details/2026/8/11/3031310/) |
| Tutoring, small group / private (per session) | **250 / 450** | Large center group 120–180; small group 250–350; private 400–600 | Same as above |
| Teta's chronic medicines (blood pressure, diabetes, cholesterol), brand / generic per month | **450 / 260** | Concor 5 mg costs 72 vs. 42 for generic Bisocard. EDA approved 10–20% increases on about 40 drugs (effective January 2027) | [Doctor News Web](https://doctornewsweb.com/); [Al Manassa, Oct 2026](https://manassa.news/en/news/34411). Game estimate: three drugs, priced using the Concor/Bisocard ratio |
| Private clinic visit (كشف) | **500** | At least 500 for a specialist; up to 1,000 for a consultant | [Al Khaleej, 27 May 2026](https://www.alkhaleej.ae/2026-05-27/) |
| Mariam's uniform (trousers and shirt) | **320** | T-shirt 100–205; trousers 120–275 | [Youm7, 6 Sep 2026](https://www.youm7.com/story/2026/9/6/) |
| Public school fees | already paid in October (255 of 320) | 320 per year in two installments | [Masrawy, 23 Jun 2026](https://www.masrawy.com/news/education-schooleducation/details/2026/6/23/3007307/) |
| Hanan's small gold ring (2 g, 21 karat) | **≈ 11,800 when sold** (after the dealer's cut) | 6,145 per gram of 21 karat | [Youm7, 2 Nov 2026](https://www.youm7.com/story/2026/11/2/) |
| Wedding nuqta | 100 / 300 | **Game estimate.** No reliable typical figure exists; the only 2026 coverage is a viral 1-million-pound wedding | [BBC Arabic](https://www.bbc.com/arabic/articles/cly957jzwxxo), context only |
| Hanan's homemade food sales | 150–450 profit per order | **Game estimate** | — |
| School trip, phone screen, plumber, water heater repair | 200; 450 (cheap) / 1,200 (original); 200; 350 | **Game estimates** | — |

**Fuel shock values.** The March 2026 hike raised fuel prices by up to 17% (diesel went from 17.50 to 20.50) ([Reuters](https://www.reuters.com/business/energy/egypt-raises-domestic-fuel-prices-by-up-17-amid-global-energy-turmoil-2026-03-10/)). In the game, the shock mirrors that: microbus fares rise by about 17% (rounded up to whole pounds), and food prices follow by 5% two days later. Fuel prices were unchanged at the October 2026 review, so a November hike is a plausible scenario, not a reported event.

---

## 2. Stats and rules

| Stat | Start | What it means | When it hits zero (no instant game over) |
|---|---|---|---|
| Money (EGP) | 9,000 on day 1 | Big number at the top in the accent color; it ticks down on screen | A **borrow card** appears: your brother, the grocer's notebook, or selling Hanan's ring |
| Health (الصحة) | 70 | The family's physical health | **Emergency night:** forced hospital costs (≈ 900, borrowed if needed); Health resets to 25 |
| Morale (المزاج) | 65 | Mood and relationships at home | **Big fight:** Hanan goes to her mother's for 2 days (no food orders, takeaway costs); Morale resets to 25 |
| Education (الدراسة) | 60 | How Youssef and Mariam are doing at school | **School calls the parents:** a forced catch-up choice; Education resets to 20; recorded for the ending |
| Debt (الديون) | 0 | Owed to the grocer, your brother, or the gam'eya | Creditors refuse new loans once their limit is reached |

The run ends on **day 30**, or earlier if the family **can't pay the rent** when the landlord comes and there's no one left to borrow from.

**Daily drift.** Stats drift every day based on standing choices. The food plan moves Health and Morale, the commute moves Health, Morale and the risk of being late, and the tutoring plan moves Education. Stats also slip a little each day on their own, so always picking the cheapest option slowly breaks something.

**Hidden effects.** Every option shows its **cost** plainly. Stat effects show only as arrows: one arrow is visible per option, and the rest show as "?". Some effects are delayed through **chains**: a choice sets a flag that later triggers a worse card.

**Daily flow.** Each day has a morning card (day, date, balance, a one-line ticker), then 1 to 3 decision cards, then an evening summary. The summary shows what came in, what went out and how the stats changed, plus one small human moment picked by state. For example: "Mariam asked why we're having lentils again. Teta said lentils are good for the brain. Mariam said her brain is fine."

**Runs.** Randomness is seeded and the seed is in the URL (`?seed=4821`), so the same seed plus the same choices replays the same month. Progress saves to localStorage after every choice.

---

## 3. Content

### 3a. Decision pool (48 cards)

The table uses these abbreviations: H = Health, M = Morale, E = Education, D = Debt, ⚑ = sets a chain flag. Costs are taken from the price table.

| # | Card | When | Options (cost → main effects) |
|---|---|---|---|
| D01 | **Commute this week** | Days 1, 8, 15, 22 | Microbus, two rides (36/day → neutral) · Walk 40 min + one microbus (24/day → H+, M−, ⚑ may be late) · Split an Uber with Sameh (80/day → M+, always on time, ⚑ Sameh may stop) |
| D02 | Driver charges more than the official fare | After the fuel shock | Pay the extra (+3 per ride this week) · Argue and get off (M−, walk, may be late) · Pay and call the hotline (M+, money unchanged, nobody answers) |
| D03 | Sameh stops sharing the Uber | Chain from D01 | Pay the full fare (160/day) · Go back to the microbus |
| D04 | Late to work | Chain (walking, traffic) | Accept the day's deduction (−430) · Promise to stay late all week (H−, M−) · Blame the Ring Road (50% chance it works) |
| D05 | **Food this week** | Days 1, 8, 15, 22 | Meat once + chicken once (615 → H+, M+) · Chicken twice (350 → neutral) · Frames, lentils and foul (220 → H−, M−) |
| D06 | Mahmoud's breakfast at work | Random | Foul and taameya from the cart (25/day for the week) · Hanan packs sandwiches (0, Hanan has less time) · Skip it (H−) |
| D07 | Surprise visit from Hanan's sister and her kids | Random | Cook chicken (180, M+) · Koshary from the shop (150) · Tea and biscuits (30, M−) |
| D08 | The kids want guavas at the market | Random | A kilo (35) · Half a kilo (18) · "Next time" (M−) |
| D09 | The bakery line is an hour long | Random (needs the ration card) | Wait (Hanan loses the morning, one fewer food order) · Buy free-market bread for 3 days (90) |
| D10 | **Youssef's tutoring plan** | Day 1 or 2 | Small group for math and physics + center for the rest (2,750 → E++) · Center groups for all four subjects (1,500 → E+) · Free platform and YouTube (100 for data → E slight, M−, ⚑) |
| D11 | **Tutoring session vs. the electricity meter** (the meter is beeping) | Week 2 | Pay the tutor (250, ⚑ the power may run out) · Recharge the meter (250, Youssef misses the session, E−) · Recharge 100 and ask the tutor to wait (M−, ⚑ the tutor talks) |
| D12 | The teacher's booklet (ملزمة) | Random | Buy it (120) · Photocopy a friend's (30, E−) · Skip it (E−−) |
| D13 | Youssef's monthly test at the center | Week 3 | Extra revision session (150, E+) · Let him study alone |
| D14 | Youssef wants an evening job at a phone shop | Random | Yes (+600 this month, E−−) · Fridays only (+250, E−) · No |
| D15 | Youssef's phone screen cracked (school WhatsApp groups) | Random | Original screen (1,200) · Cheap screen from Ataba (450, ⚑ 40% chance it breaks again) · Live with the cracks (E−, M−) |
| D16 | Mariam's school trip to the Pharaonic Village | Random | Pay (200, M+) · "Next time" (M−) · Ask the teacher for a discount (100, M−) |
| D17 | Mariam's uniform is torn | Random | New trousers and shirt (320) · Hanan patches it (0, M−) · A cousin's hand-me-down (0, ⚑ owe the aunt a favor) |
| D18 | Mariam's art project | Random | Buy supplies (80) · Improvise at home (Hanan's time) · Skip it (E−) |
| D19 | The teacher says Mariam's reading is slipping | Week 2–3 | Private reading sessions (4 × 150) · Hanan teaches her in the evenings (M−, E+) · Ignore it (E−) |
| D20 | **Teta's medicines for the month** | Days 2–4 | Brand (450) · Generic (260, small H risk) · Skip a week (195, ⚑ Teta gets dizzy) |
| D21 | Teta's checkup at the insurance clinic | Week 2 | Go (Hanan loses a morning) · Skip it (⚑) |
| D22 | **Mariam has a fever** | Random (also a shock) | Private pediatrician (500) · Government hospital (30, Mahmoud loses a day, −430) · Ask the pharmacist (80, ⚑ the fever comes back worse) |
| D23 | Mahmoud's back pain | Random | Physiotherapy (300) · Painkillers (60) · Ignore it (⚑ it gets worse) |
| D24 | Prepaid meter is low | When credit runs low | Recharge 300 · Recharge 150 and stop using the heater (M−) · Recharge 50 now (⚑ it runs out again soon) |
| D25 | **The butagaz cylinder is empty** | Once or twice | Official distributor's cart (275, wait a day, no food orders) · Delivery boy now (325) · Borrow the neighbor's cylinder (0, ⚑ you owe a favor) |
| D26 | Internet package renewal | Around day 10 | WE 150 GB (296) · Mobile bundles only (120, E−) · Share the neighbor's Wi-Fi for 100 (⚑ slow, M−) |
| D27 | The water heater broke (November nights are cold) | Random | Repair it (350) · Boil water on the stove (⚑ gas runs out sooner) · Cold showers (H−, M−) |
| D28 | Water leak from the flat upstairs | Random | Pay your share of the plumber (200) · Argue with the neighbor (M−) · Ignore it (⚑ the ceiling gets worse) |
| D29 | The satellite receiver broke before the derby | Random | Fix it (150) · Watch at the café (40, Mahmoud M+) · Listen on the radio (M−) |
| D30 | **The neighbor's daughter's wedding** | Random | Nuqta 300 · Nuqta 100 · Skip it and face the talk (M−, ⚑ the neighbor goes cold) |
| D31 | Condolences in the village (Mahmoud's cousin) | Random | Family trip to Menoufia (200 + a lost day) · Phone call (M−, family judgment) · Mahmoud goes alone (150, H−) |
| D32 | Collection for a coworker's newborn | Random | 100 · 50 · Avoid him all week (M−) |
| D33 | **Gam'eya offer** | Days 2–6 | Take an early turn (+6,000 now, D +6,000, installments 600) · Take a late turn (pay 600 now, lump sum next month) · Don't join |
| D34 | Gam'eya installment is due | Chain from D33 | Pay it (600) · Ask for a delay (M−, ⚑ pressure from the organizer) |
| D35 | **Short on money** (borrow card) | Whenever money runs out | Your brother Ahmed (up to 3,000, M−, ⚑ he'll ask for it back) · The grocer's notebook (up to 2,000, ⚑ reminder) · Sell Hanan's ring (+11,800, M−−, ⚑ recorded for the ending) |
| D36 | The grocer asks for part of the notebook | Chain | Pay 500 · Promise next week (⚑ credit stops) · Shop at the far grocer (M−) |
| D37 | Your brother needs his money back (his son's school fees) | Chain | Pay it all back · Pay half · Ask for time (M−−) |
| D38 | Installment offer on a washing machine (the old one leaks) | Random | Take it (first installment 900, D +9,900) · Repair the old one (400) · Wash by hand (H−, M−) |
| D39 | Weekend side gig for Mahmoud | Random | Bookkeeping for a shop on Fridays (+800, H−, M−) · Deliveries on a friend's motorbike (+1,000, H−−, ⚑ risk) · Rest (M+) |
| D40 | **A big order for Hanan** (5 kg of mahshi for an engagement) | Random | Accept (−450 for ingredients now, +1,200 in 3 days, ⚑ gas runs out sooner) · Ask for a 50% deposit (40% chance the customer walks) · Decline |
| D41 | Promote Hanan's Facebook page | Random | 100 boost (more orders) · Word of mouth · Youssef designs a flyer (E−, M+) |
| D42 | A customer won't pay | Chain or random | Insist (gets 70%, M−) · Let it go · Agree to installments |
| D43 | **A call-center job offer for Hanan** (starts next month, 7,500) | Week 3 | Accept (ending: a new income next month, M?) · Decline · Ask for part-time |
| D44 | Mariam's birthday | Random | Small cake from the shop (180) · Hanan bakes one (40) · Postpone it (M−−) |
| D45 | The derby at the café with friends | Random | Go (50, M+) · Watch at home |
| D46 | Youssef's shoes split open | Random | New pair (450) · The cobbler (60) · Glue (⚑ M−) |
| D47 | Teta's medicine went up 15% at the pharmacy | Random | Pay it · Switch to generic · Buy half a box |
| D48 | The family wants a Friday on the Nile corniche | Fridays | Felucca and roasted corn (200, M++) · Just walk (30, M+) · Stay home |

### 3b. Shock events (20; S01–S03 are guaranteed every run)

| # | Shock | Trigger | What happens |
|---|---|---|---|
| S01 | **Fuel price increase** | Guaranteed, days 9–13 (a rumor appears on the ticker the night before) | Microbus fares rise 17% overnight and Uber 10%; food prices follow by 5% **two days later** |
| S02 | **Old-rent law: the landlord wants the new amount** | Guaranteed, days 3–5 | Pay the legal 450 · He says your street was classified "prime" and wants 1,000 → pay it · Ask to see the committee's list (M−, ⚑ he comes back around day 18 with a lawyer's letter). **If you can't pay, the run ends.** |
| S03 | **Ration card suddenly deactivated** | Guaranteed, days 6–20 | Queue at the supply office (lose a workday, −430; 60% chance it's reactivated) · Give up subsidized bread and oil this month (bread +30/day, oil and sugar +150) |
| S04 | Electricity tariff change | Random | Recharges cost 12% more from now on |
| S05 | Rumor of a pound devaluation | Random | Shops add 3% "just in case." Stock up on rice and oil now (400, protects you from the next hike) · Ignore it |
| S06 | Sick child | Random (or chain) | Mariam's fever card (D22); its "worse" version costs a 500 visit plus 250 for antibiotics |
| S07 | Bonus cut at work | Random | The 1,000 bonus expected on day 20 becomes 500, or nothing |
| S08 | Teta falls | Chain (skipped medicine or checkup), small random chance | Clinic and X-ray (800) · Government hospital (lose a day) · Rest at home (H−−) |
| S09 | Butagaz price increase | Random, often right after S01 | The official cylinder price rises to 325 |
| S10 | Medicine shortage (نواقص الأدوية) | Random | Teta's brand drug is missing: imported alternative (+150) · Switch to generic · Search pharmacies across Shubra (lose a day, M−) |
| S11 | Water cut for two days | Random | Bottled water (120) · Fill buckets from the mosque (M−) |
| S12 | Evening power cut during exam week | Random | Rechargeable lamp (250) · Candles (20, E−) · Study at a cousin's house (M−) |
| S13 | Phone stolen on the microbus | Random | A used phone (1,500) · An old Nokia (M−, fewer WhatsApp food orders for Hanan) |
| S14 | The school asks for a "voluntary donation" | Random | 100 · 0 (M−) |
| S15 | The building's water pump broke | Random | Each flat pays 300 · Refuse (⚑ low water pressure) |
| S16 | Accident on the Ring Road | Random workday | Mahmoud is late (D04) |
| S17 | Weekly price creep | Every Sunday (passive) | Grocery prices +1% |
| S18 | Good news: a bag of rice and ghee from the village | Random | Food costs −150 this week |
| S19 | Good news: Hanan's stuffed pigeon goes viral in the building's WhatsApp group | Random | Two extra orders |
| S20 | Good news: overtime pay | Random | +400 |

A typical run has 2–3 guaranteed shocks, 5–8 random shocks and about 45 decisions, which comes to roughly 6–9 minutes of play.

### 3c. Chains (choices that come back)

| Choice | What comes back later |
|---|---|
| Skipping Teta's medicine or checkup | Dizziness, then a fall (S08), which costs more than the medicine would have |
| The pharmacist's advice for Mariam's fever | The fever returns worse (visit + antibiotics) |
| Walking to work | A chance of being late each day (D04) |
| The grocer's notebook | The grocer asks for part of it (D36); if you put him off, credit stops |
| Borrowing from your brother | He asks for it back (D37) |
| Skipping the nuqta | When the water leaks from upstairs (D28), the neighbor won't help |
| The cheap phone screen | A 40% chance it breaks again |
| A 50-pound meter recharge | The meter runs out again soon (D24) |
| Boiling water on the stove, or Hanan's big orders | The butagaz cylinder empties earlier (D25) |
| Free online tutoring all month | Youssef's monthly test goes badly (E drop) |

### 3d. Endings (9 variants, picked by priority)

| # | Ending | Condition |
|---|---|---|
| 1 | **The landlord** (الإيجار) | Couldn't pay the rent, so the run ended early |
| 2 | **The gold is gone** (الدهب راح) | Hanan's ring was sold: "the family is okay, but Hanan sold her ring" |
| 3 | **Teta's health slipped** (تيتة تعبت) | Teta's chain flags are set and Health < 35 |
| 4 | **Youssef dropped tutoring** (يوسف ساب الدروس) | Free online tutoring, or Education < 30 |
| 5 | **The notebook is full** (النوتة اتقفلت) | Debt > 3,000 |
| 6 | **A quiet house** (البيت ساكت) | Morale < 30 |
| 7 | **Scraped through** (على الحركرك) | Net between −1,000 and 0 |
| 8 | **We made it** (عدّت) | Net ≥ 0 and every stat ≥ 40 |
| 9 | **Another month** (شهر وعدّى) | Fallback |

Here, net = balance − debt.

The day 30 screen shows the final balance, debt, every stat, the ending text, and **4 real facts** with sources, stated plainly:

- The private-sector minimum wage is 7,000.
- The ration card is worth 50 per person and hasn't changed since 2017.
- In March 2026, fuel went up by as much as 17%.
- Under the old-rent law, rents rise 10× or 20× with minimums of 250, 400 or 1,000.
- Tutoring costs 350–400 per subject per month.
- Electricity went up 12% in August 2026.

A **share button** draws an image card ("I ended the month at −1,240 EGP. Could you do better?") with the seed link, and uses the phone's share sheet or a download.

---

## 4. Salary tuning logic

The goal: a **careful player ends the month near zero** (median net between −300 and +300), and **most players end in debt** (at least 65% of typical runs finish with net < 0).

**Step 1: the careful budget.** This is the cheapest path that still keeps every stat above zero, given the guaranteed shocks:

| Line | Careful choice | EGP |
|---|---|---|
| Daily staples, 30 days | With the ration card | 3,300 |
| Protein | 2 cheap weeks + 2 chicken weeks (all-cheap breaks Morale and Health) | 1,140 |
| Commute | Microbus, 21 workdays, with the fuel shock from day ~11 | 830 |
| Rent | Legal amount | 450 |
| Electricity | Recharges, including the tutoring-vs-meter card | 420 |
| Butagaz | One cylinder | 275 |
| Internet | WE 150 GB | 296 |
| Tutoring | Center for all subjects | 1,500 |
| Teta's medicines | Generic | 260 |
| Mariam (uniform patch, trip, project) | Mixed | 200 |
| Social (nuqta 100, coworker 50) | Minimum that avoids penalties | 150 |
| Expected random shocks | 5–8 shocks, average ≈ 160 each | ≈ 1,000 |
| **Total careful spend** | | **≈ 9,800** |
| Minus Hanan's expected profit | About 2–3 accepted orders | −800 |
| **Required salary** | | **≈ 9,000** |

**Step 2: simulation.** A headless script (`npm run tune`) plays 2,000 seeded months with three bot players:

- **Careful:** cheapest option that keeps stats above 20.
- **Typical:** weighted random, leaning toward the middle option.
- **Comfortable:** picks the better option for the family.

It reports each bot's median and spread of final net, and how often each ending fires.

**Step 3: adjust.** I adjust only `salary` and, if needed, the shock frequency in `config.json` until the careful bot's median is within ±300 and the typical bot ends in debt at least 65% of the time. The script prints the final numbers, and I'll put them in the README so you can re-tune after editing prices.

---

## 5. Technical notes

- **Stack.** The project already runs TypeScript + Vite without React, which your spec allows ("or plain JS if simpler"). The game logic is a pure, unit-tested rules module that reads `config.json`, `decisions.json`, `events.json` and `endings.json`, with Arabic and English text side by side in each entry.
- **Language and layout.** Egyptian Arabic is the default, with an English toggle. The layout is proper RTL with a bundled open-license Arabic font, and it's mobile-first: big tap targets that fit one-handed play.
- **Look.** Faded concrete, cheap fluorescent white, and one strong accent color (money green) for the balance. I'll draw simple flat SVG icons myself: microbus, ration card, prepaid meter, butagaz, a pill strip, a notebook. Sound effects are subtle and synthesized, with a mute toggle.
- **Deliverables.** A published public link, a source zip, and a one-page README on how to edit prices and add decisions and events.
