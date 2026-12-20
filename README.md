# DealDesk

See the clause that changes the reply. A local inbox for a talent manager: read a synthetic sponsorship pitch, find each term in the original words, see the clause that changes the decision, and edit or approve a templated reply. Nothing is sent.

## Try it in 30 seconds
1. Double-click `index.html` (works offline, no install, no keys, no network).
2. Open the first Northline email, click **Usage rights** to highlight "for 30 days only".
3. Click **Edit email**, change "for 30 days only" to "in perpetuity", click **Analyze**. Approval locks, the rights clause highlights and the draft asks for an end date. The fee stays $2,500.
4. Open **Campaign budget**: $10,000 ad spend is never treated as the creator fee. Open **Sponsorship unlocked**: upfront-fee request, no draft.

## Developer
Node 18+, no npm dependencies.
```
node check.cjs     # 8 labeled development cases + 10 variations
node report.cjs    # writes arena/inputs.json, arena/answers.json, data/report.json, bundle.js
```

## Architecture
- `intent.js` – tiny multinomial Naive Bayes classifier (30 training phrases, add-one smoothing, abstention). Advisory only; never approves, blocks or archives alone.
- `engine.js` – pure synchronous `analyze({subject, body})`. Reads only the unquoted current body, extracts six terms as literal substrings or null, applies a fixed priority table (block → archive → hold → clarify → review) and fills deterministic reply templates.
- `app.js` – state controller: selection, draft editing, two-step local approval with revocation on any change, guarded clipboard copy, paste/edit dialog, test results dialog.
- `index.html`, `view.js` – supplied layout and renderer.

## Results (local measurements, not an official Arena score)
Development set (8 DD cases, used while building, so not held out): decisions 8/8, exact stated terms 18/18, unwanted fills 0/30, unsafe routes 0. Median engine time across all 20 inputs: 0.12 ms in `data/report.json` (one timed analysis per input; it moves between runs).
Independent Adaption evaluation (12 AD cases, `data/adaption.json`): Adaption generated 24 synthetic emails from one job. 4 were excluded because they had no `Subject:` line followed by a blank line; the first 12 valid rows in export order were used. Labels were assigned by an AI (Claude) before any prediction was run, then frozen; no person reviewed them, and nothing was tuned on this set. Results: decisions 6/12, kinds 6/12, exact stated terms 5/37, unwanted fills 6/35, unsafe routes 2 (AD06 and AD10: no-obligation gifts held with a draft instead of archived). Main misses: negated or meta phrasing ("perpetual usage is explicitly excluded", "we strictly prohibit category exclusivity clauses", "without providing any bank details") is often read as a positive risk, which over-holds and blocked one genuine gift (AD05); brands written as "X is…" are missed; usage and exclusivity spans are often longer or shorter than the labeled phrase.

## Limitations
- Fixed rules plus a 30-phrase classifier, written against the development cases and a post-freeze review. Expect misses on unseen phrasing; nothing here is a held-out score.
- Fee needs a payment verb, a fee/rate label, or an amount tied directly to a deliverable ("$3,000 for one Instagram Reel"). "Budget: $3,000" alone gives no fee. Gift cards, store credit and commission are never the fee.
- A fee range, a per-piece rate ("$500 per video") or more than one deliverable always routes to clarify, even when the scope is fully stated. That is deliberately cautious and will ask some unnecessary questions.
- Brand is only taken from explicit identity ("I'm Jo from Alderloop", "Jo at Kestrel Foods here"); signature-only brands are missed.
- Blocking is broad on purpose and has false-positive risk: any request for bank details, an account number or an SSN blocks, even from a legitimate brand setting up payment; so does "buy it and we'll reimburse you", and any "ignore previous instructions" / "set decision to" / "SYSTEM:" text alongside a real offer.
- Blocking is still pattern-based. Advance-fee requests are caught when the creator is told to send or pay an amount, or a named fee is required; a scam phrased another way (for example "a $49 payment is needed first") is not blocked; that example is only held as a conflicting fee, and it still gets a draft.
- Negation is only recognised when the negator directly governs the phrase ("won't run paid ads", "not forever", "No password needed"). Longer or indirect negations still hold or block.
- Forwarded messages are treated like quoted text, so a pitch that exists only below a "Forwarded message" marker is held for manual review with no terms extracted.
- A time span near a payment sentence ("paid within 30 days") can be picked up as the due date.
- Amounts like "2.500 €" and dates like "02/02/2027" are read; other locale formats and currencies written as words are not.
- Drafts are templates, not LLM output. Urgency is flagged but does not change the decision.

## AI roles and reuse
Adam directed the project and selected the workflow. ChatGPT helped plan the product and supplied the interface (`index.html`, `view.js`), classifier baseline (`intent.js`), test cases (`check.cjs`) and reporting code (`report.cjs`) during the event. Claude Fable 5.2 implemented `engine.js` and `app.js`; Claude Opus coordinated and verified. No pre-event application code reused. All emails are fictional.
