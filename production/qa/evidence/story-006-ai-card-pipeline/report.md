# Story 006: AI card pipeline report

- Provider / model: groq / openai/gpt-oss-120b
- Run: 2026-12-05T18:38:12.072Z
- Requested 9, received 9, rejected 6, valid 3, shipped 3
- Verdict: Shipped 3 of 3 valid card(s): balance targets hold with them.
- Output file: C:\Users\Mahmoud\Desktop\akhershahr\src\content\cards.generated.json

## Balance (worst of adaptation on and off, 400 runs per bot, seeds 1..400)
Targets: careful median within +-300 of zero; typical in debt at least 65%.

| pool | careful | typical | comfortable |
| --- | --- | --- | --- |
| before (without new cards) | careful median -241, in debt 61% | typical median -3687, in debt 97% | comfortable median -4419, in debt 100% |
| after (with valid cards) | careful median 263, in debt 40% | typical median -3252, in debt 98% | comfortable median -3875, in debt 100% |

## Shipped
- G01: New school uniform / العباية الجديدة للمدرسة
- G03: Weekly vegetable market / سوق الخضار الأسبوعي
- G06: Daily breakfast meal / وجبة الفطور اليومية

## Rejected
- G02 (Morning shift at the warehouse): G02.refuse: busy must be 1..3 days
- G04 (Late microbus): G04.van: an option may cost money or earn income, not both
- G05 (Extra shift at the workshop): G05.sell: an option may cost money or earn income, not both
- G06 (Restocking breakfast stock): G06.skip: busy must be 1..3 days
- G04 (Weekly commute): G04.uber: an option may cost money or earn income, not both
- G05 (Extra evening job): G05.rest: unknown price candle
