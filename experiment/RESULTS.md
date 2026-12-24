# Results, December 23, 2026

Model: Qwen3.5-9B (4-bit), run offline on a MacBook with an Apple M4 and 16 GB of memory, using MLX.
20 held-out plans, run once after everything was frozen (`results/frozen.json`). 18 seconds a plan.

| | Missed needs | Made-up needs | Correct "not stated" | False all-clear |
|---|---|---|---|---|
| Qwen3.5-9B | 6 of 70 | 9 | 58 of 62 | 0 |
| Keyword search | 44 of 70 | 9 | 61 of 62 | 0 |

## After reading every mismatch by hand

The scorer was too strict three times for the model and once for the keyword search:

- Vera, training: the model answered "trained to use it", quoting the sentence about her epinephrine. Right. (Same for the keyword search.)
- Sofia and Ben, alert: the plans say no separate alert is needed because they hear the alarm. The model answered "hears the alarm". Right in substance.

| | Missed needs | Made-up needs |
|---|---|---|
| Qwen3.5-9B | 5 of 70 | 6 |
| Keyword search | 43 of 70 | 8 |

The first table is the one to quote. It's what the frozen scorer said.

## What the model got wrong

- **Missed:** Zara's white cane, Grace's hand signal, Colin's picture card, the ventilator training for Yusuf's helper, and Nurse Voss as Wren's helper.
- **Made up:** nothing was invented. All 73 quotes it gave are really in the plans. It put real things in the wrong place, like calling an epinephrine injector "equipment".

## Against our targets

- Missed needs, target fewer than 5 in 100: **not met** (6 of 70 is about 9 in 100).
- Made-up needs, target fewer than 2 in 100: **not met** (9 of 140 items is about 6 in 100).
- Better than a keyword search: met on missed needs, a tie on made-up needs.

## Why not to read too much into this

- The plans are made up, and short: about 66 words each. Real documents run to many pages.
- Claude, an AI model, wrote the key, the plans, the prompt and the scorer. It didn't tune on the held-out plans, but it had written them, so this isn't a blind test.
- 70 needs is a small number. The true miss rate could plausibly be anywhere from about 4 to 17 in 100.
- The keyword lists came only from the 20 tuning plans. A longer list would miss less.
- One model, one run. Four were compared on the tuning plans, and one of those was dropped before the prompt was final.

## What changed while tuning

With the first prompt, the 9B model answered "none needed" for 33 of the 76 items where a plan was silent, which would hide real gaps.
Clearer wording brought that to 1. We also added a rule that an answer with no real quote from the plan becomes "not stated".
On the held-out plans that rule changed nothing, because the wording had already fixed it.
