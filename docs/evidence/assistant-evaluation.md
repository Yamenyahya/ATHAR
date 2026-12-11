# Assistant language-understanding evaluation

Command: `cd server && npm run eval:assistant` (run on 2026-12-12, no database needed).

Method: 116 labelled messages (84 plain English, 13 with typos, 19 Egyptian Arabic) with the expected intent and, where relevant, the expected city, cause, skill, days, time window, date, mode, transport or 'which one'. A message counts as fully correct only if the intent and every labelled slot are right. The baseline is a plain keyword matcher (lower-case substring search over English keywords, no normalisation, no typo tolerance, no Arabic).

**Limitation:** the messages were written by the project team, who also wrote the vocabulary, so the result is a regression check and a fair comparison with the baseline on the same set, not accuracy on real users. Five messages are deliberately outside what the assistant handles (weather, jokes, ordering food) and are expected to be answered with the 'did not catch that' help message.

ATHAR assistant NLU evaluation: 116 labelled messages, 97 labelled slots

| System | Intent accuracy | Slot accuracy | Fully correct | English | With typos | Arabic |
|---|---|---|---|---|---|---|
| Keyword baseline | 39.7% | 36.1% | 27.6% | 29/84 | 3/13 | 0/19 |
| ATHAR assistant | 99.1% | 97.9% | 97.4% | 84/84 | 10/13 | 19/19 |

Messages the assistant still gets wrong (3):
- "medicl camp in mansora": expected find, got find {"cities":["Mansoura"],"causes":[]}
- "volunter oportunities on wensday": expected find, got find {"days":[]}
- "sign me upp for the frist one": expected join, got null {}
