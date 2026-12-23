# TECH-SPEC-SDD-1: Free shipping note on the product page

| | |
| --- | --- |
| **ID** | SDD-1 |
| **Status** | Ready for implementation |
| **Confidence** | 100% |
| **Created** | 2026-12-23 |
| **Updated** | 2026-12-23 |
| **Source PRD** | specs/SDD-1-free-shipping-note.md |
| **Supersedes** | none |

**Shopware:** `shopware/core` 6.7.17.1 (`composer.lock`; `vendor/shopware/core/composer.json` carries `v6.7.17.1`), KB `platform/dev/6.7`, guidelines `guidelines/6.7`.
**PHP runtime:** `compose.yaml` defines no PHP service (only `database`, `opensearch`; mailpit in `compose.override.yaml`), so `bin/console` and PHPUnit run on the host (PHP 8.4.1).
**Plugin:** new, `custom/plugins/SddShopFreeShippingNote`, namespace `SddShop\FreeShippingNote\`, per the accepted ADR `docs/project-wiki/adr/2026-12-22-extension-naming-and-location.md`.

## 1. Source PRD Summary

Every product detail page shows a fixed, snippet-managed free shipping note directly under the price, in every buy box, and nowhere else; no fallback text when a language has none.

**FR / AC coverage**

| FR | AC(s) | One-line restatement |
| --- | --- | --- |
| FR-1 | AC-1, AC-3, AC-11 | note under the price in every buy box on every product detail page, any layout |
| FR-2 | AC-1 | same note for every product, variant and sales channel |
| FR-3 | AC-4 | note also for out-of-stock or non-purchasable products |
| FR-4 | AC-1, AC-2 | English and German texts |
| FR-5 | AC-5 | merchant edits per language through Snippets |
| FR-6 | AC-6 | emptied text shows no note, no replacement |
| FR-7 | AC-7 | not in cart, checkout, emails, documents |
| FR-8 | AC-8 | not in buy boxes on category, landing or other CMS layouts |
| FR-9 | AC-10 | language without its own text shows no note |
| BR-1 | AC-7 | shipping costs unchanged |
| BR-2 | AC-9 | stock free shipping hint and note both shown |
| BR-3 | AC-2 | note always names 50 EUR (fixed text, no currency formatting) |

## 2. Architectural Decisions

_Source: `sw-shopware-architect`'s report, verified in-agent per its evidence rules (live call site + docs quote); the skill spot-checked decisions 2 and 5 before landing here._

| Decision | Extension point | Data model & migrations | Trade-offs | Verified by |
| --- | --- | --- | --- | --- |
| Plugin template `src/Resources/views/storefront/component/buy-widget/buy-widget.html.twig` extends `@Storefront/storefront/component/buy-widget/buy-widget.html.twig` and appends the note after `{{ parent() }}` in block `buy_widget_price` | Twig `sw_extends`, block `buy_widget_price` | none | template blocks are template API; removals are deprecated first [rule: platform/guidelines/6.7/architecture-guidelines.md#public-api-and-annotations]. No availability condition wraps the block, so FR-3 holds | `vendor/shopware/storefront/Resources/views/storefront/component/buy-widget/buy-widget.html.twig:151-155`; per official docs: "To append instead of replace, render `{{ parent() }}` inside the block." (`platform/dev/6.7/guides/plugins/plugins/storefront/templates/customize-templates.md:20-39`) |
| Note rendered only when `pageType == 'product_detail'` | Twig variable `pageType` set by the buy-box element | none | `pageType` is not documented; the ajax re-render on non-PDP layouts passes no `pageType`, so it also shows no note there (FR-8); on a PDP the variant switch reloads the full page | `element/cms-element-buy-box.html.twig:16-22` (`pageType: cmsPage.type`); `Controller/CmsController.php:223-228` (no `pageType`); `variant-switch.plugin.js:97-105`; `configurator.html.twig:3` uses the same comparison. No official doc coverage |
| Every PDP, default or merchant-built, renders through a `product_detail` CMS layout and one buy-widget include per buy-box element | stock CMS PDP (`page/content/product-detail.html.twig`) | none | none: single render path | `ProductController.php:71`; `ProductSubscriber.php:238-255`; per official docs: "If `cmsPageId` is `null`, it assigns the value of `core.cms.default_product_cms_page`" (`platform/dev/6.7/resources/references/adr/2022-04-06-add-default-cms-layouts-to-products-and-categories.md:14-43`) |
| Plugin snippet files `src/Resources/snippet/sdd-shop-free-shipping-note.en-GB.json` and `.de-DE.json`, key `sddShopFreeShippingNote.note`, region locales only (no agnostic `en`/`de` file) | storefront snippet file loader | none (merchant overrides land in the stock `snippet` table) | key name is a feature choice, no project convention exists | `SnippetFileLoader.php:153`; per official docs: "File name `<domain>.<locale>.json` ... the extension name in kebab-case is recommended." (`platform/dev/6.7/guides/plugins/plugins/storefront/styling/add-translations.md:1-73`) |
| Strict text resolution: Twig function `sdd_shop_free_shipping_note()` from `SddShop\FreeShippingNote\Twig\FreeShippingNoteExtension`, backed by `SddShop\FreeShippingNote\Snippet\FreeShippingNoteResolver`, returns the trimmed text only when the current snippet set has its own `snippet` row for the key or the set's ISO is exactly `en-GB`/`de-DE`; returns `null` for an empty value or any other case; the template renders nothing on `null`. Resolver inputs: set id from `Translator::getSnippetSetId()` (reads request attribute `sw-snippet-set-id`); own row by DBAL `Connection` query on `snippet` filtered by `snippet_set_id` and `translation_key`; set ISO by DBAL query `SELECT iso FROM snippet_set WHERE id = :snippetSetId`; result memoized per set id for the request. HTTP cache tagged with `CacheTagCollector::addTag(Translator::tag($setId))`. Services `Translator`, `CacheTagCollector` and `Doctrine\DBAL\Connection` injected by id in `services.yaml` | Twig extension service (`twig.extension` tag), `services.yaml` | none | needs PHP and tests; stock `\|trans` was rejected (see Alternatives) | `Translator.php:186-191` (walk stops at first catalogue holding the key, so an emptied DB value returns `''`); `SnippetDefinition.php:61` (empty value allowed); `SnippetService.php:158-161` (DB overrides files); set id: `Translator.php:262-289` with live caller `Content/Mail/Service/MailService.php:122`, attribute set at `storefront/Framework/Routing/RequestTransformer.php:204`; row query same shape as `SnippetService.php:285`; ISO query `SnippetService.php:384`; cache tag `Translator.php:177` (`$this->cacheTagCollector->addTag(self::tag($this->snippetSetId))`), `CacheTagCollector.php:60`; both services registered (throwaway `bin/console debug:container` check, 2026-12-23, nothing left behind). Per official docs: "Loading priority: (1) database translations, (2) country-specific patch files" (`platform/dev/6.7/concepts/framework/translations/built-in-translation-system.md:67`). Runtime context (request attribute present on the PDP render) proven by the AC-1, AC-5, AC-6 and AC-10 tests |
| AC-5: snippet save invalidates the cached page through the stock `translator-<setId>` tag, delayed by default | stock `CacheInvalidationSubscriber` | none | change appears after the delayed invalidation run; a "reset to file value" deletes the row and the cached page keeps the old text until expiry | `Translator.php:177`; `CacheInvalidationSubscriber.php:128-143`; core `shopware.yaml:738` (`delay_enabled: true`). No official doc coverage |
| FR-7, BR-1: nothing built for cart, checkout, mail, documents; no cart or shipping code touched | none | none | none | buy-widget is included only at `cms-element-buy-box.html.twig:16` and `CmsController.php:223`. No official doc coverage |

**Alternatives**
- Placement: overriding `buy-widget-price.html.twig` rejected, that template is marked deprecated with blocks moving (`buy-widget-price.html.twig:172`); a new CMS element rejected, the merchant would have to place it, which fails AC-3.
- PDP gate: a route or `controllerName` check rejected, it also matches ajax and quickview contexts.
- Text resolution: stock `'sddShopFreeShippingNote.note'|trans` plus an empty/key check rejected, because `SnippetFileCollection.php:19,138-155` loads `de-DE` for `de-AT`/`de-CH` and `en-GB` for `en-US`, so a dialect language added without its own text would show German or English and violate FR-9. Only the strict resolver meets the PRD, so this is not a user choice.

- Cache timing: forcing immediate invalidation with a plugin subscriber rejected; the PRD sets no timing, and it would diverge from the stock delayed invalidation every snippet save follows.

**Verified assumptions:** decisions 1 to 7, by live call site plus doc quote or explicit "no official doc coverage"; the only `[project]` rule is the naming ADR. Administration clearing: a cleared field (value `''`, not `null`) differs from the origin and is saved as an empty `snippet` row (`sw-settings-snippet-detail/index.js:254-268`); only `null` or the explicit reset action (`onResetSnippet`, `index.js:425-437`, then delete at `:250`) removes the row and brings back the file text. Emptying therefore stores `''`, which the resolver turns into `null` (FR-6); a reset is not an emptying.
**Unverified / at risk:** none. The exact value the text field emits on clear is UI runtime behaviour, proven by the AC-6 e2e test.

## 3. Per-AC Implementation Plan

One block per acceptance criterion in the source PRD, same `AC-n` numbering. Every AC runs failing test first, then its acceptance test right after.

**Plugin bootstrap:**

| Item | Value |
| --- | --- |
| Folder / technical name | `custom/plugins/SddShopFreeShippingNote`, technical name `SddShopFreeShippingNote` |
| Composer package, version, `shopware/core` constraint | `sdd-shop/free-shipping-note`, `1.0.0`, `shopware/core: ~6.7.17` (lower bound at the installed version; no older release was checked) |
| Namespace / plugin class | `SddShop\FreeShippingNote\`, `src/SddShopFreeShippingNote.php` |
| Label and description, per language | en-GB label "Free shipping note", description "Shows a fixed free shipping note directly under the price in every buy box on every product detail page. The text is managed per language through the stock Snippets module." ; de-DE label "Hinweis kostenloser Versand", description "Zeigt einen festen Hinweis zum kostenlosen Versand direkt unter dem Preis in jeder Kaufbox jeder Produktdetailseite. Der Text wird je Sprache über die Textbausteine gepflegt." (implementer checks the 150 to 185 character range and adjusts) |
| Package metadata | licence `MIT`, author `SDD Test Shop S.r.l.`, `extra.manufacturerLink` and `extra.supportLink` `https://sdd-test-shop.example/` for en-GB and de-DE, icon `src/Resources/config/plugin.png` (112x112) |
| Files to create | `composer.json`, `src/SddShopFreeShippingNote.php`, `src/Resources/config/services.yaml`, `src/Resources/config/plugin.png`, `phpunit.xml.dist`, `tests/TestBootstrap.php`, `tests/Unit/`, `tests/Integration/`, `tests/acceptance/tests/SddShopFreeShippingNote/` (project acceptance suite). No Jest config: no Jest tests planned |
| Test setup | `KERNEL_CLASS=Shopware\Core\Kernel`, `APP_ENV=test`, suites `unit` (`tests/Unit`) and `integration` (`tests/Integration`), `tests/TestBootstrap.php` uses `TestBootstrapper` with `addCallingPlugin()` and `addActivePlugins('SddShopFreeShippingNote')`, test namespace `SddShop\FreeShippingNote\Tests\`; confirm against `guidelines/6.7/be-qa-guidelines.md` section *plugin test setup* at bootstrap |
| Commands, in order, and where they run | on the host, project root: `composer require sdd-shop/free-shipping-note:@dev` (path repository `custom/plugins/*`), `bin/console plugin:refresh`, `bin/console plugin:install --activate SddShopFreeShippingNote`, `bin/console cache:clear`, `vendor/bin/phpunit -c custom/plugins/SddShopFreeShippingNote/phpunit.xml.dist --list-tests` |
| Expected result | plugin installed and active; the test bootstrap loads without an error; an empty test list is fine |

**Parallel groups:**
- Group 1: AC-1 (template extension, gate, snippet files, resolver; every other AC builds on these files).
- Group 2 (after Group 1, parallel): AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11 (tests plus resolver branches only, no shared new file beyond Group 1's).

- **AC-1** (FR-1, FR-2, FR-4)
  - **Depends on:** none
  - **Decision:** template extension of block `buy_widget_price` with the `pageType` gate, en-GB snippet file, strict resolver.
  - **Implementation plan (TDD order):**
    1. Failing integration test: PDP HTML for a simple product and a variant on an en-GB domain lacks the note right after `.product-detail-price-container`.
    2. Failing unit test for `FreeShippingNoteResolver` (en-GB set, file value returned).
    3. Add snippet files, resolver, Twig extension (`services.yaml`), template; rerun to green.
    4. Write and run the Playwright scenario.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc1ReturnsFileTextForEnGbSet`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc1EnglishNoteUnderPriceForProductAndVariant`, `#[Group('SDD-1-AC1')]`; edge: variant with own or advanced price, logged-in customer in another group, second sales channel.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-1: English note under the price for product and variant", `{ tag: ['@SDD-1', '@AC-1'] }`.

- **AC-2** (FR-4)
  - **Depends on:** AC-1
  - **Decision:** de-DE snippet file; fixed text, no currency formatting (BR-3).
  - **Implementation plan (TDD order):**
    1. Failing integration test on a de-DE domain, including a non-EUR currency.
    2. Fill the de-DE file; green.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc2GermanNoteUnderPrice`, `#[Group('SDD-1-AC2')]`; English text absent.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-2: German note under the price", `{ tag: ['@SDD-1', '@AC-2'] }`.

- **AC-3** (FR-1)
  - **Depends on:** AC-1
  - **Decision:** stock CMS PDP render path; no extra code.
  - **Implementation plan (TDD order):**
    1. Integration test: product with its own `cmsPageId` (`product_detail` layout with a buy-box slot) created through the repository shows the note; layout without a buy box shows no note and no error.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc3NoteOnMerchantProductLayout`, `#[Group('SDD-1-AC3')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-3: note on a merchant-built product layout", `{ tag: ['@SDD-1', '@AC-3'] }`; layout payload built through `AdminApiContext` (no ATS helper for buy-box slots).

- **AC-4** (FR-3)
  - **Depends on:** AC-1
  - **Decision:** note sits outside the buy-form condition (block `buy_widget_price`).
  - **Implementation plan (TDD order):**
    1. Integration test with data provider: stock 0 plus closeout, min purchase above stock, release date in the future.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc4NoteOnOutOfStockOrNotPurchasable`, `#[Group('SDD-1-AC4')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-4: note on an out-of-stock product", `{ tag: ['@SDD-1', '@AC-4'] }`.

- **AC-5** (FR-5)
  - **Depends on:** AC-1
  - **Decision:** resolver prefers the set's `snippet` row; stock tag invalidation.
  - **Implementation plan (TDD order):**
    1. Failing unit test: resolver returns the DB value for the en-GB set.
    2. Integration test writes a `snippet` row with a unique value (unicode and HTML characters, escaped on output), runs the delayed cache invalidation, asserts the new text; de-DE unchanged.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc5PrefersDatabaseValue`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc5ChangedEnglishSnippetShown`, `#[Group('SDD-1-AC5')]`. Runtime behaviour proven here: HTTP cache invalidation after a snippet save, with the delayed run triggered.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-5: changed English text from Admin Snippets shown", `{ tag: ['@SDD-1', '@AC-5'] }`; snippet edit through the Administration UI, cleanup through the Admin API.

- **AC-6** (FR-6)
  - **Depends on:** AC-1
  - **Decision:** resolver returns `null` for an empty or whitespace-only value; template renders no wrapper element.
  - **Implementation plan (TDD order):**
    1. Failing unit test: empty and whitespace-only DB value returns `null`.
    2. Integration test: de-DE row value `''` shows no note and no empty element; en-GB page still shows the note.
    3. e2e clears the German field in the Administration (override, clear, save), asserts an empty `snippet` row via the Admin API and no note on the German page. Runtime behaviour proven here: the cleared text field saves `''`, not a reset.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc6EmptyValueReturnsNull`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc6EmptiedGermanSnippetHidesNote`, `#[Group('SDD-1-AC6')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-6: emptied German text hides the note", `{ tag: ['@SDD-1', '@AC-6'] }`.

- **AC-7** (FR-7, BR-1)
  - **Depends on:** AC-1
  - **Decision:** nothing built; guard test with a negative control.
  - **Implementation plan (TDD order):**
    1. Integration test: offcanvas cart, `/checkout/cart`, `/checkout/confirm`, order confirmation mail render and invoice HTML contain no note; shipping total equals a baseline, also for a `shippingFree` product.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc7NoNoteInCartCheckoutMailDocument` and `::testAc7ShippingCostsUnchanged`, `#[Group('SDD-1-AC7')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-7: no note in cart, checkout and order mail", `{ tag: ['@SDD-1', '@AC-7'] }`; mail through `MailpitApiContext`.

- **AC-8** (FR-8)
  - **Depends on:** AC-1
  - **Decision:** `pageType == 'product_detail'` gate.
  - **Implementation plan (TDD order):**
    1. Failing integration test: buy box on a category (`product_list`) and a landing page layout shows no note; also the `CmsController::switchBuyBoxVariant` ajax response.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout`, `#[Group('SDD-1-AC8')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-8: no note in a category buy box", `{ tag: ['@SDD-1', '@AC-8'] }`; landing page and layout created through `AdminApiContext`.

- **AC-9** (BR-2)
  - **Depends on:** AC-1
  - **Decision:** stock hint `component/delivery-information.html.twig:13` untouched; note added independently.
  - **Implementation plan (TDD order):**
    1. Integration test: `shippingFree: true` product shows both the stock hint and the note.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc9ShippingFreeProductShowsHintAndNote`, `#[Group('SDD-1-AC9')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-9: stock hint and note on a free shipping product", `{ tag: ['@SDD-1', '@AC-9'] }`.

- **AC-10** (FR-9)
  - **Depends on:** AC-1
  - **Decision:** strict resolver: no own row and set ISO not `en-GB`/`de-DE` returns `null`.
  - **Implementation plan (TDD order):**
    1. Failing unit test: `nl-NL` set and `de-AT` set without rows return `null`.
    2. Integration test: new language, snippet set and domain created through repositories; no note, no raw key, no English or German text.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc10OtherSetWithoutRowReturnsNull`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc10NewLanguageWithoutTextShowsNothing`, `#[Group('SDD-1-AC10')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-10: no note in a language without its own text", `{ tag: ['@SDD-1', '@AC-10'] }`; language and snippet set through the Admin API, with cleanup.

- **AC-11** (FR-1)
  - **Depends on:** AC-1
  - **Decision:** one buy-widget include per buy-box element, each extended.
  - **Implementation plan (TDD order):**
    1. Integration test: `product_detail` layout with two buy-box slots; note count equals 2.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc11NoteInEveryBuyBox`, `#[Group('SDD-1-AC11')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-11: note in every buy box", `{ tag: ['@SDD-1', '@AC-11'] }`; variant switch keeps the note (full page reload on a PDP).

## 4. Toolchain Conformance

- `services.yaml`, not `services.xml`.
- Snippet files named `<domain>.<locale>.json` with region locales; run `bin/console translation:lint-filenames` and `bin/console translation:validate` (unchecked commands: confirm they exist on 6.7.17.1 at first use).
- Twig output of the note through stock escaping; no `|raw`.
- Cache tags only through `CacheTagCollector::addTag()`; never dispatch `AddCacheTagEvent` directly (PHPStan rule `core/DevOps/StaticAnalyze/PHPStan/Rules/NoAddCacheTagEventRule.php`).
- Twig extension and resolver shapes have no other checked preferred shape: `sw-implement-feature` runs its per-AC conformance check on first write.

**Gate:** the feature is not done until `shopware-cli extension validate --full --exclude sw-cli` reports zero errors for the plugin. This is what `sw-verify-feature` checks at the end.

## 5. Decision Log

| # | Topic | Decision | Date | Tag |
| --- | --- | --- | --- | --- |
| D-1 | Plugin naming | `SddShopFreeShippingNote`, `sdd-shop/free-shipping-note`, per accepted naming ADR | 2026-12-23 | [decision] |
| D-2 | Placement | append to block `buy_widget_price` of `buy-widget.html.twig` | 2026-12-23 | [architect] [decision] |
| D-3 | PDP gate | `pageType == 'product_detail'` | 2026-12-23 | [architect] [decision] |
| D-4 | Snippets | plugin files en-GB/de-DE, key `sddShopFreeShippingNote.note` | 2026-12-23 | [architect] [decision] |
| D-5 | Text resolution | strict resolver plus Twig function; stock `\|trans` rejected for FR-9 dialect fallback | 2026-12-23 | [architect] [decision] |
| D-6 | Cache | stock `translator-<setId>` tag invalidation, delayed run accepted (assumed) | 2026-12-23 | [architect] |
| D-7 | ADRs | no project-wide candidate; naming already covered by an accepted ADR | 2026-12-23 | [architect] |
| D-8 | Resolver internals (Q-1: A) | verified in this pass: set id via `Translator::getSnippetSetId()`, row and ISO via DBAL queries shaped like `SnippetService`, cache tag via `CacheTagCollector::addTag(Translator::tag())`; supersedes the unverified mark on decision 5 (user, 2026-12-23) | 2026-12-23 | [decision] |
| D-9 | Administration clearing (Q-2: A) | verified statically in this pass: clearing saves `''`, only the reset action deletes the row; AC-6 e2e proves the field's runtime value (user, 2026-12-23) | 2026-12-23 | [decision] |
| D-10 | Proposed ADRs | user accepted any proposed ADR; none exists for this spec, nothing to change (user, 2026-12-23) | 2026-12-23 | [decision] |

## 6. Open Questions

none

## 7. Readiness

| # | Criterion | Met |
| --- | --- | --- |
| C-1 | Every §2 decision has an extension point and a `Verified by` citation | yes |
| C-2 | Domain model changes scoped: entities/fields/migrations named, or "none" | yes |
| C-3 | Architecture & stack decisions vetted against the installed version, or marked no impact: any `(unverified: …)` decision fails this | yes |
| C-4 | Every AC in §3 has an implementation plan and tests at the right level, every marker carries `<id>`, plugin header filled, and for a new plugin §3 *Plugin bootstrap* complete | yes |
| C-5 | §6 empty, every user choice settled (*Choice audit*), and no ADR `proposed` / `rejected` | yes |

Confidence = criteria met / 5, as a percentage. **Ready for implementation** at 5/5. Otherwise **In progress**.
