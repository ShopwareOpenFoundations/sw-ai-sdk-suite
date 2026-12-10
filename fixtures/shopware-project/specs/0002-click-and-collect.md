# PRD-0002 — Click & collect

| | |
| --- | --- |
| **Status** | In progress |
| **Confidence** | 0% |
| **Created** | 2026-09-21 |
| **Updated** | 2026-09-21 |
| **Source** | chat |
| **Supersedes** | — |

## 1. Problem & Goal

The 41 shops and the webshop run as separate businesses. The webshop ships every order from the central warehouse in Hanau, while roughly a third of the company's stock sits in shops and sells only to walk-in customers. A shopper who would happily fetch an item from a shop today has no way to say so, and the stock that could serve them is invisible to the website.

**Primary business goal:** cut outbound parcel cost, and bring online shoppers into shops, where they buy more while collecting. Shop managers have requested it for two years.

**Success looks like:** a shopper can see that a shop holds the item they are looking at, choose to collect it there instead of having it delivered, pay online, and be told when it is waiting for them — and the shop confirms the handover.

## 2. Scope

**In scope**
- Stock held and shown per shop, alongside the central warehouse as one more stocking place
- Collection availability shown to the shopper while they view a product
- Collection chosen in place of delivery during checkout, with the shop selected by the shopper and changeable until payment
- The ordered item accounted for at the chosen shop so it is not also sold over the counter
- A working list for shop staff: what to prepare, marking it ready, confirming handover
- The shopper told when their order is ready to collect
- No delivery charge on a collection order
- Shop master data the storefront needs: which shops offer collection, their address and opening hours
- Germany at launch

**Out of scope**
- Returning goods to a shop — its own outcome, its own actors; a separate feature
- Paying in the shop at handover — collection orders are paid online at checkout
- Reserving or ordering by phone, or a walk-in "order in store" flow
- Shop-to-shop or warehouse-to-shop transfers to fulfil a collection order
- Changing how delivered (non-collection) orders are fulfilled
- Austria and other countries — not assessed yet

## 3. Actors & Sales-Channel Scope

| Actor | Where | Notes |
| --- | --- | --- |
| Guest | Storefront | sees shop availability, can order for collection |
| Registered customer | Storefront | same as guest |
| Shop staff | Back office | prepare, mark ready, confirm handover — their own shop only |
| Merchant admin | Admin | maintains shops, opening hours and which shops offer collection |
| Till / POS system | Background | supplies shop stock figures |

**Sales channels:** the German storefront.
**Languages / currencies / countries:** Germany, German, EUR at launch. _TBD_ whether the Austrian shops follow.

## 4. Domain Impact

Business-level only — what concepts change, not how they are stored.

| Concept | Change | Why |
| --- | --- | --- |
| Shop | New — a physical place with an address, opening hours, and whether it offers collection | FR-1, FR-11 |
| Stock | Stops being one figure per product and becomes a figure per stocking place; the warehouse becomes one place among many | FR-2 |
| Product | Gains, for the shopper, availability at a named shop distinct from warehouse availability | FR-3 |
| Cart | Gains collection as an alternative to delivery, carrying the chosen shop | FR-5, FR-6 |
| Order | Records the shop it is collected from, and progresses through collection milestones rather than shipping ones | FR-7, FR-8, FR-9 |
| Stock commitment | New — an ordered item is accounted for at one shop from the moment the order is placed until it is collected or released | FR-7 |

**New concepts:**
- **Shop** — a physical branch customers can collect from.
- **Shop stock** — the quantity of a product at one shop.
- **Collection order** — an order the customer fetches from a named shop instead of receiving by carrier.
- **Stock commitment** — a quantity at a shop spoken for by a collection order and unavailable to other buyers.

## 5. Functional Requirements

- **FR-1** A merchant admin maintains the list of shops, each with a name, address, opening hours, and whether it offers collection.
- **FR-2** The shop keeps a stock figure per product per shop, separate from the central warehouse figure.
- **FR-3** The storefront shows the shopper, on a product, which collection shops hold it and what its availability there is.
- **FR-4** The shopper identifies which shops are relevant to them. _TBD_ — see Q-5.
- **FR-5** A shopper whose basket can be collected chooses collection instead of delivery during checkout, and names the shop.
- **FR-6** The shopper changes the chosen shop, or switches back to delivery, at any point before payment.
- **FR-7** Placing a collection order commits the ordered quantity at the chosen shop so it is not sold again.
- **FR-8** Shop staff see the collection orders for their own shop, in the order they must be prepared.
- **FR-9** Shop staff mark a collection order ready, and the shopper is told it is waiting.
- **FR-10** Shop staff confirm handover, which completes the order.
- **FR-11** A merchant admin turns collection on or off for an individual shop without affecting the others.
- **FR-12** A collection order carries no delivery charge.
- **FR-13** Shop stock figures are refreshed from the till system on a recurring schedule.
- **FR-14** Every order records which shop it was collected from.

## 6. Business Rules & Edge Cases

- **BR-1** The till system is the authority for shop stock; figures Shopware holds are a copy of it.
- **BR-2** Collection is offered for a basket only when every item in it can be collected at one chosen shop.
- **BR-3** A shop that does not offer collection is never shown to a shopper as a collection choice.
- **BR-4** A shop is not offered for collection outside the conditions the merchant has set for it.
- **BR-5** Committed stock is not available to any other order or to the shop floor.

**Edge cases**
- Basket mixes collectable and non-collectable items — BR-2 decides; the shopper is told why collection is unavailable.
- Item available at no collection shop — only delivery is offered, with no collection messaging.
- The stock refresh is late, partial or fails — _TBD_, see Q-6.
- An order is never collected — _TBD_, see Q-7.
- A shop closes permanently, or stops offering collection, while collection orders are outstanding — those orders are still collectable there.
- Shopper cancels a collection order before collecting — the commitment is released and the stock returns to the shop.
- Two shoppers order the last unit at the same shop at the same time — the second is refused before payment.

**Error behaviour visible to the actor**
- Collection unavailable for the basket: the shopper sees that it cannot be collected and why, and delivery stays available.
- The chosen shop can no longer serve the order at payment: the shopper is told before paying and offered another shop or delivery.
- Staff open an order that has been cancelled: it is shown as cancelled and cannot be marked ready.

## 7. Acceptance Criteria

- **AC-1** (FR-1)
  - **Given** a merchant admin maintaining shops
  - **When** they add a shop with a name, address and opening hours and mark it as offering collection
  - **Then** that shop can be chosen by shoppers for collection
- **AC-2** (FR-2)
  - **Given** a product with 6 units at the Wiesbaden shop and 40 in the warehouse
  - **When** the stock figures are read
  - **Then** the two are reported separately, and the Wiesbaden figure does not change the warehouse figure
- **AC-3** (FR-3)
  - **Given** a shopper viewing a product held at a collection shop relevant to them
  - **When** the product page is shown
  - **Then** the shop is named with its availability for that product
- **AC-4** (FR-5)
  - **Given** a basket where every item can be collected at one shop
  - **When** the shopper reaches the delivery step
  - **Then** collection is offered, and choosing it replaces the delivery address with a choice of shop
- **AC-5** (FR-6)
  - **Given** a shopper who has chosen collection at one shop
  - **When** they change to another shop, or back to delivery, before paying
  - **Then** the change takes effect and the order reflects the last choice made
- **AC-6** (FR-7)
  - **Given** a product with 1 unit at a shop
  - **When** a shopper places a collection order for it at that shop
  - **Then** the unit is no longer available to another shopper or to the shop floor
- **AC-7** (FR-8, FR-9)
  - **Given** a collection order placed at the Kassel shop
  - **When** Kassel staff open their working list
  - **Then** the order is listed, and marking it ready causes the shopper to be told it is waiting
- **AC-8** (FR-10)
  - **Given** a collection order marked ready
  - **When** staff confirm the handover
  - **Then** the order is complete and the committed stock is consumed
- **AC-9** (FR-11)
  - **Given** a shop currently offering collection with no outstanding collection orders
  - **When** the merchant admin turns collection off for it
  - **Then** shoppers are no longer offered that shop, and other shops are unaffected
- **AC-10** (FR-12)
  - **Given** a basket that would carry a delivery charge
  - **When** the shopper chooses collection
  - **Then** the delivery charge is removed from the total
- **AC-11** (FR-13)
  - **Given** a stock refresh from the till system reporting new shop figures
  - **When** the refresh completes
  - **Then** shop availability shown to shoppers reflects the new figures
- **AC-12** (FR-14)
  - **Given** a completed collection order
  - **When** the order is examined
  - **Then** it names the shop it was collected from

## 8. Data & Integrations

| Data | Source of truth | Direction | Business expectation |
| --- | --- | --- | --- |
| Shop stock figures | Till / POS system | Till → Shop | refreshed on a recurring schedule; _TBD_ how fresh, see Q-1 |
| Stock commitments from collection orders | Shopware | Shop → Till | _TBD_ whether the till is told, see Q-8 |
| Shop master data (address, hours, collection on/off) | Shopware | — | maintained by the merchant admin |
| Which shop an order was collected from | Shopware | — | kept on the order for later reporting |

**Existing data:** orders placed before this ships carry no shop and are unaffected; existing product stock remains the warehouse figure.
**Personal data / compliance:** no new personal data beyond the shopper's existing order data. A collection order has no delivery address of the customer's own — invoice and receipt implications _TBD_.

## 9. OOTB / Extend / Custom Assessment (preliminary)

_Preliminary signal, not a decision. Estimates the most likely delivery path per requirement, to surface complexity early. The binding classification is made in the tech spec (`sw-design-solution`)._

| FR | Customer ask | Estimate | Why | Source |
| --- | --- | --- | --- | --- |
| FR-1 | Maintain shops with address and hours | Custom | Shopware has no concept of a physical branch — no shop list, address or opening hours to maintain | sw-product-manager verdict (Shopware 6.7.13.0, no store/branch concept in vendor/ or 6.7 docs) |
| FR-2 | Stock per shop | Custom | Stock is one figure per product for the whole business; holding a separate figure per place exists only in the Beyond plan, which this project does not have | sw-product-manager verdict (Shopware 6.7.13.0; Multi-Inventory listed as Shopware Beyond) |
| FR-3, FR-4 | Shop availability on the product page | Custom | Follows FR-2 — there is no per-shop figure to show and no shop to name | sw-product-manager verdict (Shopware 6.7.13.0) |
| FR-5, FR-6 | Choose collection and a shop at checkout | Custom | Checkout offers delivery options only; collecting from a named place is not a choice stock Shopware presents, in any plan | sw-product-manager verdict (Shopware 6.7.13.0, not present in Community, Rise, Evolve or Beyond) |
| FR-7 | Commit stock at the chosen shop | Extend | Stock is already reduced when an order is placed, but for the business as a whole, with no place attached and no way to hold or release it | sw-product-manager verdict (Shopware 6.7.13.0, order stock handling) |
| FR-8, FR-10 | Staff working list and handover | Custom | The back office shows the whole business's orders with no shop dimension and no collection milestones to work through | sw-product-manager verdict (Shopware 6.7.13.0, order states: open/in progress/completed/cancelled) |
| FR-9 | Tell the shopper it is ready | OOTB | Notifying a customer when an order reaches a status is stock behaviour the merchant configures | sw-product-manager verdict (Shopware 6.7.13.0, Flow Builder + mail templates) |
| FR-11 | Collection on/off per shop | Custom | Follows FR-1 — nothing to switch until shops exist | sw-product-manager verdict (Shopware 6.7.13.0) |
| FR-12 | No delivery charge on collection | OOTB | Free delivery options, and the conditions under which they are offered, are stock configuration | sw-product-manager verdict (Shopware 6.7.13.0, shipping method pricing and availability rules) |
| FR-13 | Refresh shop stock from the till system | Extend | Importing stock figures from a file is stock behaviour; fetching that file on a schedule every night is not | sw-product-manager verdict (Shopware 6.7.13.0, Import/Export exists; no recurring import task) |
| FR-14 | Record the shop on the order | Custom | Orders carry no place dimension today | sw-product-manager verdict (Shopware 6.7.13.0) |

## 10. Early Tech Decisions / Limitations

Decisions the business or team has already fixed. Recorded, not evaluated. Not requirements. No effect on confidence.

- `[constraint]` The till / POS system is the authority for shop stock and is not being replaced; it exports a stock file overnight — set by Miriam Voss, 2026-09-18
- `[constraint]` Launch is wanted before the Christmas quarter, roughly end of October, and the date outranks completeness — set by the board via Miriam Voss, 2026-09-18
- `[decision]` Collection orders are paid online at checkout, as delivered orders are — set by Miriam Voss, 2026-09-18
- `[constraint]` Shop staff work on a single shared computer in the back room; the screens they use must stay simple — set by Miriam Voss, 2026-09-18
- `[constraint]` The project runs open-source Shopware 6.7.13.0 with no Commercial plan, so capabilities in the Beyond plan are not available unless licensed — established 2026-09-21

## 11. Open Questions

**Q-1** What may the shop tell a shopper about stock at a chosen shop?
Blocks: FR-3, AC-3, AC-11

**Q-2** When a collection order is placed, what happens to that item at that shop?
Blocks: FR-7, AC-6

**Q-3** Where do shop staff prepare and hand over collection orders?
Blocks: FR-8, FR-10, AC-7

**Q-4** Is stock-per-shop built in this project, or is the Beyond plan licensed for it?
Blocks: FR-2

**Q-5** How does a shopper get the shops relevant to them?
Blocks: FR-4, AC-3

**Q-6** What does the storefront do when the overnight stock refresh is late, partial or fails?
Blocks: FR-13

**Q-7** What happens to an order nobody collects?
Blocks: FR-7

**Q-8** Are collection orders and their stock commitments reported back to the till system?
Blocks: FR-13, §8

**Q-9** Does a shopper have to collect within opening hours, and do they pick a time?
Blocks: FR-1, FR-5

**Q-10** Does per-shop sales reporting have to live in Shopware?
Blocks: FR-14

## 12. Clarification Log

| # | Topic | Decision | Date |
| --- | --- | --- | --- |
| C-1 | Payment timing | Collection orders are paid online at checkout | 2026-09-21 |
| C-2 | Launch scope | Germany only at launch; Austrian shops not assessed | 2026-09-21 |
| C-3 | In-store returns | Out of scope — a separate feature with its own outcome | 2026-09-21 |

## 13. Confidence Breakdown

| Dimension | Weight | Score | Points |
| --- | --- | --- | --- |
| Scope & boundaries | 20 | 0 | 0.0 |
| Domain impact | 15 | 0 | 0.0 |
| Functional coverage | 25 | 0 | 0.0 |
| Acceptance criteria | 20 | 0 | 0.0 |
| Edge cases & rules | 10 | 0 | 0.0 |
| Consistency resolved | 10 | 0 | 0.0 |
| **Total** | **100** | | **0%** |

**Weakest dimension:** _TBD_
