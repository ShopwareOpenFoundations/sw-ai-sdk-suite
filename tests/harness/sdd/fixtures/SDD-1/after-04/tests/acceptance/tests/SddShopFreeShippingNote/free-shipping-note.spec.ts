import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../../fixtures/BaseTestFile';

/**
 * SDD-1 free shipping note on the product detail page.
 *
 * Markup hook (contract for the implementation): the note is
 *   <p class="sdd-free-shipping-note">TEXT</p>
 * rendered as the first element sibling right after `.product-detail-price-container`
 * inside the buy widget.
 *
 * Every test creates its own products through TestDataService (cleaned up automatically)
 * on the worker's DefaultSalesChannel. Later ACs append their tests to this describe block
 * and reuse the helpers below.
 */

const NOTE_EN = 'Free shipping on orders over 50 EUR';
const NOTE_DE = 'Kostenloser Versand ab 50 EUR Bestellwert';
const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

const NOTE_SELECTOR = '.sdd-free-shipping-note';
const PRICE_CONTAINER_SELECTOR = '.product-detail-price-container';

function noteRightAfterPrice(page: Page): Locator {
    return page.locator(PRICE_CONTAINER_SELECTOR).first().locator('xpath=following-sibling::*[1]');
}

async function expectNoteRightAfterPrice(page: Page, expectedText: string): Promise<void> {
    await expect(page.locator(PRICE_CONTAINER_SELECTOR)).toHaveCount(1);

    const note = noteRightAfterPrice(page);
    await expect(note).toHaveClass(/(^|\s)sdd-free-shipping-note(\s|$)/);
    await expect(note).toHaveText(expectedText);
    await expect(note).toBeVisible();
    expect(await note.evaluate((element) => element.tagName.toLowerCase())).toBe('p');

    await expect(page.locator(NOTE_SELECTOR)).toHaveCount(1);
    await expect(page.locator('body')).not.toContainText(SNIPPET_KEY);
}

test.describe('SDD-1: free shipping note on the product detail page', () => {
    test(
        'AC-1: English note under the price for product and variant',
        { tag: ['@SDD-1', '@AC-1'] },
        async ({ ShopCustomer, StorefrontProductDetail, TestDataService }) => {
            const product = await TestDataService.createBasicProduct();

            const parent = await TestDataService.createBasicProduct();
            const colorGroup = await TestDataService.createColorPropertyGroup();
            const variants = await TestDataService.createVariantProducts(parent, [colorGroup]);
            expect(variants.length).toBeGreaterThan(0);
            const variant = variants[0];

            for (const target of [product, variant]) {
                await test.step(`product ${target.productNumber}`, async () => {
                    await ShopCustomer.goesTo(`detail/${target.id}`);

                    await ShopCustomer.expects(StorefrontProductDetail.page.locator('.product-detail-ordernumber')).toContainText(target.productNumber);
                    await expectNoteRightAfterPrice(StorefrontProductDetail.page, NOTE_EN);
                    await ShopCustomer.expects(StorefrontProductDetail.page.locator('body')).not.toContainText(NOTE_DE);
                });
            }
        },
    );

    test(
        'AC-2: German note under the price',
        { tag: ['@SDD-1', '@AC-2'] },
        async ({ AdminApiContext, DefaultSalesChannel, TestDataService, StorefrontPage }) => {
            const salesChannelId = DefaultSalesChannel.salesChannel.id;
            const german = await TestDataService.getLanguageData('de-DE');
            const pound = await TestDataService.getCurrency('GBP');

            const languagesResponse = await AdminApiContext.get(`./sales-channel/${salesChannelId}/languages`);
            expect(languagesResponse.ok()).toBeTruthy();
            const assignedLanguages = (await languagesResponse.json()).data as { id: string }[];
            if (!assignedLanguages.some((language) => language.id === german.id)) {
                await TestDataService.assignSalesChannelLanguage(salesChannelId, german.id);
            }

            const currenciesResponse = await AdminApiContext.get(`./sales-channel/${salesChannelId}/currencies`);
            expect(currenciesResponse.ok()).toBeTruthy();
            const assignedCurrencies = (await currenciesResponse.json()).data as { id: string }[];
            if (!assignedCurrencies.some((currency) => currency.id === pound.id)) {
                await TestDataService.assignSalesChannelCurrency(salesChannelId, pound.id);
            }

            // The stock German set carries the seeded row; never a set another test may own.
            const setResponse = await AdminApiContext.post('search/snippet-set', {
                data: { limit: 1, filter: [{ type: 'equals', field: 'name', value: 'BASE de-DE' }] },
            });
            expect(setResponse.ok()).toBeTruthy();
            const germanSet = (await setResponse.json()).data[0] as { id: string };
            expect(germanSet).toBeTruthy();

            const domain = await TestDataService.createSalesChannelDomain({
                languageId: german.id,
                currencyId: pound.id,
                snippetSetId: germanSet.id,
            });

            const product = await TestDataService.createBasicProduct();
            const parent = await TestDataService.createBasicProduct();
            const colorGroup = await TestDataService.createColorPropertyGroup();
            const variants = await TestDataService.createVariantProducts(parent, [colorGroup]);
            expect(variants.length).toBeGreaterThan(0);

            for (const target of [product, variants[0]]) {
                await test.step(`product ${target.productNumber} on the de-DE GBP domain`, async () => {
                    await StorefrontPage.goto(`${domain.url}detail/${target.id}`);

                    await expect(StorefrontPage.locator('.product-detail-ordernumber')).toContainText(target.productNumber);
                    await expect(StorefrontPage.locator(PRICE_CONTAINER_SELECTOR)).toContainText('£');
                    // Exact text: the note keeps the fixed "50 EUR" wording in a non-EUR currency (BR-3).
                    await expectNoteRightAfterPrice(StorefrontPage, NOTE_DE);
                    await expect(StorefrontPage.locator('body')).not.toContainText(NOTE_EN);
                });
            }
        },
    );

    test(
        'AC-3: note on a merchant-built product layout',
        { tag: ['@SDD-1', '@AC-3'] },
        async ({ ShopCustomer, StorefrontProductDetail, TestDataService, DefaultSalesChannel }) => {
            const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
            const withBuyBoxMarker = `sdd-fsn-ac3-with-buy-box-${runId}`;
            const withoutBuyBoxMarker = `sdd-fsn-ac3-without-buy-box-${runId}`;

            const withBuyBoxLayout = await TestDataService.createBasicPageLayout('product_detail', {
                sections: merchantProductDetailSections(withBuyBoxMarker, 1),
            });
            const withoutBuyBoxLayout = await TestDataService.createBasicPageLayout('product_detail', {
                sections: merchantProductDetailSections(withoutBuyBoxMarker, 0),
            });

            const withBuyBox = await TestDataService.createBasicProduct({ cmsPageId: withBuyBoxLayout.id });
            const withoutBuyBox = await TestDataService.createBasicProduct({ cmsPageId: withoutBuyBoxLayout.id });
            const page = StorefrontProductDetail.page;

            await test.step('layout with a buy box shows the note', async () => {
                await ShopCustomer.goesTo(`detail/${withBuyBox.id}`);
                await ShopCustomer.expects(page.locator('body')).toContainText(withBuyBoxMarker);
                await ShopCustomer.expects(page.locator('.product-detail-ordernumber')).toContainText(withBuyBox.productNumber);
                await expectNoteRightAfterPrice(page, NOTE_EN);
            });

            await test.step('layout without a buy box shows no note and no error', async () => {
                const response = await page.goto(`${DefaultSalesChannel.url}detail/${withoutBuyBox.id}`);
                expect(response?.status()).toBe(200);
                await ShopCustomer.expects(page.locator('body')).toContainText(withoutBuyBoxMarker);
                await ShopCustomer.expects(page.locator(PRICE_CONTAINER_SELECTOR)).toHaveCount(0);
                await ShopCustomer.expects(page.locator(NOTE_SELECTOR)).toHaveCount(0);
                await ShopCustomer.expects(page.locator('body')).not.toContainText(NOTE_EN);
                await ShopCustomer.expects(page.locator('body')).not.toContainText(SNIPPET_KEY);
            });
        },
    );

    test(
        'AC-4: note on an out-of-stock product',
        { tag: ['@SDD-1', '@AC-4'] },
        async ({ ShopCustomer, StorefrontProductDetail, TestDataService }) => {
            const product = await TestDataService.createBasicProduct({ stock: 0, isCloseout: true });
            const page = StorefrontProductDetail.page;

            await ShopCustomer.goesTo(`detail/${product.id}`);

            await ShopCustomer.expects(page.locator('.product-detail-ordernumber')).toContainText(product.productNumber);
            await ShopCustomer.expects(page.locator('.delivery-soldout')).toBeVisible();
            await expectNoteRightAfterPrice(page, NOTE_EN);
        },
    );

    test(
        'AC-9: stock hint and note on a free shipping product',
        { tag: ['@SDD-1', '@AC-9'] },
        async ({ ShopCustomer, StorefrontProductDetail, TestDataService }) => {
            const product = await TestDataService.createBasicProduct({ shippingFree: true });
            const page = StorefrontProductDetail.page;

            await ShopCustomer.goesTo(`detail/${product.id}`);

            await ShopCustomer.expects(page.locator('.product-detail-ordernumber')).toContainText(product.productNumber);
            const hint = page.locator('.delivery-shipping-free');
            await ShopCustomer.expects(hint).toHaveCount(1);
            await ShopCustomer.expects(hint).toBeVisible();
            await ShopCustomer.expects(hint).toHaveText('Free shipping');
            await ShopCustomer.expects(hint).not.toHaveClass(/sdd-free-shipping-note/);
            await expectNoteRightAfterPrice(page, NOTE_EN);
        },
    );

    test(
        'AC-11: note in every buy box',
        { tag: ['@SDD-1', '@AC-11'] },
        async ({ ShopCustomer, StorefrontProductDetail, TestDataService }) => {
            const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
            const marker = `sdd-fsn-ac11-two-buy-boxes-${runId}`;
            const layout = await TestDataService.createBasicPageLayout('product_detail', {
                sections: merchantProductDetailSections(marker, 2),
            });

            const parent = await TestDataService.createBasicProduct({ cmsPageId: layout.id });
            const colorGroup = await TestDataService.createColorPropertyGroup();
            const variants = await TestDataService.createVariantProducts(parent, [colorGroup]);
            expect(variants.length).toBeGreaterThan(1);
            const variantNumbers = variants.map((variant) => variant.productNumber);
            const page = StorefrontProductDetail.page;

            await ShopCustomer.goesTo(`detail/${variants[0].id}`);
            await ShopCustomer.expects(page.locator('body')).toContainText(marker);
            await ShopCustomer.expects(page.locator('.product-detail-ordernumber').first()).toHaveText(variants[0].productNumber);
            await expectNoteRightAfterEveryPrice(page, NOTE_EN, 2);

            await test.step('variant switch reloads the page and keeps the note in every buy box', async () => {
                const previousUrl = page.url();
                await page.locator('.product-detail-configurator-option-input:not(:checked) + label').first().click();
                await page.waitForURL((url) => url.toString() !== previousUrl);

                const orderNumber = (await page.locator('.product-detail-ordernumber').first().innerText()).trim();
                expect(variantNumbers).toContain(orderNumber);
                expect(orderNumber).not.toBe(variants[0].productNumber);
                await ShopCustomer.expects(page.locator('body')).toContainText(marker);
                await expectNoteRightAfterEveryPrice(page, NOTE_EN, 2);
            });
        },
    );

    test(
        'AC-7: no note in cart, checkout and order mail',
        { tag: ['@SDD-1', '@AC-7'] },
        async ({
            ShopCustomer,
            StorefrontPage,
            StorefrontProductDetail,
            TestDataService,
            AdminApiContext,
            MailpitApiContext,
            Login,
            AddProductToCart,
            ProceedFromCartToCheckout,
            ConfirmTermsAndConditions,
            SubmitOrder,
        }) => {
            const product = await TestDataService.createBasicProduct();
            const customer = await TestDataService.createCustomer();
            const page = StorefrontPage;

            try {
                await test.step('control: the PDP of the same product shows the note', async () => {
                    await ShopCustomer.attemptsTo(Login(customer));
                    await ShopCustomer.goesTo(`detail/${product.id}`);
                    await expectNoteRightAfterPrice(StorefrontProductDetail.page, NOTE_EN);
                });

                await test.step('offcanvas cart', async () => {
                    await ShopCustomer.attemptsTo(AddProductToCart(product));
                    const offcanvas = StorefrontProductDetail.offCanvasCart;
                    await ShopCustomer.expects(offcanvas.getByText(product.name)).toBeVisible();
                    await expectNoNoteIn(offcanvas);
                });

                await test.step('cart page', async () => {
                    await ShopCustomer.goesTo('checkout/cart');
                    await ShopCustomer.expects(page.locator('.line-item-label').first()).toContainText(product.name);
                    await expectNoNoteIn(page.locator('body'));
                });

                await test.step('confirm and finish page', async () => {
                    await ShopCustomer.attemptsTo(ProceedFromCartToCheckout());
                    await expectNoNoteIn(page.locator('body'));
                    await ShopCustomer.attemptsTo(ConfirmTermsAndConditions());
                    await ShopCustomer.attemptsTo(SubmitOrder());
                    await expectNoNoteIn(page.locator('body'));
                });

                await test.step('order confirmation mail', async () => {
                    let body = '';
                    await expect
                        .poll(
                            async () => {
                                try {
                                    body = await MailpitApiContext.getEmailBody(customer.email);
                                } catch {
                                    body = '';
                                }
                                return body.includes(product.name);
                            },
                            { timeout: 30_000, message: `order mail for ${customer.email} not found in Mailpit` },
                        )
                        .toBe(true);
                    expect(body).not.toContain(NOTE_EN);
                    expect(body).not.toContain(NOTE_DE);
                    expect(body).not.toContain(SNIPPET_KEY);
                    expect(body).not.toContain('sdd-free-shipping-note');

                    const headers = await MailpitApiContext.getEmailHeaders(customer.email);
                    await MailpitApiContext.deleteMail(headers.emailId);
                });
            } finally {
                // Orders placed through the storefront are not tracked by TestDataService.
                const orders = await AdminApiContext.post('search-ids/order', {
                    data: { filter: [{ type: 'equals', field: 'orderCustomer.email', value: customer.email }] },
                });
                expect(orders.ok()).toBeTruthy();
                for (const orderId of ((await orders.json()).data ?? []) as string[]) {
                    const deleted = await AdminApiContext.delete(`order/${orderId}`);
                    expect(deleted.ok()).toBeTruthy();
                }
            }
        },
    );

    test(
        'AC-8: no note in a category buy box',
        { tag: ['@SDD-1', '@AC-8'] },
        async ({ ShopCustomer, StorefrontPage, StorefrontProductDetail, TestDataService, AdminApiContext, DefaultSalesChannel }) => {
            const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
            const product = await TestDataService.createBasicProduct();
            const cleanups: (() => Promise<void>)[] = [];
            const createEntity = async (entity: string, data: Record<string, unknown>): Promise<string> => {
                const response = await AdminApiContext.post(`${entity}?_response=detail`, { data });
                expect(response.ok(), `${entity}: ${await response.text()}`).toBeTruthy();
                const id = ((await response.json()).data as { id: string }).id;
                cleanups.unshift(async () => {
                    const deleted = await AdminApiContext.delete(`${entity}/${id}`);
                    expect(deleted.ok(), `delete ${entity}/${id}`).toBeTruthy();
                });
                return id;
            };

            try {
                await test.step('control: the PDP of the same product shows the note', async () => {
                    await ShopCustomer.goesTo(`detail/${product.id}`);
                    await expectNoteRightAfterPrice(StorefrontProductDetail.page, NOTE_EN);
                });

                const listLayoutId = await createEntity('cms-page', {
                    name: `sdd-fsn-ac8-list-${runId}`,
                    type: 'product_list',
                    sections: buyBoxOnlySections(product.id),
                });
                const landingLayoutId = await createEntity('cms-page', {
                    name: `sdd-fsn-ac8-landing-${runId}`,
                    type: 'landingpage',
                    sections: buyBoxOnlySections(product.id),
                });
                const categoryId = await createEntity('category', {
                    name: `sdd-fsn-ac8-category-${runId}`,
                    parentId: DefaultSalesChannel.salesChannel.navigationCategoryId,
                    active: true,
                    visible: true,
                    cmsPageId: listLayoutId,
                });
                const landingPageId = await createEntity('landing-page', {
                    name: `sdd-fsn-ac8-landing-${runId}`,
                    url: `sdd-fsn-ac8-landing-${runId}`,
                    active: true,
                    cmsPageId: landingLayoutId,
                    salesChannels: [{ id: DefaultSalesChannel.salesChannel.id }],
                });

                for (const [label, path] of [
                    ['category buy box', `navigation/${categoryId}`],
                    ['landing page buy box', `landingPage/${landingPageId}`],
                ]) {
                    await test.step(label, async () => {
                        const response = await StorefrontPage.goto(`${DefaultSalesChannel.url}${path}`);
                        expect(response?.status()).toBe(200);
                        await expect(StorefrontPage.locator('.cms-element-buy-box')).toHaveCount(1);
                        await expect(StorefrontPage.locator('.cms-element-buy-box')).toContainText(product.productNumber);
                        await expect(StorefrontPage.locator(PRICE_CONTAINER_SELECTOR)).toBeVisible();
                        await expectNoNoteIn(StorefrontPage.locator('body'));
                    });
                }
            } finally {
                for (const cleanup of cleanups) {
                    await cleanup();
                }
            }
        },
    );

    test(
        'AC-10: no note in a language without its own text',
        { tag: ['@SDD-1', '@AC-10'] },
        async ({ ShopCustomer, StorefrontPage, StorefrontProductDetail, TestDataService, AdminApiContext, DefaultSalesChannel }) => {
            const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
            const salesChannelId = DefaultSalesChannel.salesChannel.id;
            const product = await TestDataService.createBasicProduct();
            const cleanups: (() => Promise<void>)[] = [];
            const created = async (path: string, deletePath: string, data: Record<string, unknown>): Promise<string> => {
                const response = await AdminApiContext.post(`${path}?_response=detail`, { data });
                expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
                const id = ((await response.json()).data as { id: string }).id;
                cleanups.unshift(async () => {
                    const deleted = await AdminApiContext.delete(deletePath.replace('{id}', id));
                    expect(deleted.ok(), `delete ${deletePath.replace('{id}', id)}`).toBeTruthy();
                });
                return id;
            };

            try {
                await test.step('control: the default domain shows the note', async () => {
                    await ShopCustomer.goesTo(`detail/${product.id}`);
                    await expectNoteRightAfterPrice(StorefrontProductDetail.page, NOTE_EN);
                });

                const localeResponse = await AdminApiContext.post('search/locale', {
                    data: { limit: 1, filter: [{ type: 'equals', field: 'code', value: 'nl-NL' }] },
                });
                expect(localeResponse.ok()).toBeTruthy();
                const locale = (await localeResponse.json()).data[0] as { id: string };
                expect(locale).toBeTruthy();

                const languageId = await created('language', 'language/{id}', {
                    name: `sdd-fsn-ac10-${runId}`,
                    localeId: locale.id,
                    translationCodeId: locale.id,
                });
                const snippetSetId = await created('snippet-set', 'snippet-set/{id}', {
                    name: `sdd-fsn-ac10-${runId}`,
                    iso: 'nl-NL',
                    baseFile: 'messages.nl-NL',
                });

                const assigned = await AdminApiContext.post('./_action/sync', {
                    data: {
                        'sdd-ac10-sales-channel-language': {
                            entity: 'sales_channel_language',
                            action: 'upsert',
                            payload: [{ salesChannelId, languageId }],
                        },
                    },
                });
                expect(assigned.ok()).toBeTruthy();
                cleanups.unshift(async () => {
                    const deleted = await AdminApiContext.delete(`sales-channel/${salesChannelId}/languages/${languageId}`);
                    expect(deleted.ok(), 'unassign language').toBeTruthy();
                });

                const domainUrl = `${process.env['APP_URL']}sdd-fsn-ac10-${runId}`;
                await created('sales-channel-domain', 'sales-channel-domain/{id}', {
                    salesChannelId,
                    languageId,
                    snippetSetId,
                    currencyId: DefaultSalesChannel.salesChannel.currencyId,
                    url: domainUrl,
                });

                await test.step('nl-NL domain without its own text shows nothing', async () => {
                    const response = await StorefrontPage.goto(`${domainUrl}/detail/${product.id}`);
                    expect(response?.status()).toBe(200);
                    expect(StorefrontPage.url()).toContain(domainUrl);
                    await expect(StorefrontPage.locator('.product-detail-ordernumber')).toContainText(product.productNumber);
                    await expect(StorefrontPage.locator(PRICE_CONTAINER_SELECTOR)).toBeVisible();
                    await expectNoNoteIn(StorefrontPage.locator('body'));
                });
            } finally {
                for (const cleanup of cleanups) {
                    await cleanup();
                }
            }
        },
    );
});

/**
 * No note wrapper, no English or German note text and no raw snippet key inside `scope`.
 */
async function expectNoNoteIn(scope: Locator): Promise<void> {
    await expect(scope.locator(NOTE_SELECTOR)).toHaveCount(0);
    await expect(scope).not.toContainText(NOTE_EN);
    await expect(scope).not.toContainText(NOTE_DE);
    await expect(scope).not.toContainText(SNIPPET_KEY);
}

/**
 * One section with a single text block whose only slot is a buy box for `productId`.
 */
function buyBoxOnlySections(productId: string): Record<string, unknown>[] {
    return [{
        type: 'default',
        position: 0,
        blocks: [{
            type: 'text',
            position: 0,
            sectionPosition: 'main',
            slots: [{
                type: 'buy-box',
                slot: 'content',
                config: { product: { source: 'static', value: productId } },
            }],
        }],
    }];
}

/**
 * Every buy box price container is directly followed by the note, and the page holds
 * exactly `count` price containers and `count` notes.
 */
async function expectNoteRightAfterEveryPrice(page: Page, expectedText: string, count: number): Promise<void> {
    const priceContainers = page.locator(PRICE_CONTAINER_SELECTOR);
    await expect(priceContainers).toHaveCount(count);
    await expect(page.locator(NOTE_SELECTOR)).toHaveCount(count);

    for (let index = 0; index < count; index++) {
        const note = priceContainers.nth(index).locator('xpath=following-sibling::*[1]');
        await expect(note).toHaveClass(/(^|\s)sdd-free-shipping-note(\s|$)/);
        await expect(note).toHaveText(expectedText);
        expect(await note.evaluate((element) => element.tagName.toLowerCase())).toBe('p');
    }

    await expect(page.locator('body')).not.toContainText(SNIPPET_KEY);
}

/**
 * Sections of a merchant-built product_detail layout: a text block with a unique marker,
 * then `buyBoxCount` gallery/buy-box blocks as the stock layout editor stores them.
 */
function merchantProductDetailSections(marker: string, buyBoxCount: number): Record<string, unknown>[] {
    const blocks: Record<string, unknown>[] = [
        {
            type: 'text',
            position: 0,
            sectionPosition: 'main',
            slots: [
                {
                    type: 'text',
                    slot: 'content',
                    config: { content: { source: 'static', value: `<p>${marker}</p>` } },
                },
            ],
        },
    ];

    for (let index = 0; index < buyBoxCount; index++) {
        blocks.push({
            type: 'gallery-buybox',
            position: index + 1,
            sectionPosition: 'main',
            slots: [
                { type: 'image-gallery', slot: 'left' },
                { type: 'buy-box', slot: 'right' },
            ],
        });
    }

    return [{ type: 'default', position: 0, blocks }];
}

/*
 * AC-5 / AC-6: snippet edits through the stock Administration Snippets detail page
 * (sw-settings-snippet). Every test owns its snippet sets and sales channel domains on the
 * worker's DefaultSalesChannel; TestDataService deletes the domains first, then the sets
 * (their snippet rows cascade). The HTTP cache stays enabled; between the save and the
 * storefront check only the delayed invalidation runs (DELETE /api/_action/cache-delayed),
 * never a full cache flush.
 */

type SnippetFixtures = import('../../fixtures/BaseTestFile').FixtureTypes;
type SnippetAdminApi = SnippetFixtures['AdminApiContext'];
type SnippetTestData = SnippetFixtures['TestDataService'];

interface OwnSnippetSet {
    setId: string;
    noteRowId: string;
    domainUrl: string;
}

const SNIPPET_DETAIL_PATH = `#/sw/settings/snippet/detail/${SNIPPET_KEY}`;

function snippetRandomSuffix(): string {
    return Math.random().toString(16).slice(2, 10);
}

async function snippetLanguageIdFor(
    AdminApiContext: SnippetAdminApi,
    TestDataService: SnippetTestData,
    salesChannelId: string,
    localeCode: string,
): Promise<string> {
    const language = await TestDataService.getLanguageData(localeCode);
    const response = await AdminApiContext.get(`./sales-channel/${salesChannelId}/languages`);
    expect(response.ok()).toBeTruthy();
    const assigned = (await response.json()).data as { id: string }[];
    if (!assigned.some((entry) => entry.id === language.id)) {
        await TestDataService.assignSalesChannelLanguage(salesChannelId, language.id);
    }

    return language.id;
}

/** Own snippet set with the seeded note row and its own domain on the worker sales channel. */
async function createOwnSnippetSetWithDomain(
    AdminApiContext: SnippetAdminApi,
    TestDataService: SnippetTestData,
    salesChannelId: string,
    currencyId: string,
    iso: string,
    languageId: string,
    note: string,
): Promise<OwnSnippetSet> {
    const suffix = snippetRandomSuffix();
    const setResponse = await AdminApiContext.post('./snippet-set?_response=detail', {
        data: { name: `SDD AC5-6 ${iso} ${suffix}`, iso, baseFile: `messages.${iso}` },
    });
    expect(setResponse.ok()).toBeTruthy();
    const setId = (await setResponse.json()).data.id as string;
    TestDataService.addCreatedRecord('snippet_set', setId);

    const rowResponse = await AdminApiContext.post('./snippet?_response=detail', {
        data: { setId, translationKey: SNIPPET_KEY, value: note, author: 'SddShopFreeShippingNote' },
    });
    expect(rowResponse.ok()).toBeTruthy();
    const noteRowId = (await rowResponse.json()).data.id as string;

    // Written through the sales channel: the storefront domain cache (CachedDomainLoaderInvalidator)
    // is only invalidated by a sales_channel write, not by a sales_channel_domain write alone.
    const domainId = crypto.randomUUID().replace(/-/g, '');
    const domainUrl = `${process.env['APP_URL']}sdd-snippets-${iso.toLowerCase()}-${suffix}/`;
    const domainResponse = await AdminApiContext.patch(`./sales-channel/${salesChannelId}`, {
        data: {
            domains: [{ id: domainId, url: domainUrl, languageId, currencyId, snippetSetId: setId }],
        },
    });
    expect(domainResponse.status()).toBe(204);
    TestDataService.addCreatedRecord('sales_channel_domain', domainId);

    return { setId, noteRowId, domainUrl };
}

async function processDelayedCacheInvalidation(AdminApiContext: SnippetAdminApi): Promise<void> {
    const response = await AdminApiContext.delete('./_action/cache-delayed');
    expect(response.status()).toBe(204);
}

/** Guest view of the PDP in its own browser context: no admin cookies, no cache-hash cookie. */
async function openPdpAsGuest(browser: import('@playwright/test').Browser, url: string): Promise<Page> {
    const context = await browser.newContext();
    const page = await context.newPage();
    const response = await page.goto(url);
    expect(response?.status()).toBe(200);
    await expect(page.locator(PRICE_CONTAINER_SELECTOR).first()).toBeVisible();

    return page;
}

async function expectPdpNote(browser: import('@playwright/test').Browser, url: string, expectedText: string): Promise<void> {
    const page = await openPdpAsGuest(browser, url);
    try {
        await expectNoteRightAfterPrice(page, expectedText);
    } finally {
        await page.context().close();
    }
}

async function expectPdpWithoutNote(browser: import('@playwright/test').Browser, url: string, forbiddenTexts: string[]): Promise<void> {
    const page = await openPdpAsGuest(browser, url);
    try {
        await expect(page.locator(NOTE_SELECTOR)).toHaveCount(0);
        for (const text of [...forbiddenTexts, SNIPPET_KEY]) {
            await expect(page.locator('body')).not.toContainText(text);
        }
    } finally {
        await page.context().close();
    }
}

async function warmPdp(browser: import('@playwright/test').Browser, url: string, expectedText: string): Promise<void> {
    await expectPdpNote(browser, url, expectedText);
    await expectPdpNote(browser, url, expectedText);
}

function snippetValueField(AdminPage: Page, setId: string): Locator {
    return AdminPage.locator(`input[name="sw-field--snippet-value-${setId}"]`);
}

function snippetInheritanceSwitch(AdminPage: Page, setId: string): Locator {
    return snippetValueField(AdminPage, setId)
        .locator('xpath=ancestor::*[.//*[contains(concat(" ", normalize-space(@class), " "), " mt-inheritance-switch ")]][1]')
        .locator('.mt-inheritance-switch')
        .first();
}

async function openSnippetDetail(AdminPage: Page, setId: string, expectedValue: string): Promise<void> {
    await AdminPage.goto(`${process.env['APP_URL']}admin${SNIPPET_DETAIL_PATH}`);
    await expect(snippetValueField(AdminPage, setId)).toBeVisible();
    await expect(snippetValueField(AdminPage, setId)).toHaveValue(expectedValue);
}

async function saveSnippetDetail(AdminPage: Page): Promise<void> {
    const saveButton = AdminPage.locator('.sw-snippet-detail__save-action');
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
}

test.describe('SDD-1: free shipping note managed in stock Snippets', () => {
    test(
        'AC-5: changed English text from Admin Snippets shown',
        { tag: ['@SDD-1', '@AC-5'] },
        async ({ AdminApiContext, AdminPage, DefaultSalesChannel, SalesChannelBaseConfig, TestDataService, browser }) => {
            const salesChannelId = DefaultSalesChannel.salesChannel.id;
            const germanLanguageId = await snippetLanguageIdFor(AdminApiContext, TestDataService, salesChannelId, 'de-DE');
            const english = await createOwnSnippetSetWithDomain(AdminApiContext, TestDataService, salesChannelId, SalesChannelBaseConfig.currentCurrencyId, 'en-GB', SalesChannelBaseConfig.currentLanguageId, NOTE_EN);
            const german = await createOwnSnippetSetWithDomain(AdminApiContext, TestDataService, salesChannelId, SalesChannelBaseConfig.currentCurrencyId, 'de-DE', germanLanguageId, NOTE_DE);
            const product = await TestDataService.createBasicProduct();
            // Setup only: new domains become resolvable once the delayed invalidation ran.
            await processDelayedCacheInvalidation(AdminApiContext);
            const englishPdp = `${english.domainUrl}detail/${product.id}`;
            const germanPdp = `${german.domainUrl}detail/${product.id}`;

            await test.step('warm both PDPs in the HTTP cache', async () => {
                await warmPdp(browser, englishPdp, NOTE_EN);
                await warmPdp(browser, germanPdp, NOTE_DE);
            });

            const newText = `Versandkostenfrei ✓ über 50 € <b>jetzt</b> ${snippetRandomSuffix()}`;
            await test.step('edit the English text in Settings > Snippets and save', async () => {
                await openSnippetDetail(AdminPage, english.setId, NOTE_EN);
                await snippetValueField(AdminPage, english.setId).fill(newText);

                const saved = AdminPage.waitForResponse((response) =>
                    response.url().includes(`/api/snippet/${english.noteRowId}`) && response.request().method() === 'PATCH');
                await saveSnippetDetail(AdminPage);
                expect((await saved).status()).toBe(204);

                const stored = await AdminApiContext.get(`./snippet/${english.noteRowId}`);
                expect(stored.status()).toBe(200);
                expect((await stored.json()).data.value).toBe(newText);
            });

            await processDelayedCacheInvalidation(AdminApiContext);

            await test.step('same PDP URLs show the new English text, German unchanged', async () => {
                const page = await openPdpAsGuest(browser, englishPdp);
                try {
                    await expectNoteRightAfterPrice(page, newText);
                    await expect(page.locator('body')).not.toContainText(NOTE_EN);
                    // HTML in the value is escaped: rendered as text, no <b> element inside the note.
                    await expect(page.locator(`${NOTE_SELECTOR} b`)).toHaveCount(0);
                } finally {
                    await page.context().close();
                }
                await expectPdpNote(browser, germanPdp, NOTE_DE);
            });
        },
    );

    test(
        'AC-6: clear and re-enter German in stock Snippets',
        { tag: ['@SDD-1', '@AC-6'] },
        async ({ AdminApiContext, AdminPage, DefaultSalesChannel, SalesChannelBaseConfig, TestDataService, browser }) => {
            const salesChannelId = DefaultSalesChannel.salesChannel.id;
            const germanLanguageId = await snippetLanguageIdFor(AdminApiContext, TestDataService, salesChannelId, 'de-DE');
            const english = await createOwnSnippetSetWithDomain(AdminApiContext, TestDataService, salesChannelId, SalesChannelBaseConfig.currentCurrencyId, 'en-GB', SalesChannelBaseConfig.currentLanguageId, NOTE_EN);
            const untouched = await createOwnSnippetSetWithDomain(AdminApiContext, TestDataService, salesChannelId, SalesChannelBaseConfig.currentCurrencyId, 'de-DE', germanLanguageId, NOTE_DE);
            const edited = await createOwnSnippetSetWithDomain(AdminApiContext, TestDataService, salesChannelId, SalesChannelBaseConfig.currentCurrencyId, 'de-DE', germanLanguageId, NOTE_DE);
            const product = await TestDataService.createBasicProduct();
            // Setup only: new domains become resolvable once the delayed invalidation ran.
            await processDelayedCacheInvalidation(AdminApiContext);
            const pdp = (set: OwnSnippetSet): string => `${set.domainUrl}detail/${product.id}`;

            // Previously edited German value (merchant edit before this scenario).
            const editedText = `Versand gratis ✓ ab 40 € ${snippetRandomSuffix()}`;
            const editResponse = await AdminApiContext.patch(`./snippet/${edited.noteRowId}`, {
                data: { value: editedText, author: 'user/admin' },
            });
            expect(editResponse.status()).toBe(204);
            await processDelayedCacheInvalidation(AdminApiContext);

            await test.step('warm all PDPs in the HTTP cache', async () => {
                await warmPdp(browser, pdp(english), NOTE_EN);
                await warmPdp(browser, pdp(untouched), NOTE_DE);
                await warmPdp(browser, pdp(edited), editedText);
            });

            await test.step('clear both German texts in Settings > Snippets and save', async () => {
                await openSnippetDetail(AdminPage, untouched.setId, NOTE_DE);
                await expect(snippetValueField(AdminPage, edited.setId)).toHaveValue(editedText);
                await snippetValueField(AdminPage, untouched.setId).fill('');
                await snippetValueField(AdminPage, edited.setId).fill('');

                const deletes = [untouched.noteRowId, edited.noteRowId].map((rowId) =>
                    AdminPage.waitForResponse((response) =>
                        response.url().includes(`/api/snippet/${rowId}`) && response.request().method() === 'DELETE'));
                await saveSnippetDetail(AdminPage);
                for (const deleted of deletes) {
                    expect((await deleted).status()).toBe(204);
                }

                for (const rowId of [untouched.noteRowId, edited.noteRowId]) {
                    expect((await AdminApiContext.get(`./snippet/${rowId}`)).status()).toBe(404);
                }
            });

            await processDelayedCacheInvalidation(AdminApiContext);

            await test.step('German PDPs show no note, English unchanged', async () => {
                await expectPdpWithoutNote(browser, pdp(untouched), [NOTE_DE, NOTE_EN]);
                await expectPdpWithoutNote(browser, pdp(edited), [NOTE_DE, NOTE_EN, editedText]);
                // Cached empty page for the re-entry step below.
                await expectPdpWithoutNote(browser, pdp(untouched), [NOTE_DE, NOTE_EN]);
                await expectPdpNote(browser, pdp(english), NOTE_EN);
            });

            const reenteredText = `Neu: kostenloser Versand ab 60 EUR ${snippetRandomSuffix()}`;
            await test.step('re-enter German for one set in Settings > Snippets and save', async () => {
                await openSnippetDetail(AdminPage, untouched.setId, '');
                await snippetInheritanceSwitch(AdminPage, untouched.setId).click();
                await expect(snippetValueField(AdminPage, untouched.setId)).toBeEditable();
                await snippetValueField(AdminPage, untouched.setId).fill(reenteredText);

                const created = AdminPage.waitForResponse((response) =>
                    /\/api\/snippet(\?|$)/.test(response.url()) && response.request().method() === 'POST');
                await saveSnippetDetail(AdminPage);
                expect((await created).status()).toBe(204);
            });

            await processDelayedCacheInvalidation(AdminApiContext);

            await test.step('re-entered text replaces the cached empty page; other set stays empty', async () => {
                await expectPdpNote(browser, pdp(untouched), reenteredText);
                await expectPdpWithoutNote(browser, pdp(edited), [NOTE_DE, NOTE_EN, editedText, reenteredText]);
            });
        },
    );
});
