# Can a small open model pull needs out of a student's plan?

Written on December 23, 2026, before any plan text, prompt or keyword list existed.

## Material

40 made-up student plans. The answer key was written first and the plan text second, from the key.
Both were written by Claude, an AI model, at Pranav's request. No real student, school or document was used.

## Seven items per plan

adult, backup adult, training the adult needs, equipment, route, rescue medicine, how the student is alerted.

Each item in the key is one of:

- **a need**: the plan states it (`value`)
- **none**: the plan says it isn't needed
- **not stated**: the plan doesn't say

## Split

A seeded shuffle puts 20 plans in `tune` and 20 in `held-out`. The prompt, the choice of model and the
keyword list may only be changed by looking at `tune`. Then everything is frozen (hashes in `results/frozen.json`)
and `held-out` is run once. Whatever comes out is what gets reported.

## Counting, worst error first

- **Missed need**: the key has a need, and the answer doesn't contain it. That includes "none", "not stated" and a wrong answer.
- **Made-up need**: the answer gives a need the key doesn't have. A wrong answer in place of a real need counts here too.
- **Correct "not stated"**: the key says not stated, and so does the answer.
- **False all-clear**: the plan is silent, and the answer says "none needed". Reported separately, because it hides a gap.

An answer matches the key if it contains the accepted wording listed in the key. The accepted wording was written with the key.
Afterward every mismatch on the held-out set is read by hand. If the scorer was wrong about any, both counts are reported.

## Compared with

A simple keyword search: word lists and one or two patterns per item, tuned on the same 20 plans.
A test checks that every word in its lists appears in the tuning plans, so nothing leaks from the held-out ones.
