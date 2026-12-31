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

**Shopware:** `shopware/core` 6.7.17.1 (locked version in `composer.lock`), KB `platform/dev/6.7`, guidelines `guidelines/6.7`.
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
| Keep the key `sddShopFreeShippingNote.note` in `src/Resources/snippet/sdd-shop-free-shipping-note.en.json` and `.de.json` with empty string values. Stock Snippets can still list and edit the key after both rows are cleared. | Snippet file loader and stock Snippets detail page | One plugin data migration in `src/Migration/` seeds the two FR-4 texts into stock rows for all existing exact en-GB and de-DE sets. No schema change. | Use a single atomic insert-select with a no-op on duplicate (set ID, key). Preserve every existing row, including blank values. Supply a binary UUID, set ID, key, text, author and creation timestamp. Shopware tracks the migration. Never reseed on reads, cache rebuild, activation or ordinary updates. Sets added later start without a note until edited. | `SnippetService.php:348–359,493–501,578–588`, `Migration1536232750Snippet.php:20–35`, `CustomFieldSubscriber.php:100–117`, `PluginLifecycleService.php:161,321,639–645`. No official doc coverage for the combined seed and clear lifecycle. |
| Resolve only the active set's row for this key using DBAL with the binary set ID from `Translator::getSnippetSetId()`. Missing set, missing row or trimmed blank value returns null. Twig function `sdd_shop_free_shipping_note()` renders escaped text only for a non-null result. | Existing planned Twig extension and resolver in `services.yaml` | Read stock rows by set ID and key. No ISO query or file/catalogue lookup during render. | Tag even a missing-row result for a known set so re-entry invalidates the cached absence. Keep any memoization request-local. | `SnippetService.php:285`, `Translator.php:177,262–289`, `RequestTransformer.php:204`. The built-in system gives priority to “database translations” (KB `platform/dev/6.7/concepts/framework/translations/built-in-translation-system.md:67`). |
| Tag PDP responses using `CacheTagCollector::addTag(Translator::tag($setId))`. Use stock invalidation on inserts/updates. On `EntityDeleteEvent`, inspect snippet IDs, query their set IDs before deletion filtered to the note key, then use `addSuccess` to invalidate the deduplicated translator tags through `CacheInvalidator`. Support batch deletion and skip unrelated rows. | DAL pre-delete event subscriber in `services.yaml` | none | Stock post-write lookup cannot recover a deleted row's set. Keep the normal delayed invalidation policy. | `Framework/Adapter/Cache/CacheInvalidationSubscriber.php:128–143,217–227,942–962,1068`, `EntityDeleteEvent.php:78`. Confirmed listener registration with `debug:event-dispatcher`. No official doc coverage for snippet delete invalidation. |
| FR-7, BR-1: nothing built for cart, checkout, mail, documents; no cart or shipping code touched | none | none | none | buy-widget is included only at `cms-element-buy-box.html.twig:16` and `CmsController.php:223`. No official doc coverage |

**Alternatives**
- Placement: overriding `buy-widget-price.html.twig` rejected, that template is marked deprecated with blocks moving (`buy-widget-price.html.twig:172`); a new CMS element rejected, the merchant would have to place it, which fails AC-3.
- PDP gate: a route or `controllerName` check rejected, it also matches ajax and quickview contexts.
- Text resolution: stock `'sddShopFreeShippingNote.note'|trans` plus an empty/key check rejected, because `SnippetFileCollection.php:19,138-155` loads `de-DE` for `de-AT`/`de-CH` and `en-GB` for `en-US`, so a dialect language added without its own text would show German or English and violate FR-9. Only the strict resolver meets the PRD, so this is not a user choice.

- A packaged nonempty default makes an untouched set and a cleared set indistinguishable after DELETE. A separate suppression table would require additional state and still needs a way to clear an untouched file default through stock Snippets. Editable seeded rows give even an untouched default a row that stock Snippets can delete.

**Verified assumptions:** On 6.7.17.1 the reported Admin save issued DELETE 204 and the row subsequently returned 404. The save branches in `sw-settings-snippet-detail/index.js:249–273` delete an existing row when the value equals its origin. An installed-code probe of `SnippetService::flatten` retained the empty key with empty origin and `hasFileValue=true`. A DBAL transaction inserted disposable rows into the installed English and German sets, repeated the insert without duplication, deleted German and found only English, then rolled back. The warmed storefront and Administration flow remain implementation acceptance tests.

**Installation scope:** The first release targets fresh installations. Its one-time seed supplies the English and German defaults.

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
- Group 1: AC-1 (template extension, gate, empty file keys, one-time bilingual seed, resolver; every other AC builds on these files).
- Group 2 (after Group 1, parallel): AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11 (AC-6 owns delete invalidation; isolate mutable snippet-set fixtures per test).

- **AC-1** [partly] (FR-1, FR-2, FR-4)
  - **Depends on:** none
  - **Decision:** template extension of block `buy_widget_price` with the `pageType` gate, seeded English row, strict resolver.
  - **Implementation plan (TDD order):**
    1. Failing integration test: PDP HTML for a simple product and a variant on an en-GB domain lacks the note right after `.product-detail-price-container`.
    2. Failing unit test for `FreeShippingNoteResolver` (en-GB set, seeded row returned).
    3. Add empty snippet keys and the shared en-GB/de-DE data migration, resolver, Twig extension (`services.yaml`), template; rerun to green.
    4. Write and run the Playwright scenario.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc1ReturnsSeededEnglishText`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc1EnglishNoteUnderPriceForProductAndVariant`, `#[Group('SDD-1-AC1')]`; edge: variant with own or advanced price, logged-in customer in another group, second sales channel.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-1: English note under the price for product and variant", `{ tag: ['@SDD-1', '@AC-1'] }`.

- **AC-2** [partly] (FR-4)
  - **Depends on:** AC-1
  - **Decision:** seeded de-DE row; fixed text, no currency formatting (BR-3).
  - **Implementation plan (TDD order):**
    1. Failing integration test on a de-DE domain, including a non-EUR currency.
    2. Verify the shared migration stores the exact German default and preserves a pre-existing merchant value.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc2GermanNoteUnderPrice`, `#[Group('SDD-1-AC2')]`; English text absent.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-2: German note under the price", `{ tag: ['@SDD-1', '@AC-2'] }`.

- **AC-3** [done] (FR-1)
  - **Depends on:** AC-1
  - **Decision:** stock CMS PDP render path; no extra code.
  - **Implementation plan (TDD order):**
    1. Integration test: product with its own `cmsPageId` (`product_detail` layout with a buy-box slot) created through the repository shows the note; layout without a buy box shows no note and no error.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc3NoteOnMerchantProductLayout`, `#[Group('SDD-1-AC3')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-3: note on a merchant-built product layout", `{ tag: ['@SDD-1', '@AC-3'] }`; layout payload built through `AdminApiContext` (no ATS helper for buy-box slots).

- **AC-4** [done] (FR-3)
  - **Depends on:** AC-1
  - **Decision:** note sits outside the buy-form condition (block `buy_widget_price`).
  - **Implementation plan (TDD order):**
    1. Integration test with data provider: stock 0 plus closeout, min purchase above stock, release date in the future.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc4NoteOnOutOfStockOrNotPurchasable`, `#[Group('SDD-1-AC4')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-4: note on an out-of-stock product", `{ tag: ['@SDD-1', '@AC-4'] }`.

- **AC-5** [partly] (FR-5)
  - **Depends on:** AC-1
  - **Decision:** resolver prefers the set's `snippet` row; stock tag invalidation.
  - **Implementation plan (TDD order):**
    1. Failing unit test: resolver returns the DB value for the en-GB set.
    2. Integration test edits the seeded `snippet` row with a unique value (unicode and HTML characters, escaped on output), runs the delayed cache invalidation, asserts the new text; de-DE unchanged.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc5PrefersDatabaseValue`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc5ChangedEnglishSnippetShown`, `#[Group('SDD-1-AC5')]`. Runtime behaviour proven here: HTTP cache invalidation after a snippet save, with the delayed run triggered.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-5: changed English text from Admin Snippets shown", `{ tag: ['@SDD-1', '@AC-5'] }`; snippet edit through the Administration UI, cleanup through the Admin API.

- **AC-6** [partly] (FR-6)
  - **Depends on:** AC-1
  - **Decision:** An absent German row suppresses the wrapper and all fallback text. The empty file key keeps the text editable after deletion.
  - **Implementation plan (TDD order):**
    1. Capture the reported failure first. Warm both PDPs with the untouched seeded texts, clear German in stock Snippets, save, and observe DELETE 204 followed by GET 404 for the same row. The former design shows the packaged German text again.
    2. Use the seed and resolver delivered by AC-1. Add the AC-6 pre-delete subscriber. Exercise both clearing the untouched default and clearing a previously edited value. Process the normal delayed invalidations between requests with HTTP caching enabled. Never flush the entire cache as part of the assertion.
    3. Reload the same PDP URLs. Assert zero note wrappers in German and no old value, default, raw key or English replacement under the price. Assert the exact English note is still present. Re-enter German through Snippets, save, process invalidations and assert the new value appears on the previously cached empty page.
  - **Tests:**
    - Unit: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc6MissingOrBlankRowReturnsNull` covers missing, empty and whitespace-only rows with `#[Group('SDD-1-AC6')]`.
    - Integration: `tests/Integration/Migration/FreeShippingNoteSeedTest.php::testAc6UpdateDoesNotReseedClearedText` checks fresh defaults, preservation of existing overrides, exclusion of other locales and a normal update after clear. `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc6EmptiedGermanSnippetHidesNote` exercises warmed PDPs, DAL deletion, re-entry and set isolation. Both carry `#[Group('SDD-1-AC6')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts`, “AC-6: clear and re-enter German in stock Snippets”, `{ tag: ['@SDD-1', '@AC-6'] }`. Drive the UI and assert the network and storefront outcomes above. Use isolated sets/domains with seeded starting values and clean up in teardown.

- **AC-7** [partly] (FR-7, BR-1)
  - **Depends on:** AC-1
  - **Decision:** nothing built; guard test with a negative control.
  - **Implementation plan (TDD order):**
    1. Integration test: offcanvas cart, `/checkout/cart`, `/checkout/confirm`, order confirmation mail render and invoice HTML contain no note; shipping total equals a baseline, also for a `shippingFree` product.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc7NoNoteInCartCheckoutMailDocument` and `::testAc7ShippingCostsUnchanged`, `#[Group('SDD-1-AC7')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-7: no note in cart, checkout and order mail", `{ tag: ['@SDD-1', '@AC-7'] }`; mail through `MailpitApiContext`.

- **AC-8** [partly] (FR-8)
  - **Depends on:** AC-1
  - **Decision:** `pageType == 'product_detail'` gate.
  - **Implementation plan (TDD order):**
    1. Failing integration test: buy box on a category (`product_list`) and a landing page layout shows no note; also the `CmsController::switchBuyBoxVariant` ajax response.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout`, `#[Group('SDD-1-AC8')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-8: no note in a category buy box", `{ tag: ['@SDD-1', '@AC-8'] }`; landing page and layout created through `AdminApiContext`.

- **AC-9** [done] (BR-2)
  - **Depends on:** AC-1
  - **Decision:** stock hint `component/delivery-information.html.twig:13` untouched; note added independently.
  - **Implementation plan (TDD order):**
    1. Integration test: `shippingFree: true` product shows both the stock hint and the note.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc9ShippingFreeProductShowsHintAndNote`, `#[Group('SDD-1-AC9')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-9: stock hint and note on a free shipping product", `{ tag: ['@SDD-1', '@AC-9'] }`.

- **AC-10** [partly] (FR-9)
  - **Depends on:** AC-1
  - **Decision:** strict resolver: no own row returns `null` for every set.
  - **Implementation plan (TDD order):**
    1. Failing unit test: `nl-NL` set and `de-AT` set without rows return `null`.
    2. Integration test: new language, snippet set and domain created through repositories; no note, no raw key, no English or German text.
  - **Tests:**
    - Unit/integration: `tests/Unit/Snippet/FreeShippingNoteResolverTest.php::testAc10OtherSetWithoutRowReturnsNull`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc10NewLanguageWithoutTextShowsNothing`, `#[Group('SDD-1-AC10')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-10: no note in a language without its own text", `{ tag: ['@SDD-1', '@AC-10'] }`; language and snippet set through the Admin API, with cleanup.

- **AC-11** [done] (FR-1)
  - **Depends on:** AC-1
  - **Decision:** one buy-widget include per buy-box element, each extended.
  - **Implementation plan (TDD order):**
    1. Integration test: `product_detail` layout with two buy-box slots; note count equals 2.
  - **Tests:**
    - Unit/integration: `tests/Integration/Storefront/FreeShippingNoteRenderTest.php::testAc11NoteInEveryBuyBox`, `#[Group('SDD-1-AC11')]`.
    - e2e: `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts` "AC-11: note in every buy box", `{ tag: ['@SDD-1', '@AC-11'] }`; variant switch keeps the note (full page reload on a PDP).

## 4. Toolchain Conformance

- `services.yaml`, not `services.xml`.
- Snippet files named `<domain>.<locale>.json` with country-agnostic locales (`en`, `de`); run `bin/console translation:lint-filenames` and `bin/console translation:validate` (unchecked commands: confirm they exist on 6.7.17.1 at first use).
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
| D-4 | Snippets | empty file keys and seeded stock en-GB/de-DE rows, key `sddShopFreeShippingNote.note` | 2026-12-23 | [architect] [decision] |
| D-5 | Text resolution | strict resolver plus Twig function; stock `\|trans` rejected for FR-9 dialect fallback | 2026-12-23 | [architect] [decision] |
| D-6 | Cache | stock `translator-<setId>` tag invalidation, delayed run accepted (assumed) | 2026-12-23 | [architect] |
| D-7 | ADRs | no project-wide candidate; naming already covered by an accepted ADR | 2026-12-23 | [architect] |
| D-8 | Resolver internals (Q-1: A) | verified in this pass: set id via `Translator::getSnippetSetId()`, row via DBAL query shaped like `SnippetService`, cache tag via `CacheTagCollector::addTag(Translator::tag())`; supersedes the unverified mark on decision 5 (user, 2026-12-23) | 2026-12-23 | [decision] |
| D-9 | Administration clearing | Live DELETE 204 and subsequent GET 404 supersede the earlier empty-row assumption. Use blank file origins, one-time DB defaults, exact-set resolution and successful-delete invalidation. | 2026-12-23 | [implementation] [architect] [decision] |
| D-10 | Proposed ADRs | user accepted any proposed ADR; none exists for this spec, nothing to change (user, 2026-12-23) | 2026-12-23 | [decision] |
| D-11 | Upgrade scope (Q-3) | The file-based design was never released or installed. Implement the fresh-install seed only (user, 2026-12-23). | 2026-12-23 | [decision] |

## 6. Open Questions

None.

## 7. Readiness

| # | Criterion | Met |
| --- | --- | --- |
| C-1 | Every §2 decision has an extension point and a `Verified by` citation | yes |
| C-2 | Domain model changes scoped: entities/fields/migrations named, or "none" | yes |
| C-3 | Architecture & stack decisions vetted against the installed version, or marked no impact: any `(unverified: …)` decision fails this | yes |
| C-4 | Every AC in §3 has an implementation plan and tests at the right level, every marker carries `<id>`, plugin header filled, and for a new plugin §3 *Plugin bootstrap* complete | yes |
| C-5 | §6 empty, every user choice settled (*Choice audit*), and no ADR `proposed` / `rejected` | yes |

Confidence = criteria met / 5, as a percentage. **Ready for implementation** at 5/5. Otherwise **In progress**.
