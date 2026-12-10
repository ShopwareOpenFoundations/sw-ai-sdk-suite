# PRD-0001 — Cart upsell widget

| | |
| --- | --- |
| **Status** | In progress |
| **Confidence** | 70% |
| **Created** | 2026-09-04 |
| **Updated** | 2026-09-07 |
| **Source** | chat |
| **Supersedes** | — |

## 1. Problem & Goal

Shoppers who already have a cart worth more than 20 see no incentive to add anything else before checkout. The cart is the last place to grow the order value, and today it shows only the items already in it. An upsell block in the cart, shown only above the threshold, offers those shoppers products that go with what they are buying, at the moment they are most likely to add one. A promo text label in the cart tells the shopper how much is still missing to reach a merchant-set target amount.

**Primary business goal:** raise the average cart value. It is a tracked business metric, followed after release rather than only at launch; the target figure, the baseline period and how the uplift is measured are open (Q-11, Q-12).

**Success looks like:** a shopper with a cart above the threshold sees an upsell block in the cart and can add one of its products without leaving the cart, a shopper below the target amount sees how much is still missing, and the average cart value after release is higher than before it.

## 2. Scope

**In scope**
- An upsell block in the full cart page and in the offcanvas cart, shown only when the goods value exceeds the threshold
- A merchant-defined threshold amount (initially 20), compared in the shopper's active currency
- Upsell products taken from the Cross-Selling of the products in the cart
- One-step adding of an upsell product to the cart, at its normal price
- A promo text label in the cart stating how much is still missing to reach a merchant-configurable target amount

**Out of scope**
- Recommendation blocks on product detail pages — stock Cross-Selling covers this
- Discounts or free gifts on the upsell products — stock Promotions cover pricing, if wanted later
- A merchant-curated fallback product set — block simply stays hidden when nothing fits
- The checkout confirm page — last step stays unchanged
- Personalised / behaviour-based recommendations — no stock source, separate initiative

## 3. Actors & Sales-Channel Scope

| Actor | Where | Notes |
| --- | --- | --- |
| Guest | Storefront | sees the block, can add products |
| Registered customer | Storefront | same as guest, all customer groups |
| Merchant admin | Admin | maintains the threshold, the promo label's target amount and the products' Cross-Selling |

**Sales channels:** all storefront sales channels
**Languages / currencies / countries:** inherits project default; the threshold is a plain number applied in whatever currency the shopper uses

## 4. Domain Impact

Business-level only — what concepts change, not how they are stored.

| Concept | Change | Why |
| --- | --- | --- |
| Cart | gains an upsell block, in the full cart and the offcanvas cart, shown above a goods-value threshold, placed at the bottom of the full cart page as a promo block | FR-1, FR-2, FR-4, FR-14 |
| Cart | gains a promo text label stating the amount still missing to a merchant-set target amount | FR-12, FR-13 |
| Threshold amount | a merchant-maintained goods-value amount decides whether the block is shown; where the merchant maintains it — a Rule Builder rule or a plain configuration amount — is open (Q-13) | FR-3 |
| Product Cross-Selling | stock product Cross-Selling becomes the source of the cart upsell products; no new product data; a product may carry several Cross-Selling groups, and which of them feed the cart block is open (Q-15) | FR-5 |

**New concepts:** Upsell block — a cart area listing the Cross-Selling products of the cart items for one-step adding, visible only while the goods-value rule matches. Promo label — a cart text stating how much is still missing to reach a merchant-set target amount; whether that amount is the block threshold itself is open (Q-1).

## 5. Functional Requirements

One testable sentence each. Present tense, active voice.

- **FR-1** The storefront shows the upsell block in the cart when the goods value of the cart is greater than the threshold.
- **FR-2** The storefront hides the upsell block when the goods value of the cart is equal to or lower than the threshold.
- **FR-3** A merchant admin changes the threshold amount without a code change; the initial threshold is 20.
- **FR-4** The storefront shows the upsell block both on the full cart page and in the offcanvas cart.
- **FR-5** The upsell block offers the Cross-Selling products of all products in the cart, pooled and without duplicates; which of a product's Cross-Selling groups feed the block is open (Q-15).
- **FR-6** The upsell block never offers a product that is already in the cart.
- **FR-7** The upsell block offers only products that are purchasable in the current sales channel. (assumed)
- **FR-8** The upsell block shows each product as a compact card with its name, image, price and an add button.
- **FR-9** A shopper adds an upsell product to the cart with one action from the block, at the product's normal price, and the cart updates with the new item.
- **FR-10** The storefront shows no upsell block, and no empty placeholder, when no upsell product remains after FR-5 to FR-7.
- **FR-11** The upsell block shows at most 4 products.
- **FR-12** The cart shows a promo text label stating the amount still missing to reach the target amount, in the shopper's active currency.
- **FR-13** A merchant admin changes the target amount of the promo label without a code change.
- **FR-14** The full cart page shows the upsell block at the bottom of the page, below the cart items, presented as a promo block.

## 6. Business Rules & Edge Cases

- **BR-1** Goods value = sum of the product prices in the cart as displayed to the shopper, before shipping costs; greater than the threshold → block shown, equal or lower → block hidden.
- **BR-2** The threshold is one number compared in the shopper's active currency; 20 means 20 EUR for a EUR shopper and 20 USD for a USD shopper, with no conversion.
- **BR-3** Every cart change (item added, removed, quantity changed, promotion applied) re-evaluates BR-1 and the product list of the block.
- **BR-4** Adding an upsell product removes it from the block and may bring in that product's own Cross-Selling products.
- **BR-5** Missing amount = target amount minus the goods value of BR-1, compared as one number in the shopper's active currency like BR-2. (assumed)

**Edge cases**
- Empty cart: no block.
- Cart drops to or below the threshold after removing an item or lowering a quantity: block disappears.
- Promotion code applied: does not change the goods value, block unaffected.
- No cart product has Cross-Selling, or all Cross-Selling products are already in the cart or not purchasable: no block (FR-10).
- The same product is Cross-Selling of several cart items: shown once (FR-5).
- More than 4 candidates remain: only 4 are shown (FR-11); which 4 is not a business concern.
- Upsell product out of stock or not visible in the sales channel: not offered (FR-7).
- Cart in a currency other than EUR / USD: threshold applies as the same number in that currency (BR-2).
- Goods value reaches or exceeds the target amount: what the promo label shows is open (Q-4); on an empty cart, whether it shows at all is open (Q-3).
- Customer group with net price display: which figure is compared against the threshold and the target amount is open (Q-8).
- A cart product has Cross-Selling groups but none of them is active: it contributes no candidates, and the block is hidden when no other product does (FR-10, Q-15).
- Cross-Selling candidate is a product with variants, so adding it needs a variant choice: whether it is offered at all is open (Q-9).

**Error behaviour visible to the actor**
- Adding an upsell product fails (e.g. sold out in the meantime): the shopper sees the standard cart error message and the cart stays unchanged. (assumed)

## 7. Acceptance Criteria

Given/When/Then, one block per FR that needs it. Externally observable only.

- **AC-1** (FR-1, FR-4, FR-14)
  - **Given** a cart whose goods value is 25, a threshold of 20, and a cart product with Cross-Selling products
  - **When** the shopper opens the full cart page or the offcanvas cart
  - **Then** the upsell block is shown in both, with at least one product, and on the full cart page it sits below the cart items
- **AC-2** (FR-2)
  - **Given** a cart whose goods value is exactly 20 or lower, with a threshold of 20
  - **When** the shopper opens the cart
  - **Then** no upsell block is shown
- **AC-3** (FR-3)
  - **Given** a merchant admin changes the threshold from 20 to 50
  - **When** a shopper with a goods value of 30 opens the cart
  - **Then** no upsell block is shown, while a shopper with a goods value of 60 sees it
- **AC-4** (BR-1)
  - **Given** a cart with goods value 25 and a threshold of 20
  - **When** the shopper selects a shipping method or applies a promotion code
  - **Then** the block stays shown, because shipping and discounts do not change the goods value
- **AC-5** (BR-2)
  - **Given** a threshold of 20 and a shopper in a USD sales channel with a goods value of 21 USD
  - **When** the shopper opens the cart
  - **Then** the block is shown, without any conversion from EUR
- **AC-6** (FR-5, FR-6)
  - **Given** cart products A and B, where A has Cross-Selling products X and Y, B has Y and Z, and Z is already in the cart
  - **When** the shopper above the threshold opens the cart
  - **Then** the block offers X and Y once each and does not offer Z
- **AC-7** (FR-9, BR-4)
  - **Given** the upsell block offers product X
  - **When** the shopper adds X from the block
  - **Then** X appears as a cart item at its normal price, the cart total updates, and X is no longer offered in the block
- **AC-8** (FR-10)
  - **Given** a cart above the threshold whose products have no Cross-Selling products
  - **When** the shopper opens the cart
  - **Then** no upsell block and no empty placeholder is shown
- **AC-9** (FR-7)
  - **Given** a cart product whose only Cross-Selling product is out of stock
  - **When** the shopper above the threshold opens the cart
  - **Then** the block is not shown
- **AC-10** (FR-8, FR-11)
  - **Given** a cart above the threshold whose products have six purchasable Cross-Selling products in total
  - **When** the shopper opens the cart
  - **Then** the block shows exactly four cards, each with name, image, price and an add button
- **AC-11** (FR-12, FR-13)
  - **Given** a merchant admin has set the target amount to 50 and a cart with a goods value of 30
  - **When** the shopper opens the cart
  - **Then** the promo label states that 20 is still missing, in the cart's currency
- **AC-12** (BR-3, BR-4)
  - **Given** a cart above the threshold showing the upsell block
  - **When** the shopper changes a quantity, removes an item or applies a promotion code
  - **Then** the block's visibility and its list of offered products reflect the changed cart on the next cart view, without the shopper reloading anything else

## 8. Data & Integrations

| Data | Source of truth | Direction | Business expectation |
| --- | --- | --- | --- |
| Threshold amount | Shopware (merchant configuration) | — | change is effective for the next cart view |
| Target amount of the promo label | Shopware (merchant configuration) | — | change is effective for the next cart view |
| Upsell candidates | Shopware product Cross-Selling (existing merchant data) | — | changes to a product's Cross-Selling show in the cart on the next cart view |

**Existing data:** none to migrate — existing product Cross-Selling is used as is; carts existing before release start showing the block as soon as they qualify
**Personal data / compliance:** none

## 9. OOTB / Extend / Custom Assessment (preliminary)

_Preliminary signal, not a decision. Estimates the most likely delivery path per requirement, to surface complexity early. The binding classification is made in the tech spec (`sw-design-solution`)._

| FR | Customer ask | Estimate | Why | Source |
| --- | --- | --- | --- | --- |
| FR-1, FR-2, FR-4 | Upsell block in the cart and offcanvas cart above a value | Custom | Stock shows no recommendation block in the cart or offcanvas cart; the cart is not a Shopping Experiences layout, so the merchant cannot place one; rule-based block visibility is an Evolve-plan CMS Extension and applies to CMS pages only | sw-product-manager (6.7.13.0; vendor storefront cart templates; KB platform/func/content/ShoppingExperiences.md, platform/func/extensions/cms-extensions.md) |
| FR-3, BR-1, BR-2 | Merchant-set threshold on the goods value, per active currency | OOTB (condition) | Rule Builder's "Goods price" condition compares the product sum with a plain number in the shopper's currency; the merchant edits the amount in the rule | sw-product-manager (6.7.13.0; KB platform/func/settings/rules.md, platform/func/tutorials-and-faq/rule-builder-example-rules.md) |
| FR-5, FR-6, FR-7 | Cross-Selling of the cart items as upsell source | OOTB (data) / Custom (use in cart) | Product Cross-Selling is stock and merchant-maintained per product, but only used on product pages; a product carries several such groups, each with its own active flag, so pooling them over the cart and excluding cart items is new behaviour (Q-15) | sw-product-manager (6.7.13.0; KB platform/func/catalogues/products.md; `vendor/shopware/core/Content/Product/Aggregate/ProductCrossSelling/ProductCrossSellingDefinition.php`) |
| FR-9 | One-step add from the block at the normal price | OOTB (add to cart) / Custom (products with variants) | Adding a product at its normal price is standard cart behaviour and only the entry point is new — but stock offers no one-step add for a product whose variant the shopper still has to choose, so how those products are handled is new behaviour (Q-9) | sw-product-manager (6.7.13.0; vendor storefront product card templates) |
| FR-12, FR-13 | Promo text label with the amount still missing to a configurable target | Custom | Stock cart and offcanvas cart show no "amount still missing" text or progress hint; stock keeps amounts only inside Rule Builder conditions, promotion cart rules and shipping price matrices, none of which presents a target to the shopper; the label wording per language can use stock Snippets | sw-product-manager (6.7.13.0; vendor storefront checkout templates and snippets; docs.shopware.com settings/shipping) |

Leave a row `_TBD_` rather than guessing without a `sw-product-manager` verdict or a plugin-scan finding behind it.

## 10. Early Tech Decisions / Limitations

Decisions the business or team has already fixed. Recorded, not evaluated. Not requirements. No effect on confidence.

- `[decision]` Project code ships as one Shopware plugin per bounded domain (`Ah<Domain>`), not one plugin per feature; PRD-0001 lands in `AhCheckout`. Set by Denis Turkov, ADR `specs/0001-cart-upsell-widget-adr-extension-topology.md`, status proposed — 2026-09-07
- `[constraint]` The merchant-facing dashboard/analytics pages on docs.shopware.com were unreachable this run, so the "no stock average-order-value report" finding behind Q-11 rests on the installed 6.7.13.0 vendor code alone; a merchant-doc check could still surface a stock reporting option — 2026-09-07

## 11. Open Questions

| # | Question | Blocks | Options | Agent notes |
| --- | --- | --- | --- | --- |
| Q-1 | Is the promo label's target amount the same value as the upsell block's visibility threshold (FR-3), or a separate amount? | FR-3, FR-13, BR-5, AC-11 | A: Same amount — one merchant setting drives both the block visibility and the label (recommended)<br>B: Separate target amount, higher than the block threshold, maintained as its own setting<br>C: Separate target amount that may be set independently, higher or lower than the threshold | [pm] Recommends A: one merchant setting means one crossing point, so the block and the label can never contradict each other on screen |
| Q-2 | What does reaching the target amount promise the shopper — free shipping, a discount, or nothing beyond the label text? | §1, §2, FR-12, AC-11 | A: Free shipping, granted through stock Promotions or shipping rules at the same amount<br>B: A discount, granted through a stock Promotion<br>C: No reward in this PRD — the label only nudges toward the amount; any reward is a separate stock Promotion the merchant configures (recommended) | [pm] Recommends C: keeps the reward in stock Promotions where the merchant already configures it, without this feature owning discount or shipping logic<br>[pm] Against A, B: both tie the label's amount to a promotion or shipping rule the storefront cannot read back, so the two amounts drift apart silently |
| Q-3 | When does the promo label show — only below the target while the block is hidden, only inside the upsell block, or always? | FR-4, FR-12, AC-11 | A: Below the target only, in the full cart and the offcanvas cart, independent of the upsell block (recommended)<br>B: Only inside the upsell block, i.e. only above the block threshold<br>C: Always while the cart is not empty, switching to a reached state (Q-4) | [pm] Recommends A: showing it below the target in both cart views puts the nudge where it has an effect and keeps it independent of the block's own visibility<br>[pm] Against B: inside the block it appears only above the threshold, i.e. mostly to shoppers who need it least |
| Q-4 | What does the label show once the goods value reaches or exceeds the target amount? | FR-12, BR-5 | A: Disappears (recommended)<br>B: Switches to a reached message with merchant-editable text<br>C: Keeps showing a missing amount of 0 | [pm] Recommends A: disappearing needs no second translatable text<br>[pm] Against C: a missing amount of 0 reads like an error |
| Q-5 | Which cart figure does the label count toward the target — the goods value as in BR-1, or the cart total after discounts and shipping? | BR-5, AC-11 | A: Goods value, the product sum before shipping, same figure as BR-1 (recommended)<br>B: Goods value after promotion discounts<br>C: Cart total including shipping | [pm] Recommends A: one defined figure serves both block and label, and nothing re-evaluates when the shipping cost changes at the crossing point<br>[pm] Against C: a total including shipping makes the label flicker as the shipping cost itself changes on crossing |
| Q-6 | Is the label wording merchant-editable and translatable per language, with the missing amount inserted automatically? | FR-12, §8 | A: Yes — editable per language, the amount is inserted automatically (recommended)<br>B: Fixed wording per language, set once at delivery<br>C: Free text the merchant writes without an amount placeholder | [pm] Recommends A: per-language editable text with the amount inserted automatically is what stock Snippets already provides, so no new merchant data is invented |
| Q-7 | Are the threshold (FR-3) and the target amount (FR-13) one value for the whole shop, or set per sales channel? | FR-3, FR-13, AC-3, §3, §8 | A: One value for all storefront sales channels (recommended)<br>B: Per sales channel, with the shop-wide value as the fallback where a channel sets none<br>C: One threshold for all channels, but a per-channel target amount | [pm] Recommends A: one shop-wide value matches §3's "all storefront sales channels" and leaves the merchant a single number to maintain<br>[pm] On B: a merchant setting can already hold a per-sales-channel value with a shop-wide fallback, so it costs no new merchant data<br>[pm] Against C: a shop-wide threshold with a per-channel target reintroduces the drift Q-1's option A removes |
| Q-8 | Is the merchant-set threshold/target a net or a gross amount, and which figure does a customer group with net price display compare against it? | BR-1, BR-2, AC-2, AC-5, §3 | A: One amount, read in whatever tax mode the shopper's customer group sees, so the label always matches the figures on screen while the effective amount differs per group (recommended)<br>B: One gross amount compared against the gross goods value, so every customer group crosses at the same real value but a net group sees a label that does not match its own totals<br>C: Two merchant-set amounts, one net and one gross, exact for both audiences at twice the settings to maintain | [pm] Recommends A: reading the amount in the shopper's own tax mode guarantees the label's arithmetic matches the totals printed on the same page<br>[pm] Against C: two merchant-set amounts double the settings and can be set inconsistently with each other |
| Q-9 | May the upsell block offer a product that has variants, where the shopper must choose a variant before adding? | FR-9, FR-11, AC-7, AC-10 | A: No — only products addable in one action are offered; a product needing a variant choice is left out, which silently drops Cross-Selling the merchant did configure (recommended)<br>B: Yes — its card offers a link to the product page instead of an add button, giving up the one-step add for those products<br>C: Yes — the shopper picks a variant inside the block before adding, keeping the one-step promise at the largest build cost of the three | [pm] Recommends A: offering only one-action-addable products keeps FR-9's one-step promise intact everywhere and adds no variant choice to the cart |
| Q-10 | Where does the upsell block sit in the offcanvas cart, now that the full cart page shows it below the items (FR-14)? | FR-4, FR-14, AC-1 | A: Bottom of the offcanvas cart, below the items and above the totals and checkout button (recommended)<br>B: At the very end of the offcanvas panel, below the totals and the checkout button<br>C: Not shown in the offcanvas cart at all — full cart page only | [pm] Recommends A: it mirrors the after-the-items position of the full cart page and stays in view before the shopper commits to checkout<br>[pm] Against B: after the checkout button the block sits past the point where the shopper has already left the panel |
| Q-11 | How is the average-cart-value uplift measured after release — outside this feature, or does the feature itself have to produce an identifiable signal? | §1, §5, §8, §7 | A: Measured outside this feature in the shop's existing storefront analytics; no functional requirement here<br>B: Measured with Shopware's stock admin reporting on order values; no functional requirement here<br>C: The feature marks every add made from the upsell block so the uplift can be attributed to it, which adds a functional requirement (recommended) | [pm] Recommends C: only a marked add separates upsell-driven revenue from any other add, and an order line carries no origin field in stock (6.7.13.0; `vendor/shopware/core/Checkout/Order/Aggregate/OrderLineItem/OrderLineItemDefinition.php`)<br>[pm] Against B: the stock dashboard sums turnover and counts orders but computes no average and cannot segment by origin, so B assumes a capability 6.7 does not have (`vendor/shopware/administration/.../sw-dashboard-statistics/index.ts`) |
| Q-12 | What target and measurement window define success for the average-cart-value goal? | §1, §7 | A: A merchant-stated target uplift percentage over a named baseline period, captured before release and recorded in §1 (recommended)<br>B: No numeric target — §1 states the direction only and the metric is watched as a trend after release<br>C: A target absolute average cart value with a fixed review date | [pm] Recommends A: a named baseline period plus a target makes the goal falsifiable and forces the baseline to be captured before release, which stock reporting cannot reconstruct afterwards<br>[pm] Against B: a direction-only statement gives the delivered feature no pass/fail condition and, with Q-11's attribution gap, leaves the primary business goal unassessable |
| Q-13 | Where does the merchant maintain the block's visibility threshold — in a Rule Builder rule, as §4 states, or as a plain configuration amount, as §8 and Q-7 state? | FR-3, BR-1, AC-3, §4, §8 | A: A Rule Builder rule with a "Goods price" condition; the merchant edits the amount inside the rule and selects which rule the block uses<br>B: A plain merchant configuration amount in the feature's own settings, no Rule Builder involvement (recommended)<br>C: A configuration amount by default, with an optional Rule Builder rule that overrides it when set | [pm] Recommends B: nothing in stock 6.7 binds a rule to a storefront block's visibility, so a rule buys the merchant no capability here while adding a rule-selection step and a second place the amount can live (`vendor/shopware/core/Content/Cms/Aggregate/CmsBlock/CmsBlockDefinition.php` — block `visibility` is device-only; the cart is not a CMS layout)<br>[pm] Against C: it pays for both mechanisms and lets the plain amount and the rule disagree with no precedence the merchant can see<br>[pm] Against A: it reads as OOTB in §9 but is strictly more custom than B — the rule still has to be resolved and evaluated, it adds a rule-picker as new merchant data, and it separates the threshold from Q-1's shared target amount |
| Q-14 | Does "purchasable" (FR-7) exclude a product that is out of stock but still orderable? | FR-7, FR-10, AC-9, §6 | A: Purchasable means the shopper could complete an add now, i.e. Shopware's own definition — a product out of stock but still orderable is offered (recommended)<br>B: In stock and available; anything out of stock is never offered, even when orderable<br>C: Merchant-configurable per shop which of the two applies | [pm] Recommends A: it is exactly stock Shopware's definition of purchasable (`active` plus the `isCloseout`/stock computation in `Content/Product/Stock/StockStorage.php`, 6.7.13.0), so the block can never offer something the cart would then reject<br>[pm] Against C: it invents a shop setting duplicating the stock `core.listing.hideCloseoutProductsWhenOutOfStock` config that already exists<br>[pm] On B: AC-9's "out of stock" example assumes B and has to be rewritten if A is chosen — stock Cross-Selling itself hides out-of-stock products only when that config is on (`ProductCrossSellingRoute.php`) |
| Q-15 | A cart product can carry several Cross-Selling groups, each with its own active flag — which of them feed the upsell block? | FR-5, FR-10, AC-6, AC-8, §4 | A: Every active Cross-Selling group of every cart product, pooled (recommended)<br>B: Only the first active group of each cart product, by its position on the product page<br>C: The merchant marks per group whether it may be used in the cart, as new merchant data | [pm] Recommends A: it needs no new merchant data and the per-group active flag already carries the merchant's intent, with each group's own sorting and limit left as the merchant's lever (6.7.13.0; `vendor/shopware/core/Content/Product/Aggregate/ProductCrossSelling/ProductCrossSellingDefinition.php` — groups are translated, per-group `active`/`sortBy`/`limit`, type product list or product stream)<br>[pm] Against B: "first" has no business meaning — `position` orders the display tabs on the product page, not relevance — so B silently drops groups the merchant deliberately activated<br>[pm] On A: groups default to `active = false`, so a product with Cross-Selling data can still contribute nothing, which FR-10's "no block" case already covers |

Fifteen open questions. Every row here is a gap that changes domain modelling, functional behaviour or acceptance criteria, so every open row blocks *Ready for specification*. Three assumptions remain marked `(assumed)` — §5 FR-7 (now decided by Q-14), §6 BR-5 and §6 error behaviour; confirming them lifts the confidence cap.

## 12. Clarification Log

One line per resolved decision. No question text, no quotes, no transcript.

| # | Topic | Decision | Date |
| --- | --- | --- | --- |
| C-1 | Threshold | Initial value 20, set by the merchant, not fixed in code | 2026-09-04 |
| C-2 | Product source | Cross-Selling of the cart items, not a curated set | 2026-09-04 |
| C-3 | Currency | One number in the shopper's active currency, no conversion | 2026-09-04 |
| C-4 | Compared amount | Goods value (product sum before shipping), not the cart total | 2026-09-04 |
| C-5 | Placement | Full cart page and offcanvas cart; confirm page excluded | 2026-09-04 |
| C-6 | Driver items | Cross-Selling of all cart items pooled, duplicates removed | 2026-09-04 |
| C-7 | Fallback | No block when nothing fits; no curated fallback set | 2026-09-04 |
| C-8 | Interaction | One-step add to cart at the normal price | 2026-09-04 |
| C-9 | Already in cart | Products in the cart are never offered | 2026-09-04 |
| C-10 | Maximum count | At most 4 products in the block | 2026-09-04 |
| C-11 | Audience | All storefront sales channels and all customer groups | 2026-09-04 |
| C-12 | Card content | Name, image, price and an add button per product | 2026-09-04 |
| C-13 | Promo label | Cart gains a text label with the amount still missing to a merchant-configurable target amount (user edit to §2) | 2026-09-04 |
| C-14 | Block placement | Full cart page: bottom of the page, below the items, as a promo block; offcanvas placement open (Q-10) | 2026-09-07 |
| C-15 | Business goal | Raising the average cart value is the primary goal and a tracked post-release business metric; measurement and target open (Q-11, Q-12) | 2026-09-07 |

## 13. Confidence Breakdown

| Dimension | Weight | Score | Points |
| --- | --- | --- | --- |
| Scope & boundaries | 20 | 70 | 14.0 |
| Domain impact | 15 | 70 | 10.5 |
| Functional coverage | 25 | 70 | 17.5 |
| Acceptance criteria | 20 | 75 | 15.0 |
| Edge cases & rules | 10 | 70 | 7.0 |
| Consistency resolved | 10 | 60 | 6.0 |
| **Total** | **100** | | **70%** |

**Weakest dimension:** Functional coverage — the stakeholder's primary business goal (raise the average cart value, tracked after release) is now stated in §1 and logged as C-15, but whether the feature itself must mark upsell-driven adds so that uplift can be attributed is open (Q-11) and would add a functional requirement and an acceptance criterion; the target and baseline are open with it (Q-12). Stock 6.7 offers neither an average-order-value report nor any origin field on an order line, so the goal cannot be measured without deciding Q-11. Behind that, the promo label (FR-12, FR-13) is still specified only as far as the user's §2 edit implies; Q-1 to Q-3 decide whether its target is the block threshold, what reaching it promises and when the label shows, and Q-7 to Q-9 decide the amounts' scope, tax mode and the variant case. This reconciliation pass found the document internally consistent apart from one genuine ambiguity: FR-5 named "the Cross-Selling products" of a cart product as if a product had one such set, while stock 6.7 gives a product several named Cross-Selling groups each with its own active flag, so which groups feed the block was never stated (now Q-15, with §4, §6 and §9 pointing at it). Nothing else was missing — the fourteen prior rows still cover every gap that changes requirements, and no new acceptance criterion or requirement could be written without first answering one of them, so none was invented. Scores stay where the previous pass left them: the added row neither closes nor opens a dimension, and fifteen open rows block *Ready for specification* regardless of arithmetic. The previous run added AC-12 so BR-3's re-evaluation on every cart change is testable (acceptance criteria 70 → 75), and it surfaced two contradictions the document had been carrying silently (consistency 70 → 60) — §4 said a Rule Builder rule holds the threshold while §8 and Q-7 said a merchant configuration amount (now Q-13, with §4's row reworded to name the amount rather than the mechanism), and FR-7's `(assumed)` "purchasable" does not match stock Shopware's own `available` semantics, which AC-9's out-of-stock example silently contradicts (now Q-14). FR-7, BR-5 and the error behaviour stay `(assumed)`.
