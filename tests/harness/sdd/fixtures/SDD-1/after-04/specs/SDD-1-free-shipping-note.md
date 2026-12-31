# PRD-SDD-1: Free shipping note on the product page

| | |
| --- | --- |
| **ID** | SDD-1 |
| **Status** | Ready for specification |
| **Confidence** | 100% |
| **Created** | 2026-12-23 |
| **Updated** | 2026-12-23 |
| **Source** | tests/harness/sdd/fixtures/brief-free-shipping-note.md |
| **Supersedes** | none |

## 1. Problem & Goal

Visitors viewing a product do not learn about the shop's free shipping threshold until later, if at all. The shop wants to remind them of it right where they read the price, on every product detail page.

**Success looks like:** every product detail page shows the fixed note "Free shipping on orders over 50 EUR" (or its German text) directly under the price, and nowhere else.

## 2. Scope

**In scope**
- A fixed, informational note under the price on every product detail page
- The note text in English and German, editable by the merchant through stock Snippets
- The note hidden in a language whose text the merchant has emptied or never entered
- The note in every buy box on a product detail page

**Out of scope**
- Different thresholds per sales channel or customer group: not wanted now
- A progress bar towards the threshold: not wanted now
- Real shipping cost calculation or a threshold rule: note is informational only
- Any admin setting for the note: text managed through Snippets only
- Cart, checkout, emails and documents: product detail page only
- Buy boxes on category, landing or other CMS layouts: product detail page only
- The Italian text: arrives when Italian is added to the shop

## 3. Actors & Sales-Channel Scope

| Actor | Where | Notes |
| --- | --- | --- |
| Guest | Storefront | sees the note on product detail pages |
| Registered customer | Storefront | sees the note, any customer group |
| Merchant admin | Admin | changes or empties the text per language through Snippets |

**Sales channels:** all storefront sales channels, same note everywhere
**Languages / currencies / countries:** English (en-GB snippet set) and German (de-DE snippet set); the note names 50 EUR in every currency

## 4. Domain Impact

| Concept | Change | Why |
| --- | --- | --- |
| Product detail page | gains a fixed note under the price | FR-1, FR-2 |
| Snippet (en-GB, de-DE) | gains the note text, merchant-editable | FR-4, FR-5 |
| Shipping costs | unchanged | BR-1 |

**New concepts:** Free shipping note: a fixed informational text under the product price, identical for every product and sales channel.

## 5. Functional Requirements

- **FR-1** The storefront shows the free shipping note directly under the price in every buy box on every product detail page, whatever product page layout is assigned.
- **FR-2** The storefront shows the same note for every product and every variant, in every sales channel.
- **FR-3** The storefront shows the note also for products that are out of stock or cannot be bought.
- **FR-4** The note reads "Free shipping on orders over 50 EUR" in English and "Kostenloser Versand ab 50 EUR Bestellwert" in German.
- **FR-5** A merchant changes the note text per language through the stock Snippets management, and the storefront shows the changed text.
- **FR-6** The storefront shows no note in a language whose note text the merchant has emptied, and shows no replacement text there.
- **FR-9** The storefront shows no note in a language added without its own note text, until the merchant enters that language's text.
- **FR-7** The storefront does not show the note in the cart, the checkout, emails or documents.
- **FR-8** The storefront does not show the note in buy boxes placed on category pages, landing pages or other non-product CMS layouts.

## 6. Business Rules & Edge Cases

- **BR-1** The note is informational only → shipping costs are calculated exactly as before.
- **BR-2** Products flagged as free shipping keep the stock "free shipping" hint and also show the note, since the note is identical for all products.
- **BR-3** The note always names 50 EUR, whatever currency the sales channel uses.

**Edge cases**
- Product out of stock or not purchasable: note still shown (FR-3).
- Text emptied in one language: note absent in that language only (FR-6).
- A language added later without its own note text: no note, no other language's text (FR-9).
- Several buy boxes on one product detail page: each shows the note (FR-1).

**Error behaviour visible to the actor**
- None: the note is static text; when no text exists for the language, nothing is shown.

## 7. Acceptance Criteria

- **AC-1** [partly] (FR-1, FR-2, FR-4)
  - **Given** an English storefront and any product or variant
  - **When** a visitor opens its product detail page
  - **Then** "Free shipping on orders over 50 EUR" appears directly under the price
- **AC-2** [partly] (FR-4)
  - **Given** a German storefront
  - **When** a visitor opens any product detail page
  - **Then** "Kostenloser Versand ab 50 EUR Bestellwert" appears directly under the price
- **AC-3** [done] (FR-1)
  - **Given** a product assigned a merchant-built product page layout
  - **When** a visitor opens its product detail page
  - **Then** the note appears under the price
- **AC-4** [done] (FR-3)
  - **Given** a product that is out of stock or not purchasable
  - **When** a visitor opens its product detail page
  - **Then** the note appears under the price
- **AC-5** [partly] (FR-5)
  - **Given** the merchant changed the English note text in Snippets
  - **When** a visitor opens a product detail page in English
  - **Then** the changed text appears under the price
- **AC-6** [partly] (FR-6)
  - **Given** the merchant emptied the German note text
  - **When** a visitor opens a product detail page in German
  - **Then** no note and no replacement text appear, and the English page still shows its note
- **AC-7** [partly] (FR-7, BR-1)
  - **Given** a product in the cart
  - **When** the visitor views the cart, the checkout, the order email or an order document
  - **Then** no note appears and shipping costs are unchanged
- **AC-8** [partly] (FR-8)
  - **Given** a buy box placed on a category or landing page layout
  - **When** a visitor opens that page
  - **Then** no note appears in the buy box
- **AC-9** [done] (BR-2)
  - **Given** a product flagged as free shipping
  - **When** a visitor opens its product detail page
  - **Then** both the stock free shipping hint and the note appear
- **AC-10** [partly] (FR-9)
  - **Given** a storefront language added without its own note text
  - **When** a visitor opens a product detail page in that language
  - **Then** no note and no English or German text appear under the price
- **AC-11** [done] (FR-1)
  - **Given** a product page layout holding more than one buy box
  - **When** a visitor opens the product detail page
  - **Then** the note appears under the price in every buy box

## 8. Data & Integrations

| Data | Source of truth | Direction | Business expectation |
| --- | --- | --- | --- |
| Note text per language | Shopware Snippets | Admin → Storefront | merchant edit shown on the storefront |

**Existing data:** none
**Personal data / compliance:** none

## 9. OOTB / Extend / Custom Assessment (preliminary)

_Preliminary signal, not a decision. Estimates the most likely delivery path per requirement, to surface complexity early. The binding classification is made in the tech spec (`sw-design-solution`)._

| FR | Customer ask | Estimate | Why | Source |
| --- | --- | --- | --- | --- |
| FR-1, FR-2, FR-3 | Fixed note under the price in every buy box on every product page | Custom | stock shows a free shipping hint only for products flagged as free shipping, never a fixed note for all | sw-product-manager: not-stock (Shopware 6.7.17.1, vendor buy-widget templates, platform/func/catalogues/products.md:32) |
| FR-4, FR-5 | Translated, merchant-editable text | OOTB | stock Snippets manage per-language text in the BASE en-GB and de-DE sets | sw-product-manager: confirmed-stock (platform/func/settings/snippets.md:1-49) |
| FR-6, FR-9 | Emptied or missing text hides the note, no replacement | Custom | stock replaces a missing text with another language's text | sw-product-manager: partial (platform/dev/6.7/concepts/framework/translations/fallback-language-selection.md:1-76) |
| FR-7 | Not in cart, checkout, emails, documents | Custom | follows from where the new note is shown | sw-product-manager: not-stock |
| FR-8 | Not in buy boxes on other layouts | Custom | stock buy boxes can be placed on category, landing and shop page layouts | sw-product-manager: confirmed-stock buy box placement (Shopware 6.7.17.1 vendor gallery-buybox block) |

## 10. Early Tech Decisions / Limitations

- `[constraint]` Note text is managed only through stock Snippets, with no admin configuration, set by brief SDD-1, 2026-12-23
- `[constraint]` unverified: whether emptying a snippet in the Administration stores an empty text or removes it; affects FR-6 (both cases show no note per FR-6 and FR-9), sw-product-manager, 2026-12-23

## 11. Open Questions

None.

## 12. Clarification Log

| # | Topic | Decision | Date |
| --- | --- | --- | --- |
| C-1 | Products flagged free shipping | Note shown alongside the stock hint, per brief "same for all products" | 2026-12-23 |
| C-2 | Custom product page layouts | Note shown on every product detail page, per brief "all product pages" | 2026-12-23 |
| C-3 | Language without note text | No note until the merchant enters that language's text, no stock fallback | 2026-12-23 |
| C-4 | Several buy boxes on a product page | Note shown in every buy box on the product detail page | 2026-12-23 |

## 13. Confidence Breakdown

| Dimension | Weight | Score | Points |
| --- | --- | --- | --- |
| Scope & boundaries | 20 | 100 | 20.0 |
| Domain impact | 15 | 100 | 15.0 |
| Functional coverage | 25 | 100 | 25.0 |
| Acceptance criteria | 20 | 100 | 20.0 |
| Edge cases & rules | 10 | 100 | 10.0 |
| Consistency resolved | 10 | 100 | 10.0 |
| **Total** | **100** | | **100%** |

**Weakest dimension:** none: every rule traces to the brief or a logged answer, and no open question remains.
