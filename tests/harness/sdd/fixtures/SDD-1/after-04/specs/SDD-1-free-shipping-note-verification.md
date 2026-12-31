# VERIFICATION-SDD-1: Free shipping note on the product page

| | |
| --- | --- |
| **Overall verdict** | not fully verified |
| **Source spec** | specs/SDD-1-free-shipping-note-spec.md |
| **Run date** | 2026-12-23 |
| **Verifiers consulted** | tests, architecture, code-quality |

## 1. Per-AC Verdicts

One row per acceptance criterion in the union of the source spec and the source PRD. Both list AC-1 to AC-11, so there is no traceability gap. Paths are relative to `custom/plugins/SddShopFreeShippingNote` unless they start with `tests/acceptance`.

| AC | Verdict | Failing dimension(s) | Evidence | Note |
| --- | --- | --- | --- | --- |
| AC-1 | partly | architecture, code-quality | `testAc1EnglishNoteUnderPriceForProductAndVariant`, `testAc1ReturnsSeededEnglishText`, e2e AC-1 passed; `src/Twig/FreeShippingNoteExtension.php:26,32`; `src/Snippet/FreeShippingNoteResolver.php:32,51-54` | The Twig function reaches a DBAL query during render and the resolver type-hints the concrete `Translator` instead of `AbstractTranslator`; the resolver test sits in the unit suite but boots the kernel and uses the real database. |
| AC-2 | partly | code-quality | `testAc2GermanNoteUnderPrice`, e2e AC-2 passed; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php:524` (copy of `:98`); `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts:76-79` | Duplicated logic in test code: the sales channel helper differs only in currency and name, and the e2e test inlines `snippetLanguageIdFor()`. |
| AC-3 | pass | n/a | `testAc3NoteOnMerchantProductLayout`, e2e AC-3 passed | n/a |
| AC-4 | pass | n/a | `testAc4NoteOnOutOfStockOrNotPurchasable`, e2e AC-4 passed | One of its three data sets is flagged in section 3; the other two cover the AC. |
| AC-5 | partly | architecture, code-quality | `testAc5PrefersDatabaseValue`, `testAc5ChangedEnglishSnippetShown`, e2e AC-5 passed; `src/Snippet/FreeShippingNoteResolver.php:32,51-54`; `tests/Unit/Snippet/FreeShippingNoteResolverTest.php:151` | Same resolver violations and same test suite placement as AC-1. |
| AC-6 | partly | architecture, code-quality | `testAc6MissingOrBlankRowReturnsNull`, `testAc6EmptiedGermanSnippetHidesNote`, 5 subscriber tests, `testAc6UpdateDoesNotReseedClearedText`, e2e AC-6 passed (DELETE 204, then GET 404); `src/Snippet/FreeShippingNoteResolver.php:32,51-58`; `tests/Unit/Snippet/FreeShippingNoteResolverTest.php:180` | Same resolver violations and same test suite placement as AC-1; no defect in the delete subscriber or the migration. |
| AC-7 | partly | code-quality | `testAc7NoNoteInCartCheckoutMailDocument`, `testAc7ShippingCostsUnchanged`; e2e AC-7 failed with the current `tests/acceptance/.env`, passed with `MAILPIT_BASE_URL` set; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php:679-688,916,959` | The test adds and removes a listener on the shared `event_dispatcher`, which the guideline forbids, and the cart-building block is duplicated. |
| AC-8 | partly | code-quality | `testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout`, e2e AC-8 passed; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php:895` (same as `:613`); `tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts:322,393` | Duplicated logic in test code: `countPriceContainers()` repeats `countByXPath()`, and the e2e create-and-cleanup closure is repeated in AC-10. |
| AC-9 | pass | n/a | `testAc9ShippingFreeProductShowsHintAndNote`, e2e AC-9 passed | n/a |
| AC-10 | partly | architecture, code-quality | `testAc10OtherSetWithoutRowReturnsNull`, `testAc10NewLanguageWithoutTextShowsNothing`, e2e AC-10 passed; `src/Snippet/FreeShippingNoteResolver.php:32,39-58`; `tests/Integration/Storefront/FreeShippingNoteRenderTest.php:1015` (same as `:1184`) | Same resolver violations and test suite placement as AC-1, plus a duplicated sales channel helper. |
| AC-11 | pass | n/a | `testAc11NoteInEveryBuyBox`, e2e AC-11 passed, including the variant switch | n/a |

## 2. Whole-Feature Gates

```
[tests] Test Health Report: 2 tests flagged, see section 3
[architecture] Project guidelines: none: inherited from Shopware platform guidelines (the only [project ...] sections in guidelines/6.7 are in documentation-guidelines.md, outside this check). Accepted project ADR 2026-12-22-extension-naming-and-location: followed (folder, class, namespace, composer name, author, licence, links, test locations).
[architecture] shopware-cli Twig linters | pass | admin-twig,storefront-twig: 0 errors, 0 warnings (`shopware-cli extension validate --full --only=admin-twig,storefront-twig custom/plugins/SddShopFreeShippingNote`, exit 0)
[code-quality] PHPStan/ESLint/Stylelint/sw-cli (shopware-cli --full --only=phpstan,eslint,stylelint,sw-cli) | pass | 0 errors, 0 warnings (exit 0)
[code-quality] Spec gate, section 4 (shopware-cli extension validate --full --exclude sw-cli) | pass | 0 errors, 0 warnings (exit 0)
[code-quality] PHPUnit regression (full plugin suite) | pass | 0 failing tests (29 tests, 775 assertions, 1 deprecation)
[code-quality] Project guidelines: none: inherited from Shopware platform guidelines
[tests] PRD AC coverage: 11/11 passed, 0 failed, 0 absent
```

The coverage line counts the tests dimension only. AC-7 counts as passed on its e2e re-run with `MAILPIT_BASE_URL` set. Reconciled over all dimensions, 4 of 11 ACs are `pass` and 7 are `partly`.

The plugin ships no JS, SCSS or LESS, so ESLint and Stylelint had nothing of the feature to check. The Playwright spec is outside the plugin and was not linted.

## 3. Test Health Report

```
FreeShippingNoteResolverTest::testAc1ReturnsSeededEnglishText (API/PHPUnit) : healthy
FreeShippingNoteResolverTest::testAc5PrefersDatabaseValue (API/PHPUnit) : healthy
FreeShippingNoteResolverTest::testAc6MissingOrBlankRowReturnsNull, 3 data sets (API/PHPUnit) : healthy
FreeShippingNoteResolverTest::testAc10OtherSetWithoutRowReturnsNull (API/PHPUnit) : healthy, has a positive control
FreeShippingNoteExtensionTest::testAc1RegistersNoteFunction (API/PHPUnit) : healthy, wiring only
FreeShippingNoteExtensionTest::testAc1FunctionDelegatesToResolver (API/PHPUnit) : flagged: asserts a call count (expects once) on a mocked resolver, an implementation detail; the returned value is also asserted. AC-1 does not depend on it.
FreeShippingNoteExtensionTest::testAc1ReturnsNullWhenResolverReturnsNull (API/PHPUnit) : healthy, wiring only
FreeShippingNoteRenderTest::testAc1EnglishNoteUnderPriceForProductAndVariant (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteRenderTest::testAc2GermanNoteUnderPrice (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteRenderTest::testAc3NoteOnMerchantProductLayout (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteRenderTest::testAc4NoteOnOutOfStockOrNotPurchasable, "stock 0 and closeout" and "min purchase above stock" (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteRenderTest::testAc4NoteOnOutOfStockOrNotPurchasable, "release date in the future" (Storefront HTML/PHPUnit) : flagged: name/intent mismatch. It only proves the "delivery-preorder" state. The stock buyable condition (buy-widget-form.html.twig:32) does not check the release date, so this data set does not show a non-purchasable product. The spec asked for this case.
FreeShippingNoteRenderTest::testAc5ChangedEnglishSnippetShown (Storefront HTML/PHPUnit) : healthy, asserts a warmed HTTP cache before the edit
FreeShippingNoteRenderTest::testAc6EmptiedGermanSnippetHidesNote (Storefront HTML/PHPUnit) : healthy, asserts a warmed HTTP cache before the delete
FreeShippingNoteRenderTest::testAc7NoNoteInCartCheckoutMailDocument (Storefront HTML/PHPUnit) : healthy, has a positive control. The order is placed through CartService, as its comment states; the e2e test covers the storefront submit. Guideline deviation: adds a listener to the shared event_dispatcher (be-qa, event assertions).
FreeShippingNoteRenderTest::testAc7ShippingCostsUnchanged (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteRenderTest::testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout (Storefront HTML/PHPUnit) : healthy, has a positive control
FreeShippingNoteRenderTest::testAc9ShippingFreeProductShowsHintAndNote (Storefront HTML/PHPUnit) : healthy, has a negative control
FreeShippingNoteRenderTest::testAc10NewLanguageWithoutTextShowsNothing (Storefront HTML/PHPUnit) : healthy, has a positive control
FreeShippingNoteRenderTest::testAc11NoteInEveryBuyBox (Storefront HTML/PHPUnit) : healthy
FreeShippingNoteSnippetDeleteSubscriberTest, 5 methods testAc6* (API/PHPUnit) : healthy. testAc6SubscribesToEntityDeleteEvent checks registration only.
Migration1798046286SeedFreeShippingNoteSnippetsTest::testAc6UpdateDoesNotReseedClearedText (API/PHPUnit) : healthy
free-shipping-note.spec.ts "AC-1: English note under the price for product and variant" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-2: German note under the price" (Storefront/Playwright) : healthy, depends on the shared "BASE de-DE" set keeping its seeded text
free-shipping-note.spec.ts "AC-3: note on a merchant-built product layout" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-4: note on an out-of-stock product" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-5: changed English text from Admin Snippets shown" (Admin Panel + Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-6: clear and re-enter German in stock Snippets" (Admin Panel + Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-7: no note in cart, checkout and order mail" (Storefront/Playwright) : healthy, but needs MAILPIT_BASE_URL, see Execution notes
free-shipping-note.spec.ts "AC-8: no note in a category buy box" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-9: stock hint and note on a free shipping product" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-10: no note in a language without its own text" (Storefront/Playwright) : healthy
free-shipping-note.spec.ts "AC-11: note in every buy box" (Storefront/Playwright) : healthy
```

## 4. Overall Verdict

Not fully verified: 7 of 11 ACs are `partly` (AC-1, AC-2, AC-5, AC-6, AC-7, AC-8, AC-10), 4 are `pass` and none is `not pass`. Every AC has passing tests and every whole-feature gate passed. The downgrades are guideline and code-quality findings, not observed functional failures. Production code is affected in AC-1, AC-5, AC-6 and AC-10 (the resolver and its Twig function); AC-2, AC-7 and AC-8 are downgraded for test code only.

**Execution notes**
- PHPUnit does not run on this host with the command in the spec. It needed `DATABASE_URL` from `.env.local` (not loaded under `APP_ENV=test`) and a PHP memory limit above 128 MB.
- Playwright, full run: 10 passed, 1 failed (AC-7, order mail not found). `MAILPIT_BASE_URL` is not set in `tests/acceptance/.env`; the AC-7 re-run with `http://localhost:63709` passed.
- The verification runs left `custom/plugins/SddShopFreeShippingNote/var/cache/phpunit/test-run-history` behind (PHPUnit cache, not git-ignored).

**Open questions**
1. The platform guideline forbids database queries from Twig functions, but spec section 2 prescribes this design. Move the lookup out of Twig, or record an accepted project exception?
2. Should `FreeShippingNoteResolverTest` move to the integration suite, although the spec names its `tests/Unit` path?
3. Should `MAILPIT_BASE_URL` and the working PHPUnit command be documented? Docker assigns the Mailpit port, so it may change.
4. Should the "release date in the future" data set be renamed to preorder, or replaced with a case that is really not purchasable?
5. Should an uninstall without keeping user data remove the seeded snippet rows? The plugin has no `uninstall()` and the spec does not decide this.

Verifiers consulted: tests, architecture, code-quality
