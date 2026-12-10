# Agentic clarity guidelines — writing PRD, spec and reply text that a human can act on

Researched and verified 2026-09-21. Every source cited below was checked on that date. `UNVERIFIED` marks the claims that could not be. No study measures how long a reviewer takes to decide on LLM-written spec text.

Audience: people who maintain the Shopware agentic harness, and the agents that write PRDs, tech specs and Specs Editor replies.

---

## Contents

- 0. Scope and readers
- 1. The problem in one page
- Fixtures
- 2. Why models write like this
- 3. What it costs the reader
- 4. Term policy
- 5. Shape box
- 6. Pattern catalogue
- 7. Patterns and solutions overview
- 8. Executive summary
- 9. Apply to this project
- 10. Sources

## 0. Scope and readers

This guideline covers what a harness agent writes for a human to read and act on, in three groups.

1. Question blocks: the question sentence, its options, the `[agent]` notes and the agent's own answers.
2. Requirements: FR, BR and AC sentences, and the wording of the tests that back them.
3. Communication while agents work on a design: Specs Editor chat replies, run reports and explanations in the terminal.

Briefs and reports between agents are out of scope.

A PRD is read by the merchant or product owner, the agency project manager and the partner architect. A tech spec is read by PHP, Storefront (Twig and JS) and Administration (Vue) developers, a QA engineer and the architect. The person answering questions on the Specs Editor page is often the least technical of them, and they decide.

One test applies everywhere: can the reader answer or act without the author present? Amazon's six-page memos are read in silence at the start of the meeting, without the author's voice-over [Bezos 2017]. Anthropic's prompting guide applies the same test to prompts: a colleague with little context must be able to follow the text [Anthropic prompting].

## 1. The problem in one page

The harness emits question blocks with options and advisor notes, FR/BR/AC lines, decision-log rows and Specs Editor replies. All of them read as if written for the author, so the reader has to rebuild the author's context first.

E1 asks whether "the threshold" should honour "a per-sales-channel override" without saying which threshold, which override or which feature. The architect note in the same block (E1) opens with `for:`, which tells the reader nothing. It leans on `C-22`, an id nobody can resolve from the page. It closes with a contrast that makes the reader weigh a claim only to drop it. E6 packs every answer into one line of ids and section marks, unreadable without both documents open.

Two more habits recur in the Q-2 block (E2). Its question arrives as one nested sentence of some twenty words, so the reader unpacks the condition before finding the question. Its option A speaks of "driver products" and "survivors", terms that exist in no document.

Advisor notes also mention alternatives only to dismiss them ("X and Y are possible, but not related to our case"). If they are unrelated, the reader should never meet them.

The target wording is the user's own rewrite of the E2 question:

> Our widget needs to do per-product calls to the cross-selling API. But the cart page is not cached. How should we optimise the API calls?

Every fact the question needs is a labelled part before the question. The question is the last part, one clause. The invented terms get the same treatment: "the products that stayed after we applied the FR-5 to FR-7 and FR-16 filters" replaces "survivors".

The patterns and fixes are in §6, the rules we adopt in §8.

## Fixtures

The examples below are quoted verbatim from PRD 0001 (cart upsell widget) and its tech spec, written and revised by the harness up to 2026-09-21. Pattern cards cite them by id.

### E1

Tech spec 0001 §6 as it stood on the morning of 2026-09-21. The blocks were answered and removed by a later run that day, so the current file no longer holds them. Quoted from the spec file at that time and from the user's report of it.

```md
**Q-1** Should the threshold ignore a per-sales-channel override, or honour it?
Blocks: AC-3, AC-5
- [x] A: Read with `$salesChannelId = null` — one shop-wide value, any override a merchant sets in the Admin is silently ignored (recommended)
  - [architect] for: matches C-22 literally at zero cost; the Admin's sales-channel switcher staying visible is a documentation line, not a defect
- [ ] B: Read with the sales-channel id and drop C-22, letting each channel override the threshold
  - [architect] against: contradicts the PRD's one-value decision
- [ ] C: Hide the switcher with a custom Admin config component
  - [architect] against: Admin code for a feature that is explicitly Admin-free (C-32); worth it only if merchants actually get confused
```

### E2

Tech spec 0001 §6 as it stood on the morning of 2026-09-21. The blocks were answered and removed by a later run that day, so the current file no longer holds them. Quoted from the spec file at that time and from the user's report of it.

```md
**Q-2** How is the per-cart-product cross-selling call bounded, given one route call per distinct cart product on an uncached page?
Blocks: AC-6, AC-8
- [x] A: Cap the driver products and stop pooling once 4 survivors remain after exclusion (recommended)
  - [architect] for: PRD §6 says which four is not a business concern, so early exit is free and it bounds the worst case
- [ ] B: Cap the number of driver cart products only (e.g. the first 10)
  - [architect] against: still does the full filter work for every one of them
- [ ] C: No cap — accept ~15 route calls on a 15-item cart and measure after release
  - [architect] against: this is the feature's only real performance exposure and it lands on the cart page
```

### E3

PRD 0001 §6.

```md
- **BR-7** The upsell origin of FR-15 marks the item, not the shopper: an item added from the block keeps its origin through quantity changes and into the order, and an item added anywhere else never gains it.
```

### E4

PRD 0001 §12, rows C-6 and C-22.

```md
| # | Topic | Decision | Date |
| --- | --- | --- | --- |
| C-6 | Driver items | Cross-Selling of all cart items pooled, duplicates removed | 2026-09-04 |
| C-22 | Amount scope | One value for all storefront sales channels | 2026-09-21 |
```

### E5

PRD 0001 §11, revision of 2026-09-21 (since answered).

```md
**Q-16** With one shared amount (Q-1) the block shows above it and the label below it, so a cart worth exactly the amount shows neither — which one covers that value?
Blocks: FR-1, FR-2, FR-12, BR-5, AC-2, AC-11
- [x] A: The block covers it — it shows from the amount upward, the label strictly below (recommended)
  - [pm] Recommends A: at exactly the amount the missing amount is 0, so the label would have to print "0 still missing"; only the block reads sensibly at that value
  - [pm] On A: FR-1/FR-2 flip to "greater than or equal" / "lower than", BR-1 and BR-5 follow, and AC-2's "exactly 20 → no block" inverts
- [ ] B: The label covers it — it shows up to and including the amount, the block strictly above (today's wording of FR-2 plus a change to BR-5)
  - [pm] Against B: it forces a special-case zero wording in the one text the feature owns, for no shopper benefit
- [ ] C: Neither — at exactly the amount the cart shows no block and no label, as it does today
  - [pm] Against C: it keeps the dead state this question exists to remove
```

### E6

Specs Editor reply after PRD batch 1.

```md
**14 answers anchored, 4 new questions raised and advised.**

**Changed blocks:** §1, §2, §3, §4, §5 (FR-3, FR-5, FR-7, FR-10, FR-12, FR-13, FR-14; new FR-15 upsell origin, FR-16 no variant products, FR-17 editable label wording), §6 (BR-5 rewritten, new BR-6 tax mode, BR-7 origin; edge cases), §7 (AC-1, AC-6, AC-11; new AC-13–AC-16), §8, §9, §11, §12 (C-16–C-29), §13.

**Answers:** Q-1 A → FR-13/§4 one shared amount · Q-2 C → §2 out of scope · Q-3 A → FR-12 · Q-4 A → BR-5 · Q-5 A → BR-5 · Q-6 A → FR-17 · Q-7 A → FR-3/§3 · Q-8 A → BR-6 · Q-9 A → FR-16/AC-15 · Q-10 A → FR-14/AC-1 · Q-11 C → FR-15/BR-7/AC-14 · Q-12 A → §1 · Q-13 B → §4/§8/§9 (Rule Builder dropped) · Q-15 A → FR-5/AC-6.

**Top remaining gap:** Q-16 — with one shared amount the block starts above it and the label stops below it, so a cart worth exactly the amount shows neither.

**Confidence:** 79% (was 70%) · **Status:** In progress
**Advised:** Q-16, Q-17, Q-18, Q-19 (sw-product-manager)
**Agents:** sw-product-manager

Five questions are open: Q-14 (carried over) plus Q-16–Q-19, all with a recommendation on the page.
```

### E7

PRD 0001 §6.

```md
- **BR-5** Missing amount = threshold minus the goods value of BR-1, compared as one number in the shopper's active currency like BR-2; the label shows strictly below the threshold, so the missing amount is never 0, and at or above it the block takes over.
```

### E8

PRD 0001 §12, rows C-28 and C-30.

```md
| # | Topic | Decision | Date |
| --- | --- | --- | --- |
| C-28 | Threshold storage | A plain merchant configuration amount in the feature's own settings; no Rule Builder; supersedes §4's earlier rule wording | 2026-09-21 |
| C-30 | Purchasable | Shopware's own definition — out of stock but still orderable is offered; supersedes AC-9's earlier out-of-stock example | 2026-09-21 |
```

## 2. Why models write like this

Models write like this because their training rewards it. Pre-training favours the most probable continuation, so stock connectives and balanced clauses win. Preference tuning then rewards answers that raters judge thorough and confident, so hedges, contrasts and closing summaries survive. That is the usual explanation; the measured traces below are the firmer evidence, so each item names how strong its evidence is.

Excess vocabulary, peer-reviewed. [Kobak 2025] tracked word frequencies in more than 15 million PubMed abstracts from 2010 to 2024. After ChatGPT, style words such as `delve`, `underscore`, `pivotal` and `meticulous` jumped far above trend, giving a lower bound of 13.5% LLM-processed abstracts in 2024.

Praise adjectives, peer-reviewed. [Liang 2024] estimated that 6.5% to 16.9% of reviews at four AI conferences were substantially LLM-modified. The words that rose fastest were praise adjectives such as `commendable` and `meticulous`. The LLM share was higher in reviews that reported lower confidence. [Liang 2025] applies the same method to scientific papers; a companion study rather than the journal version of the peer-review study.

Uniform, cheerful text, peer-reviewed. [Muñoz-Ortiz 2024] compared six LLMs with human news text. The models showed less vocabulary variety, more uniform sentence lengths and more joy, with less fear and disgust.

Structural tics, maintained field guide. [Wikipedia signs] lists negative parallelisms (`not just X but Y`), the rule of three, em dash and bold overuse, promotional wording and vague attribution. It is curated from editor experience and carries no counts.

Observed ratios, vendor corpus. [Pangram] reports em dashes at 10 times the human rate, triads at 4 times and `not just X but Y` at 3 times. Treat these as observed frequencies from one detection vendor, unreviewed.

The contested point. [Rashid 2024] found that GPT-3.5 passages written for 8th-grade readers were read faster and understood better than human-written ones. [Chen 2025] found the reverse on formulas: LLM health fact-checks scored harder on Flesch-Kincaid and ARI, yet 99 blinded readers preferred them for clarity. Fluent model text is therefore readable as prose. The cost sits in padding, hedging, negation and undefined terms, and none of these studies isolates it. No study measures how long a reviewer needs to decide on LLM-written spec text. That gap is why §3 argues from the reader's cognition.

## 3. What it costs the reader

Every extra word, nested clause and undefined term is work the reader does before they can decide. Cognitive load theory separates the load inherent in the content from the extraneous load created by its presentation [Sweller 1988]. The second kind can be cut without losing anything [Sweller 1998]. Working memory holds only a few new elements at once, two to four depending on the estimate [Sweller 1998]. E1 introduces a threshold, an override and a sales channel before the question mark, and never names the feature. Those three elements fill the reader's working memory before the question arrives.

Distance costs. Reading cost rises with the distance between a word and the word it depends on [Gibson 1998]. Nested clauses are the worst case, because the reader holds the outer clause open across the inner one. The E2 question makes the reader carry "how is the call bounded" across a twelve-word condition. The rewrite adds no such distance, because each part closes before the next opens.

Negation costs. Verifying a negative sentence takes longer and produces more errors than verifying its affirmative [Negation]. The result has been replicated from Just & Carpenter 1975 through Kaup & Zwaan 2003 to Hasson & Glucksberg 2006. A note of the form "X is a documentation line, not a defect" (E1) makes the reader build "defect", evaluate it and discard it. Say what it is.

Position costs. Eyetracking shows readers scan in an F shape: the first lines and the first few words of each line get read [NN/g]. The rest gets skimmed. A question that opens with "Given that ..." spends its first words on a condition the reader cannot use yet. Every fact the question needs is a labelled part before the question. The question is the last part, one clause, so the reader finds it at the question mark.

Length costs. GOV.UK tells writers to split sentences over 25 words [GOV.UK]; the US plain-language guide gives the same advice on sentence length and common words [digital.gov]. The research GOV.UK cites found that readers with high literacy prefer plain English, and that the preference grows with the complexity of the subject [GOV.UK]. Developers and architects are these readers, so plain wording speeds up the architect as much as the merchant.

## 4. Term policy

A word is allowed when the reader can resolve it without asking. Three tiers decide that.

Tier 1, Shopware nouns. Allowed without a gloss, capitalised as Shopware's documentation does: Sales Channel, Customer Group, Rule Builder, Cross-Selling, Storefront, Administration, Store API, Promotion, Flow Builder, offcanvas cart.

Tier 2, feature nouns. Defined once in the PRD's §4 Domain Impact and allowed from there on, always with the same word. In PRD 0001 these are "upsell block", "promo label" and "threshold amount". A tech spec inherits them and adds none of its own without a definition.

Tier 3, everything else. "driver products", "survivors", "dead state" and "pooling" are the author's private shorthand. Define the term where it first appears, or replace it with a phrase the reader already owns. Here: "the products that remain after the FR-5 to FR-7 and FR-16 filters".

The test: a word is allowed if Shopware's documentation or the PRD's §4 uses it; any other word needs a definition or a phrase.

Three rules support the tiers. One term per concept: abort, cancel and stop mean different things to users, so switching between them changes the meaning [UX 75709]. Define every term at first use, in the sentence that introduces it [Writing 879]. One meaning per word, the rule ASD-STE100 imposes on aircraft maintenance manuals for the same reason: the reader must act without the author present [ASD-STE100].

## 5. Shape box

The Specs Editor parses every question block with `lib/parse.mjs` of sw-specs-editor v0.1.2-1-gdb00cb2. A block that breaks the shape loses the lines the parser cannot read, with no error. The contract:

- A question is one physical line: `**Q-n**`, an optional `[adr]` or `[gate]` tag, then free text. Several sentences on that line parse fine.
- `Blocks: FR-1, AC-2` may follow as the first body line.
- Options are `- [ ] A: text`, one per line, with ids `A:`, `B:`, `C:`. Exactly one option carries the literal `(recommended)`. `[x]` marks the answer. An own answer is `- [x] ✎ text` as the last bullet.
- Agent notes are indented by at least one space: `  - [architect] text`. The parser also accepts a stance verb with option ids, as in `against B: reason`; this guideline never uses that form (§8).
- No blank line inside a block. The block ends at a blank line or the next heading.

Two hazards:

- Hazard 1. `- [architect]: text`, with the colon straight after the bracket, is one character off. The parser keeps the colon in the note text. Write `- [architect] text`.
- Hazard 2. The parser reads a note on an option id when the text opens with one letter or digit and a separator. The separators are a colon, a full stop and any dash. Do not start a note with "A - …" or "I: …".

The server restores a dropped `(recommended)` mark and dropped agent notes after a run. Edit a block in place rather than regenerating it, so the repair never has to run.

## 6. Pattern catalogue

Each card shows one habit in a fixture line as a model wrote it, then rewrites the line. Read the Rule first; the rest says why.

### Family A — Rhetorical form

These habits change how a sentence sounds; the reader strips the effect before the content arrives.

### Contrast framing

**Why models do it.** Rejecting a reading first sounds decisive [Wikipedia signs]; observed three times as often in model text [Pangram]. A developer discussion lists the habit among the signs of model text [HN LLM smells].
**Cost.** A negated clause is read, then discarded, costing time and errors [Negation]; say what is true [UX 48262].
**Before.** E3; the E1 note under Listing irrelevant alternatives ends the same way.
```md
- **BR-7** The upsell origin of FR-15 marks the item, not the shopper: an item added from the block keeps its origin through quantity changes and into the order, and an item added anywhere else never gains it.
```
**After.** The required state.
```md
- **BR-7** The upsell origin of FR-15 belongs to the cart item. The origin stays through quantity changes and into the order. An item added outside the upsell block has no origin.
```
**Rule.** State the required state in positive words.
**Legitimate use.** One contrast, positive first, when the reader's likely default is wrong.

### Em-dash chaining

**Why models do it.** A dash appends a clause without saying how it relates [Wikipedia signs]; ten times as often in model text [Pangram].
**Cost.** Everything before the dash stays open in memory until the appended clause resolves it [Gibson 1998].
**Before.** E1 option A and E5 option A.
```md
- [x] A: Read with `$salesChannelId = null` — one shop-wide value, any override a merchant sets in the Admin is silently ignored (recommended)
- [x] A: The block covers it — it shows from the amount upward, the label strictly below (recommended)
```
**After.** Option A of the Q-1 rewrite (under Unresolved reference: bare id or pronoun); the dash becomes a colon between the decision and its consequence. E5 option A splits the same way.
```md
- [ ] A: One threshold amount for every Sales Channel: a per-channel override set in the Administration has no effect (recommended)
```
**Rule.** Split at the dash; at most one dash per sentence.
**Legitimate use.** One dash that attaches a short aside.

### Register inflation

**Why models do it.** Formal words score as careful writing in training text. The model therefore prefers a formal verb to a plain one [Kobak 2025].
**Cost.** A rare word has several readings, so the reader may pick wrong [ASD-STE100]; plain words read faster for experts too [GOV.UK].
**Before.** The E1 question; E2, under Nested question with embedded context, adds bounded, uncached, pooling and exposure.
```md
**Q-1** Should the threshold ignore a per-sales-channel override, or honour it?
```
**After.** The question line of the Q-1 rewrite: the product owner's words, and the setting named.
```md
**Q-1** The upsell block's threshold amount is an Administration setting with a Sales Channel switcher. The PRD decided C-22 (one threshold for all Sales Channels). Should the threshold amount be one value for every Sales Channel, or one per Sales Channel?
```
**Rule.** Use the plainest word with one meaning and name the setting.
**Legitimate use.** A Shopware noun such as Rule Builder, since the product names it so.

### Metaphor and drama

**Why models do it.** Figurative verbs and charged nouns lift the emotional tone of model text above the human baseline [Muñoz-Ortiz 2024].
**Cost.** The reader translates the image back into the event first [ASD-STE100]; a dead state carries no number to decide on.
**Before.** The adverb in E1 option A, under Em-dash chaining, and the E2 and E5 notes against C.
```md
  - [architect] against: this is the feature's only real performance exposure and it lands on the cart page
  - [pm] Against C: it keeps the dead state this question exists to remove
```
**After.** The literal event; in E1, the override "has no effect".
```md
  - [architect] Fifteen cart items make 15 calls while the cart page loads.
  - [pm] At exactly the threshold amount the cart would show neither the upsell block nor the promo label.
```
**Rule.** Name the literal event and its number; drop the image.
**Legitimate use.** None.

### Listing irrelevant alternatives

**Why models do it.** The model shows its work by naming what it considered and rejected, and the transcript stays in the note.
**Cost.** Every unneeded word takes attention from the decision [Anthropic context]; rejected side matters are extraneous load [Sweller 1998].
**Before.** The E1 note on option A and the E2 note against C.
```md
  - [architect] for: matches C-22 literally at zero cost; the Admin's sales-channel switcher staying visible is a documentation line, not a defect
  - [architect] against: this is the feature's only real performance exposure and it lands on the cart page
```
**After.** Only what the reader decides on.
```md
  - [architect] matches C-22 (one threshold for all Sales Channels) and needs no new code; we will document that the switcher stays visible and has no effect
  - [architect] Fifteen cart items make 15 calls on the cart page.
```
**Rule.** Delete every alternative the reader is not asked to choose between.
**Legitimate use.** One rejected option the reader is known to favour, with why it is off the table.

### Family B — Structural load

These habits pack too much into one unit; the reader holds several things in mind before the decision appears.

### Nested question with embedded context

**Why models do it.** The model puts its context into the question with "given", so one long line carries both the facts and the question.
**Cost.** The reader holds the question open across the clause, then reads the start again [Gibson 1998].
**Before.** The E2 question.
```md
**Q-2** How is the per-cart-product cross-selling call bounded, given one route call per distinct cart product on an uncached page?
```
**After.** Each fact as a labelled part, then the question; options in the same words.
```md-question
**Q-2** Cross-Selling calls: one per cart product · Cart page: not cached. How do we limit the calls?
- [ ] A: Stop once four products outside the cart are found: a 15-item cart makes only the calls needed to find four (recommended)
  - [architect] Performance: the search stops at the first four found. PRD §6 leaves the choice of the four open.
- [ ] B: Read only the first 10 cart products: all ten still run the full filter
  - [architect] Performance: up to 10 calls on every cart of ten or more products, with no early stop.
- [ ] C: No limit: a 15-item cart makes 15 calls on the cart page
  - [architect] Performance: the calls run while the cart page loads. Nothing is measured before release.
```
**Rule.** Every fact the question needs is a labelled part before the question. The question is the last part, one clause.
**Legitimate use.** None.

### Compound option

**Why models do it.** The model packs the mechanism and its evaluation into one option line, so the option already contains its judgement.
**Cost.** An option with two statements cannot be accepted or rejected as one unit [ISO 29148]. Decision records keep consequences apart from judgement [MADR] [Nygard ADR].
**Before.** E1 option A.
```md
- [x] A: Read with `$salesChannelId = null` — one shop-wide value, any override a merchant sets in the Admin is silently ignored (recommended)
```
**After.** The decision, then the consequence after a colon; the judgement in the note. Both lines are from the Q-1 rewrite.
```md
- [ ] A: One threshold amount for every Sales Channel: a per-channel override set in the Administration has no effect (recommended)
  - [architect] matches C-22 (one threshold for all Sales Channels) and needs no new code; we will document that the switcher stays visible and has no effect
```
**Rule.** Write the decision as the option and its consequence after a colon; keep every judgement in the note.
**Legitimate use.** None.

### Prose that packs facts

**Why models do it.** The model joins related facts with semicolons and "and" so that one id covers one topic.
**Cost.** A requirement with combinators cannot be tested or traced as one item [INCOSE GtWR]; two testers split it differently [SE 185871].
**Before.** E7, BR-5, and E8, row C-28.
```md
- **BR-5** Missing amount = threshold minus the goods value of BR-1, compared as one number in the shopper's active currency like BR-2; the label shows strictly below the threshold, so the missing amount is never 0, and at or above it the block takes over.
| C-28 | Threshold storage | A plain merchant configuration amount in the feature's own settings; no Rule Builder; supersedes §4's earlier rule wording | 2026-09-21 |
```
**After.** One fact per labelled part; behaviour as `WHEN <trigger> THEN <result>` [EARS].
```md
- **BR-5** Missing amount: threshold amount minus goods value (BR-1) · Currency: the shopper's active currency (BR-2) · WHEN goods value below threshold amount THEN promo label · WHEN goods value at or above threshold amount THEN upsell block, no promo label
| C-28 | Threshold storage | Storage: a plain amount in the feature's own settings · Rule Builder: none · Replaces: the §4 rule wording | 2026-09-21 |
```
**Rule.** Structure over prose. Write every requirement, business rule, acceptance criterion, decision cell and reply line as labelled parts, one fact per part: `WHEN <trigger> THEN <result>`, `Label: value`, parts separated by ` · ` on one line or as list items. Never a sentence with a clause inside a clause. Split at every `;`, second `and`, `so`, `therefore`, `given`, `which`. A reason or dependency is its own part: `Because: …`, `Depends on: …`.
**Legitimate use.** A trigger and its result in one `WHEN … THEN …` part.

### Preamble and question in one sentence

**Why models do it.** The model reasons from the facts to the question. It writes both into one sentence, so the question arrives as a clause after a dash.
**Cost.** Short sentences get read and long ones get skimmed [NN/g] [Microsoft]. Here the question is the last clause of a 29-word sentence with two pronouns.
**Before.** E5, the Q-16 question.
```md
**Q-16** With one shared amount (Q-1) the block shows above it and the label below it, so a cart worth exactly the amount shows neither — which one covers that value?
```
**After.** Each fact as a labelled part, then the question in one clause.
```md
**Q-16** Upsell block: shows above the threshold amount · Promo label: shows below it · Cart worth exactly the amount: shows neither. Which of the two covers it?
```
**Rule.** Every fact the question needs is a labelled part before the question. The question is the last part, one clause.
**Legitimate use.** None.

### Family C — References the reader cannot resolve

The text points at an id or a noun the reader cannot resolve from the block.

### Unresolved reference: bare id or pronoun

**Why models do it.** The model holds the whole document in context, so a bare id feels complete [Anthropic prompting].
**Cost.** The reviewer leaves the block to look C-22 up; "it" in E5 has two candidate nouns [Sweller 1998; INCOSE GtWR].
**Before.** E1, option A note; E5, question.
```md
matches C-22 literally at zero cost
the block shows above it and the label below it, so a cart worth exactly the amount shows neither — which one covers that value?
```
**After.** Ids glossed on first use; nouns repeated [Writing 879]. E5 is rewritten under Preamble and question in one sentence.
```md-question
**Q-1** The upsell block's threshold amount is an Administration setting with a Sales Channel switcher. The PRD decided C-22 (one threshold for all Sales Channels). Should the threshold amount be one value for every Sales Channel, or one per Sales Channel?
Blocks: AC-3, AC-5
- [ ] A: One threshold amount for every Sales Channel: a per-channel override set in the Administration has no effect (recommended)
  - [architect] matches C-22 (one threshold for all Sales Channels) and needs no new code; we will document that the switcher stays visible and has no effect
- [ ] B: One threshold amount per Sales Channel: reverses C-22
  - [architect] contradicts the PRD's one-value decision
- [ ] C: Hide the Sales Channel switcher on the settings page with custom Administration code
  - [architect] adds Administration code that C-32 (no Administration code) ruled out; we have no report of a merchant confused by the switcher
```
**Rule.** Gloss every id on its first use in a block; repeat the noun instead of a pronoun.
**Legitimate use.** A bare id in a `Blocks:` line or a log table.

### Invented nouns

**Why models do it.** The model coins a label and reuses the label as if defined [Wikipedia signs]. Here the jargon entered through the harness's own log row C-6 and spread to the spec.
**Cost.** Every coined noun is one more term to map onto a Shopware or PRD concept [UX 75709; ASD-STE100].
**Before.** E2, option A; E4, row C-6.
```md
- [x] A: Cap the driver products and stop pooling once 4 survivors remain after exclusion (recommended)
| C-6 | Driver items | Cross-Selling of all cart items pooled, duplicates removed | 2026-09-04 |
```
**After.** Shopware nouns and the nouns PRD §4 (Domain Impact) defines; any other noun is defined where it first appears or replaced by a phrase.
```md
- [ ] A: Stop collecting Cross-Selling products once four remain after the FR-5 to FR-7 and FR-16 filters (duplicates, cart items, unpurchasable and variant products removed) (recommended)
| C-6 | Upsell source | Cross-Selling products of all cart items combined, duplicates removed | 2026-09-04 |
```
**Rule.** Shopware nouns and the nouns PRD §4 (Domain Impact) defines; any other noun is defined where it first appears or replaced by a phrase.
**Legitimate use.** A noun PRD §4 "New concepts" defines, such as "upsell origin".

### Stance prefix noise

**Why models do it.** Code reviews label each note with a stance, and the label feels like structure [Wikipedia signs].
**Cost.** Under option A, "for:" and "Recommends A:" repeat the position; the reader parses a label before the reason [Google style].
**Before.** E1, option A note; E5, option A notes.
```md
  - [architect] for: matches C-22 literally at zero cost;
  - [pm] Recommends A: at exactly the amount the missing amount is 0,
  - [pm] On A: FR-1/FR-2 flip to "greater than or equal" / "lower than",
```
**After.** Put a note under the option it judges. The one note that judges no option, `[pm] no recommendation — business preference`, sits under the question line.
```md-question
**Q-1** The upsell block's threshold amount is an Administration setting with a Sales Channel switcher. The PRD decided C-22 (one threshold for all Sales Channels). Should the threshold amount be one value for every Sales Channel, or one per Sales Channel?
Blocks: AC-3, AC-5
- [ ] A: One threshold amount for every Sales Channel: a per-channel override set in the Administration has no effect (recommended)
  - [architect] matches C-22 (one threshold for all Sales Channels) and needs no new code; we will document that the switcher stays visible and has no effect
- [ ] B: One threshold amount per Sales Channel: reverses C-22
  - [architect] contradicts the PRD's one-value decision
- [ ] C: Hide the Sales Channel switcher on the settings page with custom Administration code
  - [architect] adds Administration code that C-32 (no Administration code) ruled out; we have no report of a merchant confused by the switcher
```
Parser facts: `[architect] plain sentence` parses. `[architect]: text` keeps the colon in the text; the user's preferred form is one character off. A note must not start with a single letter or digit plus `:` `.` `–` `—` `-`, which the parser reads as an option id.
**Rule.** Notes: `[<agent>] <reason>`, no stance prefix, under the option it judges. The only agent note under the question line: `[pm] no recommendation — business preference` / `[architect] no recommendation — project preference`.
**Legitimate use.** None.

### Family D — Stance and judgement

The writer's opinion arrives as an adverb or a verdict; the facts behind it stay out.

### Evaluative words

**Why models do it.** Models over-use positive adjectives and intensifiers, as Liang measured in peer reviews and scientific papers [Liang 2024; Liang 2025].
**Cost.** Each intensifier closes the question before the reader has seen a cost, which Wikipedia calls editorialising [Wikipedia signs].
**Before.** E1 and E2, option A and C notes.
```md
matches C-22 literally at zero cost
worth it only if merchants actually get confused
so early exit is free and it bounds the worst case
this is the feature's only real performance exposure
```
**After.** The fact on one of the architect agent's four axes: upgrade risk, performance, data-model coupling, testability.
```md
Matches C-22 (one threshold for all Sales Channels); no new code, no upgrade risk.
Adds Administration code that C-32 (no Administration code) ruled out: upgrade risk. We have no report of a merchant confused by the switcher.
Performance: the search stops at four products, so a 15-item cart makes fewer than 15 calls whenever four are found earlier.
Performance: one route call per distinct cart product, 15 on a 15-item cart.
```
**Rule.** Replace every intensifier with the fact on a named cost axis.
**Legitimate use.** None.

### Hidden uncertainty asserted as fact

**Why models do it.** A declarative sentence reads as competent. Nothing in the prompt asks for tested and assumed to be separated [Anthropic prompting].
**Cost.** The reviewer cannot tell a checked claim from a guess, so every claim gets the same trust [SE 40679; SE 185871; EARS].
**Before.** E1, option A note.
```md
the Admin's sales-channel switcher staying visible is a documentation line, not a defect
```
**After.** Known and unknown, separated.
```md
We will document that the Sales Channel switcher stays visible in the Administration. We have not tested whether merchants expect the switcher to change the value.
```
**Rule.** Say what was tested and what is assumed.
**Legitimate use.** A fact verified in vendor code or the KB, cited with its path.

### Dismissal by category

**Why models do it.** A model fresh from the PRD's business view treats a business non-concern as nobody's concern [SE 121292].
**Cost.** The reader learns the item's category and nothing about its fate, so cannot decide without the author [Bezos 2017].
**Before.** E1, option A note; E2, option A note.
```md
is a documentation line, not a defect
which four is not a business concern
```
**After.** The dismissed item gets a fate and an owner.
```md
The Sales Channel switcher stays visible and has no effect; the configuration field's help text says so. Owner: the architect.
The PRD leaves the choice of the four open (§6); the spec fixes it as the first four found. Owner: the architect.
```
**Rule.** Name what happens to the dismissed item and who owns the follow-up.
**Legitimate use.** An item PRD §2 lists as out of scope, cited by that line.

### Family E — Communication to humans

Chat replies, run reports and terminal explanations an agent writes while it works on a design. The reader was away and needs the outcome first.

### Id-to-id report lines

**Why models do it.** Ids are cheap tokens the model can emit without re-reading, and a dense line looks thorough [Anthropic context].
**Cost.** A reader scanning in an F-pattern sees only ids and must open the document to learn one decision [NN/g; Bezos 2017].
**Before.** E6, Answers line, first five items.
```md
**Answers:** Q-1 A → FR-13/§4 one shared amount · Q-2 C → §2 out of scope · Q-3 A → FR-12 · Q-4 A → BR-5 · Q-5 A → BR-5 · …
```
**After.** The decision in words, then the id it changed, in brackets; each Q-n carries its topic.
```md
- Q-1 (amount scope) — one threshold amount for the upsell block and the promo label (FR-13, §4)
- Q-2 (reward) — no reward at the amount; any reward is a stock Promotion, out of scope (§2)
- Q-3 (label range) — the promo label shows only below the amount (FR-12)
- Q-4 (label at the amount) — the promo label disappears at the amount (BR-5)
- Q-5 (compared value) — the amount is compared with the goods value of BR-1 (BR-5)
```
**Rule.** Write each answer as the decision in words, then the id it changed, in brackets.
**Legitimate use.** A machine-read log line that no person has to scan.

### Mechanism-first explanations

**Why models do it.** The model writes in the order it reasoned, from mechanism to effect, at the level of the code [Anthropic prompting].
**Cost.** The reader holds the mechanism until the effect arrives, and the level jumps from cart to loop exit [Google style; Sweller 1998].
**Before.** E2, option A note.
```md
PRD §6 says which four is not a business concern, so early exit is free and it bounds the worst case
```
**After.** Effect first, then mechanism, at the reader's level [Shape Up; SE 121292].
```md
The merchant does not care which four products show (PRD §6), so we can stop searching after four. That caps the calls at the number of cart products we read before four are found.
```
**Rule.** State the effect for the reader first, then the mechanism, at one level.
**Legitimate use.** A step list in the per-AC plan, where the mechanism is the content.

### Padding and narration in replies

**Why models do it.** Recaps and narration read as helpful. GPT-5 and Claude need an explicit verbosity setting to drop them [OpenAI GPT-5 guide; Anthropic prompting].
**Cost.** The reader meets the same fact four times and still has to find the one action expected of them [Microsoft].
**Before.** E6, headline, agent lines, closing sentence.
```md
**14 answers anchored, 4 new questions raised and advised.**
**Advised:** Q-16, Q-17, Q-18, Q-19 (sw-product-manager)
**Agents:** sw-product-manager
Five questions are open: Q-14 (carried over) plus Q-16–Q-19, all with a recommendation on the page.
```
**After.** Outcome in one line, then what changed and what the reader must do; one progress line per phase while running.
```md
14 answers written into the PRD; four new questions on the page (Q-16 to Q-19), each with a recommendation.
Changed: §1 to §9, §11 to §13; new FR-15 to FR-17, BR-6, BR-7, AC-13 to AC-16.
Next: answer Q-14 (the carried-over question) and Q-16 to Q-19 on the page.
Progress line: Advising Q-16 to Q-19 with sw-product-manager … running.
```
**Rule.** Lead with the outcome, then only what changed and what the reader must do.
**Legitimate use.** A closing line naming the one action the reader must take next.

## 7. Patterns and solutions overview

One row per §6 card.

| Pattern | Tell-tale | Rule | Evidence |
| --- | --- | --- | --- |
| Contrast framing | `, not` | State the required state in positive words. | [Negation] [Pangram] |
| Em-dash chaining | `—` twice | Split at the dash; one per sentence. | [Gibson 1998] [Pangram] |
| Register inflation | `honour` | Plainest one-meaning word; name the setting. | [Kobak 2025] [GOV.UK] |
| Metaphor and drama | `dead state` | Name the literal event and number. | [Muñoz-Ortiz 2024] |
| Listing irrelevant alternatives | `X and Y are possible, but` | Delete alternatives outside the reader's choice. | [Anthropic context] |
| Nested question with embedded context | `given …` | Facts as labelled parts; the question last, one clause. | [Gibson 1998] |
| Compound option | `—` in option | Decision, colon, consequence; judgement in the note. | [ISO 29148] [MADR] |
| Prose that packs facts | `;` in FR/BR | Labelled parts, one fact per part; `WHEN <trigger> THEN <result>`. | [EARS] [INCOSE GtWR] |
| Preamble and question in one sentence | opens `With` | Facts as labelled parts; the question last, one clause. | [NN/g] [Microsoft] |
| Unresolved reference: bare id or pronoun | bare `C-n` | Gloss ids on first use; nouns over pronouns. | [Writing 879] [Sweller 1998] |
| Invented nouns | `survivors` | Shopware and PRD §4 (Domain Impact) nouns; define or replace any other. | [UX 75709] [ASD-STE100] |
| Stance prefix noise | `for:` | Note under its option; no stance prefix. | [Google style] [Wikipedia signs] |
| Evaluative words | `literally` | Replace intensifiers with facts on a cost axis. | [Liang 2024] [Liang 2025] |
| Hidden uncertainty asserted as fact | unmarked verdict | Say what was tested and what is assumed. | [SE 40679] [EARS] |
| Dismissal by category | `documentation line` | Dismissed item: its fate and follow-up owner. | [SE 121292] [Bezos 2017] |
| Id-to-id report lines | `→` chains | Decision in words, then the changed id in brackets. | [NN/g] [Bezos 2017] |
| Mechanism-first explanations | `, so` | Effect first, then mechanism, at one level. | [Google style] [Shape Up] |
| Padding and narration in replies | `Agents:` | Outcome, then only changes and the reader's action. | [Microsoft] [Anthropic prompting] |

## 8. Executive summary

The harness's questions, options, notes, requirement lines and replies make the reader work before deciding. The §10 sources agree on these fixes.

- Avoid restating options that are already disqualified by the user's inputs; raise options on conflict or when there is not enough input provided.
- A question is the facts it needs as labelled parts, then the question last, one clause.
- An option: the decision in the reader's words, a colon, its consequence; judgement only in the note.
- Notes: `  - [agent] <reason>` under the option they judge; no stance prefix or colon after the bracket.
- Gloss every id on first use: `C-n (<decision in a few words>)`.
- Shopware nouns and the nouns PRD §4 (Domain Impact) defines; define or replace any other noun where it first appears.
- State the required state in positive words; no contrast for effect.
- Facts on a named cost axis (upgrade risk, performance, data-model coupling, testability) replace evaluative words.
- Report an answer as the decision in words, then the id it changed in brackets; a reply leads with the outcome.
- Requirement and reply lines: labelled parts, one fact per part, `WHEN <trigger> THEN <result>` or `Label: value`; no length cap. One dash per sentence; tested versus assumed; effect before mechanism.

Kept on purpose: one contrast, positive first, when the reader's default is wrong; Shopware nouns, unglossed.

The rules ship through §9; the Specs Editor is unchanged.

## 9. Apply to this project

The rules live in the plugin `sw-ecosystem-agentic-harness` (source of truth). The block lives in `skills/sw-design-requirements/reference/wording.md` (canonical) with byte-identical marked copies in the `sw-design-solution` skill and the `sw-product-manager` and `sw-shopware-architect` agents; `test/wording.test.mjs` fails on drift, a missing copy or a stray copy. Other skills and agents are unchanged: their output is a report or copied values, so the rules would shape nothing there. The root `.claude/skills` and `.claude/agents` are installed mirrors, never edited by hand. A change edits the canonical file and its copies, then runs `npm run gen` (Codex and Copilot adapters, AGENTS.md) and `ah-release`. In this repository the `ah-rewire` skill refreshes the mirrors from the checkout; in a consumer project `sw-setup` does.

The wording contract, verbatim from `skills/sw-design-requirements/reference/wording.md`:

```md
0. Avoid restating options that are already disqualified by the user's inputs; raise options on conflict or when there is not enough input provided.
1. Structure over prose. Write every requirement, business rule, acceptance criterion, decision cell and reply line as labelled parts, one fact per part: `WHEN <trigger> THEN <result>`, `Label: value`, parts separated by ` · ` on one line or as list items. Never a sentence with a clause inside a clause. Split at every `;`, second `and`, `so`, `therefore`, `given`, `which`. A reason or dependency is its own part: `Because: …`, `Depends on: …`.
2. Defined terms only. Use Shopware or e-commerce terms. Avoid implicit terms like driver, survive, pool, walk, candidates, bespoke; replace each with the defined term or the literal event: "the products that remain after the FR-5 to FR-7 and FR-16 filters". A new term is defined once, where it first appears.
3. Decision first. Put what the reader acts on first, the mechanism or reason second. A question is the facts it needs as labelled parts, then the question as the last part, one clause: `**Q-2** Cross-Selling calls: one per cart product and cart page is not cached. How do we optimize the calls?`. An option is the decision in the reader's words; its consequence follows a colon; judgement goes only into the `[agent]` note under it. A report line gives the decision in words, then the id in brackets.
4. Ids carry a gloss. Every C-n, D-n, Q-n, FR-n or AC-n cited outside its own table is bracketed on first use in each section: `C-22 (one threshold for all Sales Channels)`. When a question is answered and removed, replace every reference to its Q-n with the C-n or D-n that answered it. Readiness fails on an id that resolves to nothing or to another topic.
5. Notes: `[<agent>] <reason>`, no stance prefix, under the option it judges. The only agent note under the question line: `[pm] no recommendation — business preference` / `[architect] no recommendation — project preference`.
```

The Specs Editor parser (`sw-specs-editor/lib/parse.mjs`) needs no change; `[agent] text` already parses.

## 10. Sources

Track A:

| Key | Source | Type | Checked | Caveat |
| --- | --- | --- | --- | --- |
| [Kobak 2025] | https://www.science.org/doi/10.1126/sciadv.adt3813 | peer-reviewed | 403 | bot wall; DOI verified |
| [Liang 2024] | https://arxiv.org/abs/2403.07183 | ICML | 200 | |
| [Liang 2025] | https://www.nature.com/articles/s41562-025-02273-8 | journal | 200 | companion study on scientific papers, same method |
| [Muñoz-Ortiz 2024] | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11422446/ | journal | 200 | |
| [Wikipedia signs] | https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing | field guide | 200 | |
| [Pangram] | https://www.pangram.com/signs-of-ai-writing | vendor | 200 | vendor corpus |
| [Rashid 2024] | https://journals.sagepub.com/doi/10.1177/10711813241261689 | proceedings | 403 | bot wall; DOI verified; contested: read faster |
| [Chen 2025] | https://arxiv.org/pdf/2505.08143 | preprint | 200 | contested: harder to read |

Track B:

| Key | Source | Type | Checked | Caveat |
| --- | --- | --- | --- | --- |
| [Sweller 1988] | https://onlinelibrary.wiley.com/doi/10.1207/s15516709cog1202_4 https://files.eric.ed.gov/fulltext/EJ1287466.pdf | journal | 403, 200 | paywalled; second link open summary |
| [Sweller 1998] | https://link.springer.com/article/10.1023/A:1022193728205 | journal | 200 | |
| [Gibson 1998] | https://tedlab.mit.edu/tedlab_website/researchpapers/Gibson_1998_Cogn.pdf | journal | 200 | |
| [Negation] | https://link.springer.com/article/10.1007/s10936-025-10161-5 https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8660742/ | overviews | 200, 200 | Just & Carpenter 1975, Kaup & Zwaan 2003, Hasson & Glucksberg 2006 |
| [NN/g] | https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/ https://www.nngroup.com/articles/text-scanning-patterns-eyetracking/ | eye-tracking | 200, 200 | |

Track C:

| Key | Source | Type | Checked | Caveat |
| --- | --- | --- | --- | --- |
| [GOV.UK] | https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/clear-language/ | guide | 200 | style-guide URLs redirect |
| [digital.gov] | https://digital.gov/guides/plain-language | guide | 200 | plainlanguage.gov redirects |
| [Google style] | https://developers.google.com/style/highlights https://developers.google.com/style/tone | guide | 200, 200 | |
| [Microsoft] | https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice | guide | 200 | |
| [ISO 29148] | https://www.iso.org/standard/45171.html | standard | 403 | paywalled; cited by title |
| [EARS] | https://ieeexplore.ieee.org/document/5328509 https://en.wikipedia.org/wiki/Easy_Approach_to_Requirements_Syntax | paper, overview | 202, 200 | IEEE body empty; DOI 10.1109/RE.2009.9 verified |
| [INCOSE GtWR] | https://www.incose.org/docs/default-source/working-groups/requirements-wg/guidetowritingrequirements/incose_rwg_gtwr_v4_summary_sheet.pdf | PDF | 403 | product page 403; sheet unconfirmed |
| [ASD-STE100] | https://www.asd-ste100.org/ | standard | 200 | free registration download |

Track D:

| Key | Source | Type | Checked | Caveat |
| --- | --- | --- | --- | --- |
| [Bezos 2017] | https://www.aboutamazon.com/news/company-news/2017-letter-to-shareholders | letter | 200 | |
| [Shape Up] | https://basecamp.com/shapeup/1.3-chapter-04 | book | 200 | |
| [Nygard ADR] | https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions.html | blog | 200 | |
| [MADR] | https://github.com/joelparkerhenderson/architecture-decision-record | repository | 200 | repo moved |
| [Anthropic prompting] | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices | docs | 200 | old URL redirects |
| [OpenAI GPT-5 guide] | https://developers.openai.com/cookbook/examples/gpt-5/gpt-5_prompting_guide | docs | 200 | |
| [Anthropic context] | https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents | blog | 200 | |

Track E (Type: score):

| Key | Source | Type | Checked | Caveat |
| --- | --- | --- | --- | --- |
| [SE 121292] | https://softwareengineering.stackexchange.com/a/121292 | 145 | 403 | bot wall; score via API |
| [SE 185871] | https://softwareengineering.stackexchange.com/a/185871 | 68, RFC 2119 | 403 | same |
| [UX 75709] | https://ux.stackexchange.com/a/75709 | 52 | 403 | same |
| [UX 48262] | https://ux.stackexchange.com/a/48262 | 9 | 403 | same |
| [Writing 879] | https://writing.stackexchange.com/a/879 | 22 | 403 | same |
| [SE 40679] | https://softwareengineering.stackexchange.com/a/40679 | 22 | 403 | same |
| [HN LLM smells] | https://news.ycombinator.com/item?id=48316504 | discussion | 405 | HEAD refused, GET loads; no votes |

No study measures reviewer decision time on LLM-written spec text.
American Press Institute sentence-length figures left out: no primary source.
Single-author blogs on contrastive negation left out: opinion.
The 2023 double-negation study was read and left out: double negation processed faster than single, against the folk claim of compounded cost.
