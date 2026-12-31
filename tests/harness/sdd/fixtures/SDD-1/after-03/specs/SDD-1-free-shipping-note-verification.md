# VERIFICATION-SDD-1: Free shipping note on the product page

| | |
| --- | --- |
| **Overall verdict** | not fully verified |
| **Source spec** | specs/SDD-1-free-shipping-note-spec.md |
| **Run date** | 2026-12-23 |
| **Verifiers consulted** | tests, architecture, code-quality |

## 1. Per-AC Verdicts

| AC | Verdict | Failing dimension(s) | Evidence | Note |
| --- | --- | --- | --- | --- |
| AC-1 | partly | architecture | Resolver and Twig unit tests, testAc1EnglishNoteUnderPriceForProductAndVariant, e2e AC-1 passed; `src/Snippet/FreeShippingNoteResolver.php:32`, `src/Resources/config/services.yaml:10` | The resolver type-hints the concrete `Translator` instead of `AbstractTranslator`, so a decorated translator causes a TypeError on every PDP [rule: platform/guidelines/6.7/architecture-guidelines.md#decoration-rules]. |
| AC-2 | partly | architecture | testAc2GermanNoteUnderPrice, e2e AC-2 passed | Inherits the AC-1 resolver defect. |
| AC-3 | pass | n/a | testAc3NoteOnMerchantProductLayout, e2e AC-3 passed | n/a |
| AC-4 | pass | n/a | testAc4NoteOnOutOfStockOrNotPurchasable (data provider), e2e AC-4 passed | n/a |
| AC-5 | partly | architecture | testAc5PrefersDatabaseValue, testAc5ChangedEnglishSnippetShown, e2e AC-5 passed | Inherits the AC-1 resolver defect. |
| AC-6 | partly | architecture | testAc6MissingOrBlankRowReturnsNull, 5 subscriber tests, migration testAc6UpdateDoesNotReseedClearedText, testAc6EmptiedGermanSnippetHidesNote, e2e AC-6 passed | Inherits the AC-1 resolver defect. |
| AC-7 | pass | n/a | testAc7NoNoteInCartCheckoutMailDocument, testAc7ShippingCostsUnchanged, e2e AC-7 passed | n/a |
| AC-8 | pass | n/a | testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout, e2e AC-8 passed | n/a |
| AC-9 | pass | n/a | testAc9ShippingFreeProductShowsHintAndNote, e2e AC-9 passed | n/a |
| AC-10 | partly | architecture | testAc10OtherSetWithoutRowReturnsNull, testAc10NewLanguageWithoutTextShowsNothing, e2e AC-10 passed | Inherits the AC-1 resolver defect. |
| AC-11 | pass | n/a | testAc11NoteInEveryBuyBox, e2e AC-11 passed | n/a |

## 2. Whole-Feature Gates

```
[tests] Test Health Report: no tests flagged (see section 3)
[architecture] Project guidelines: none, inherited from Shopware platform guidelines
[architecture] shopware-cli Twig linters (admin-twig, storefront-twig) | pass | 0 errors, 0 warnings
[code-quality] PHPStan/ESLint/Stylelint/sw-cli (shopware-cli --full) | pass | 0 errors, 0 warnings (no JS, SCSS or LESS in scope)
[code-quality] PHPUnit regression (full plugin suite) | pass | 0 failing tests (29 tests, 775 assertions, 1 deprecation from vendor)
[code-quality] Project guidelines: same as [architecture] above
[tests] PRD AC coverage: 11/11 passed, 0 failed, 0 absent
```

## 3. Test Health Report

```
tests/Unit/Snippet/FreeShippingNoteResolverTest (testAc1, testAc5, testAc6 data provider, testAc10) (Unit): healthy
tests/Unit/Twig/FreeShippingNoteExtensionTest (3 testAc1 methods) (Unit): healthy
tests/Integration/Storefront/FreeShippingNoteRenderTest (testAc1 to testAc11, testAc7 x2, testAc4 data provider) (API/PHPUnit): healthy
tests/Integration/Subscriber/FreeShippingNoteSnippetDeleteSubscriberTest (5 testAc6 methods) (API/PHPUnit): healthy
tests/Migration/V6_7/Migration1798046286SeedFreeShippingNoteSnippetsTest::testAc6UpdateDoesNotReseedClearedText (API/PHPUnit): healthy (path differs from the spec's tests/Integration/Migration/FreeShippingNoteSeedTest.php)
tests/acceptance/tests/SddShopFreeShippingNote/free-shipping-note.spec.ts, 11 scenarios AC-1 to AC-11 (Storefront Playwright; AC-5 and AC-6 also Admin Panel): healthy
```

## 4. Overall Verdict

Not fully verified: 6 ACs pass and 5 are partly (AC-1, AC-2, AC-5, AC-6, AC-10), all for one architecture defect: `FreeShippingNoteResolver` type-hints the concrete `Translator` instead of `AbstractTranslator`. Every whole-feature gate passes (PHPUnit 29/29, Playwright 11/11, PHPStan and sw-cli clean, Twig linters clean). Open questions: waive or keep the raw DBAL read in the resolver (spec D-8 versus `be-architecture-guidelines.md#dal-or-plain-sql`); update the spec's migration test path to `tests/Migration/V6_7/`; whether seeded snippet rows should stay in the database on uninstall. Verifiers consulted: tests, architecture, code-quality
