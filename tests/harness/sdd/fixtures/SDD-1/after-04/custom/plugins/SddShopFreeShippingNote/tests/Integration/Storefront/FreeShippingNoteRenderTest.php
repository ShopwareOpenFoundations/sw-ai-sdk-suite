<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Tests\Integration\Storefront;

use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;
use Shopware\Core\Content\Test\Product\ProductBuilder;
use Shopware\Core\Defaults;
use Shopware\Core\Framework\Context;
use Shopware\Core\Framework\Test\TestCaseBase\KernelLifecycleManager;
use Shopware\Core\Framework\Test\TestCaseBase\SalesChannelFunctionalTestBehaviour;
use Shopware\Core\Framework\Test\TestCaseHelper\TestBrowser;
use Shopware\Core\Framework\Uuid\Uuid;
use Shopware\Core\Test\Stub\Framework\IdsCollection;

/**
 * Renders real product detail pages through the storefront kernel and asserts the HTML.
 *
 * Markup hook (contract for the implementation): the note is
 *   <p class="sdd-free-shipping-note">TEXT</p>
 * rendered as the first element sibling right after the
 *   <div class="product-detail-price-container">
 * inside the buy widget (block buy_widget_price, appended after parent()).
 *
 * Every test builds its own sales channel(s) with a unique domain and its own products with
 * a per-test random product number prefix, so tests stay order independent and parallel safe.
 * Later ACs append their test methods here and reuse the helpers below.
 */
class FreeShippingNoteRenderTest extends TestCase
{
    use SalesChannelFunctionalTestBehaviour;

    private const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    private const NOTE_EN = 'Free shipping on orders over 50 EUR';

    private const NOTE_DE = 'Kostenloser Versand ab 50 EUR Bestellwert';

    private const NOTE_XPATH = '//*[contains(concat(" ", normalize-space(@class), " "), " sdd-free-shipping-note ")]';

    private const PRICE_CONTAINER_XPATH = '//div[contains(concat(" ", normalize-space(@class), " "), " product-detail-price-container ")]';

    private IdsCollection $ids;

    private string $runPrefix;

    protected function setUp(): void
    {
        $this->ids = new IdsCollection();
        $this->runPrefix = 'sdd-fsn-' . bin2hex(random_bytes(5));
    }

    #[Group('SDD-1-AC1')]
    public function testAc1EnglishNoteUnderPriceForProductAndVariant(): void
    {
        $first = $this->createStorefrontSalesChannel('en-GB');
        $second = $this->createStorefrontSalesChannel('en-GB');
        $salesChannelIds = [$first['id'], $second['id']];

        $simpleId = $this->createSimpleProduct('simple', $salesChannelIds);
        $variants = $this->createVariantProduct('variant', $salesChannelIds);

        // label => [product id, product number the rendered buy widget must show]
        $pages = [
            'simple product' => [$simpleId, $this->productNumber('simple')],
            'variant with own price' => [$variants['ownPrice'], $this->productNumber('variant') . '.1'],
            'variant with own and advanced price' => [$variants['advancedPrice'], $this->productNumber('variant') . '.2'],
        ];

        foreach ([$first, $second] as $index => $salesChannel) {
            $browser = $this->createStorefrontBrowser();

            foreach ($pages as $label => [$productId, $productNumber]) {
                $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $productId);
                $context = \sprintf('%s, sales channel #%d, guest', $label, $index + 1);
                static::assertStringContainsString($productNumber, $html, $context . ': wrong product rendered.');
                $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, $context);
                static::assertStringNotContainsString(self::NOTE_DE, $html, $context);
            }
        }

        $customerBrowser = $this->createStorefrontBrowser();
        $this->loginCustomerInOwnGroup($customerBrowser, $first);

        foreach ($pages as $label => [$productId, $productNumber]) {
            $html = $this->fetchProductDetailPage($customerBrowser, $first['url'], $productId);
            $context = $label . ', logged-in customer of another group';
            static::assertStringContainsString($productNumber, $html, $context . ': wrong product rendered.');
            $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, $context);
        }
    }

    /**
     * @return array{id: string, url: string, languageId: string, snippetSetId: string, countryId: string}
     */
    private function createStorefrontSalesChannel(string $locale, ?string $languageId = null): array
    {
        $languageId ??= Defaults::LANGUAGE_SYSTEM;
        $snippetSetId = $this->getSnippetSetIdForLocale($locale);
        static::assertNotNull($snippetSetId, \sprintf('No snippet set for %s in the test database.', $locale));

        $url = \sprintf('http://%s-%s.test', $this->runPrefix, bin2hex(random_bytes(4)));

        $salesChannel = $this->createSalesChannel([
            'name' => $this->runPrefix . ' storefront',
            'languageId' => $languageId,
            'snippetSetId' => $snippetSetId,
            'languages' => [['id' => $languageId]],
            'domains' => [[
                'languageId' => $languageId,
                'currencyId' => Defaults::CURRENCY,
                'snippetSetId' => $snippetSetId,
                'url' => $url,
            ]],
        ]);

        return [
            'id' => $salesChannel['id'],
            'url' => $url,
            'languageId' => $languageId,
            'snippetSetId' => $snippetSetId,
            'countryId' => $salesChannel['countryId'],
        ];
    }

    /**
     * @param list<string> $salesChannelIds
     */
    private function createSimpleProduct(string $key, array $salesChannelIds): string
    {
        $builder = (new ProductBuilder($this->ids, $this->productNumber($key), 10))
            ->price(19.99);

        foreach ($salesChannelIds as $salesChannelId) {
            $builder->visibility($salesChannelId);
        }

        $builder->write(static::getContainer());

        return $this->ids->get($this->productNumber($key));
    }

    /**
     * Parent with two variants: one with its own price, one with its own price plus an
     * advanced (rule based) price.
     *
     * @param list<string> $salesChannelIds
     *
     * @return array{parent: string, ownPrice: string, advancedPrice: string}
     */
    private function createVariantProduct(string $key, array $salesChannelIds): array
    {
        $parentNumber = $this->productNumber($key);
        $group = $parentNumber . '-color';
        $optionA = $parentNumber . '-red';
        $optionB = $parentNumber . '-blue';
        $ownPriceNumber = $parentNumber . '.1';
        $advancedPriceNumber = $parentNumber . '.2';

        $builder = (new ProductBuilder($this->ids, $parentNumber, 10))
            ->price(30.0)
            ->configuratorSetting($optionA, $group)
            ->configuratorSetting($optionB, $group)
            ->variant(
                (new ProductBuilder($this->ids, $ownPriceNumber, 10))
                    ->option($optionA, $group)
                    ->price(42.5)
                    ->build()
            )
            ->variant(
                (new ProductBuilder($this->ids, $advancedPriceNumber, 10))
                    ->option($optionB, $group)
                    ->price(55.0)
                    ->prices($parentNumber . '-rule', 49.0, 'default', null, 1, true)
                    ->build()
            );

        foreach ($salesChannelIds as $salesChannelId) {
            $builder->visibility($salesChannelId);
        }

        $builder->write(static::getContainer());

        return [
            'parent' => $this->ids->get($parentNumber),
            'ownPrice' => $this->ids->get($ownPriceNumber),
            'advancedPrice' => $this->ids->get($advancedPriceNumber),
        ];
    }

    /**
     * Creates a customer in a fresh customer group (not the sales channel default group) and
     * logs it in through the storefront login route on the given browser.
     *
     * @param array{id: string, url: string, languageId: string, snippetSetId: string, countryId: string} $salesChannel
     */
    private function loginCustomerInOwnGroup(TestBrowser $browser, array $salesChannel): string
    {
        $customerId = Uuid::randomHex();
        $email = $this->runPrefix . '-' . bin2hex(random_bytes(4)) . '@example.com';
        $password = 'shopware-' . bin2hex(random_bytes(4));
        $address = [
            'id' => Uuid::randomHex(),
            'firstName' => 'Ada',
            'lastName' => 'Lovelace',
            'street' => 'Teststrasse 1',
            'zipcode' => '12345',
            'city' => 'Berlin',
            'countryId' => $salesChannel['countryId'],
            'salutationId' => $this->getValidSalutationId(),
        ];

        static::getContainer()->get('customer.repository')->create([[
            'id' => $customerId,
            'salesChannelId' => $salesChannel['id'],
            'group' => ['id' => Uuid::randomHex(), 'name' => $this->runPrefix . ' other group'],
            'defaultBillingAddress' => $address,
            'defaultShippingAddressId' => $address['id'],
            'email' => $email,
            'password' => $password,
            'firstName' => 'Ada',
            'lastName' => 'Lovelace',
            'salutationId' => $this->getValidSalutationId(),
            'customerNumber' => $this->runPrefix . '-c',
            'active' => true,
            'guest' => false,
        ]], Context::createDefaultContext());

        $browser->request('POST', $salesChannel['url'] . '/account/login', [
            'username' => $email,
            'password' => $password,
        ]);
        static::assertLessThan(400, $browser->getResponse()->getStatusCode(), 'Storefront login request failed.');

        $browser->request('GET', $salesChannel['url'] . '/account');
        static::assertSame(200, $browser->getResponse()->getStatusCode(), 'Customer is not logged in after the login request.');

        return $customerId;
    }

    private function createStorefrontBrowser(): TestBrowser
    {
        $browser = KernelLifecycleManager::createBrowser($this->getKernel());
        $browser->followRedirects(false);

        return $browser;
    }

    private function fetchProductDetailPage(TestBrowser $browser, string $domainUrl, string $productId): string
    {
        // /detail/{id} answers 301 to the product's SEO URL on the same domain; follow it.
        $browser->followRedirects(true);
        $browser->request('GET', $domainUrl . '/detail/' . $productId);
        $browser->followRedirects(false);
        $response = $browser->getResponse();

        static::assertStringStartsWith($domainUrl . '/', $browser->getRequest()->getUri(), 'PDP redirected away from the sales channel domain.');

        static::assertSame(200, $response->getStatusCode(), \sprintf(
            'PDP %s/detail/%s did not render (Location: %s).',
            $domainUrl,
            $productId,
            (string) $response->headers->get('Location'),
        ));

        return (string) $response->getContent();
    }

    /**
     * Every buy widget price container on the page is directly followed by exactly one note
     * element with the expected text, and there is no other note on the page.
     */
    private function assertNoteRightAfterEveryPrice(string $html, string $expectedText, string $message): void
    {
        $xpath = $this->createXPath($html);
        $priceContainers = $xpath->query(self::PRICE_CONTAINER_XPATH);
        $notes = $xpath->query(self::NOTE_XPATH);
        static::assertNotFalse($priceContainers);
        static::assertNotFalse($notes);

        static::assertGreaterThan(0, $priceContainers->length, $message . ': no price container rendered.');
        static::assertSame(
            $priceContainers->length,
            $notes->length,
            $message . ': note count differs from buy widget price count.',
        );

        foreach ($priceContainers as $priceContainer) {
            $next = $xpath->query('following-sibling::*[1]', $priceContainer);
            static::assertNotFalse($next);
            $element = $next->item(0);

            static::assertInstanceOf(\DOMElement::class, $element, $message . ': nothing rendered after the price container.');
            static::assertSame('p', strtolower($element->tagName), $message . ': element after the price is not the note paragraph.');
            static::assertContains(
                'sdd-free-shipping-note',
                preg_split('/\s+/', trim($element->getAttribute('class'))) ?: [],
                $message . ': element after the price is not the note.',
            );
            static::assertSame($expectedText, trim($element->textContent), $message);
        }

        static::assertStringNotContainsString(self::SNIPPET_KEY, $html, $message . ': raw snippet key rendered.');
    }

    private function createXPath(string $html): \DOMXPath
    {
        $document = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        return new \DOMXPath($document);
    }

    private function productNumber(string $key): string
    {
        return $this->runPrefix . '-' . $key;
    }

    #[Group('SDD-1-AC2')]
    public function testAc2GermanNoteUnderPrice(): void
    {
        $germanLanguageId = $this->getDeDeLanguageId();
        $germanSetId = $this->getSnippetSetIdForLocale('de-DE');
        static::assertNotNull($germanSetId, 'No de-DE snippet set in the test database.');

        $seeded = static::getContainer()->get(\Doctrine\DBAL\Connection::class)->fetchOne(
            'SELECT `value` FROM `snippet` WHERE `snippet_set_id` = :setId AND `translation_key` = :key',
            ['setId' => Uuid::fromHexToBytes($germanSetId), 'key' => self::SNIPPET_KEY],
        );
        static::assertSame(self::NOTE_DE, $seeded, 'Seed migration did not store the exact German default in the de-DE set.');

        $euro = $this->createStorefrontSalesChannel('de-DE', $germanLanguageId);
        $pound = $this->createStorefrontSalesChannelInCurrency('de-DE', $germanLanguageId, $this->getCurrencyIdByIso('GBP'));
        $salesChannelIds = [$euro['id'], $pound['id']];

        $simpleId = $this->createSimpleProduct('ac2-simple', $salesChannelIds);
        $variants = $this->createVariantProduct('ac2-variant', $salesChannelIds);

        $pages = [
            'simple product' => [$simpleId, $this->productNumber('ac2-simple')],
            'variant' => [$variants['ownPrice'], $this->productNumber('ac2-variant') . '.1'],
        ];
        $domains = [
            'EUR domain' => [$euro, '€'],
            'GBP domain' => [$pound, '£'],
        ];

        foreach ($domains as $domainLabel => [$salesChannel, $currencySymbol]) {
            $browser = $this->createStorefrontBrowser();

            foreach ($pages as $label => [$productId, $productNumber]) {
                $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $productId);
                $context = \sprintf('%s, de-DE %s', $label, $domainLabel);

                static::assertStringContainsString($productNumber, $html, $context . ': wrong product rendered.');
                static::assertStringContainsString(
                    $currencySymbol,
                    $this->textOfFirstPriceContainer($html),
                    $context . ': price is not rendered in the domain currency.',
                );
                // Exact text match: the note keeps the fixed "50 EUR" wording in every currency (BR-3).
                $this->assertNoteRightAfterEveryPrice($html, self::NOTE_DE, $context);
                static::assertStringNotContainsString(self::NOTE_EN, $html, $context . ': English note rendered.');
            }
        }
    }

    #[Group('SDD-1-AC3')]
    public function testAc3NoteOnMerchantProductLayout(): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');

        $withBuyBoxMarker = $this->runPrefix . '-ac3-layout-with-buy-box';
        $withoutBuyBoxMarker = $this->runPrefix . '-ac3-layout-without-buy-box';
        $withBuyBoxLayoutId = $this->createMerchantProductDetailLayout('ac3-with-buy-box', $withBuyBoxMarker, 1);
        $withoutBuyBoxLayoutId = $this->createMerchantProductDetailLayout('ac3-without-buy-box', $withoutBuyBoxMarker, 0);

        $withBuyBoxProductId = $this->writeProductFromBuilder(
            (new ProductBuilder($this->ids, $this->productNumber('ac3-with'), 10))->price(19.99)->visibility($salesChannel['id']),
            ['cmsPageId' => $withBuyBoxLayoutId],
        );
        $withoutBuyBoxProductId = $this->writeProductFromBuilder(
            (new ProductBuilder($this->ids, $this->productNumber('ac3-without'), 10))->price(19.99)->visibility($salesChannel['id']),
            ['cmsPageId' => $withoutBuyBoxLayoutId],
        );

        $browser = $this->createStorefrontBrowser();

        $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $withBuyBoxProductId);
        static::assertStringContainsString($withBuyBoxMarker, $html, 'Merchant layout was not used for the product.');
        static::assertStringContainsString($this->productNumber('ac3-with'), $html, 'Wrong product rendered.');
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, 'merchant layout with buy box');
        static::assertSame(1, $this->countByXPath($html, self::NOTE_XPATH), 'merchant layout with one buy box: note count.');

        $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $withoutBuyBoxProductId);
        static::assertStringContainsString($withoutBuyBoxMarker, $html, 'Merchant layout without buy box was not used for the product.');
        static::assertSame(0, $this->countByXPath($html, self::PRICE_CONTAINER_XPATH), 'layout without buy box: unexpected price container.');
        static::assertSame(0, $this->countByXPath($html, self::NOTE_XPATH), 'layout without buy box: note rendered.');
        static::assertStringNotContainsString(self::NOTE_EN, $html, 'layout without buy box: note text rendered.');
        static::assertStringNotContainsString(self::SNIPPET_KEY, $html, 'layout without buy box: raw snippet key rendered.');
    }

    /**
     * @param array<string, mixed> $productOverrides
     */
    #[Group('SDD-1-AC4')]
    #[\PHPUnit\Framework\Attributes\DataProvider('ac4NotPurchasableCases')]
    public function testAc4NoteOnOutOfStockOrNotPurchasable(string $key, array $productOverrides, string $deliveryStateClass): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $productNumber = $this->productNumber('ac4-' . $key);
        $builder = (new ProductBuilder($this->ids, $productNumber, 10))->price(19.99)->visibility($salesChannel['id']);
        $productId = $this->writeProductFromBuilder($builder, $productOverrides);

        $html = $this->fetchProductDetailPage($this->createStorefrontBrowser(), $salesChannel['url'], $productId);

        static::assertStringContainsString($productNumber, $html, $key . ': wrong product rendered.');
        static::assertSame(
            1,
            $this->countByXPath($html, '//*[contains(concat(" ", normalize-space(@class), " "), " ' . $deliveryStateClass . ' ")]'),
            $key . ': product is not in the expected availability state ' . $deliveryStateClass . '.',
        );
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, $key);
    }

    /**
     * @return iterable<string, array{string, array<string, mixed>, string}>
     */
    public static function ac4NotPurchasableCases(): iterable
    {
        yield 'stock 0 and closeout' => ['stock-zero', ['stock' => 0, 'isCloseout' => true], 'delivery-soldout'];
        yield 'min purchase above stock' => ['min-purchase', ['stock' => 3, 'minPurchase' => 5, 'isCloseout' => true], 'delivery-soldout'];
        yield 'release date in the future' => [
            'release-date',
            ['releaseDate' => (new \DateTimeImmutable('+1 year'))->format(Defaults::STORAGE_DATE_TIME_FORMAT)],
            'delivery-preorder',
        ];
    }

    #[Group('SDD-1-AC9')]
    public function testAc9ShippingFreeProductShowsHintAndNote(): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $hintXPath = '//*[contains(concat(" ", normalize-space(@class), " "), " delivery-shipping-free ")]';

        $freeNumber = $this->productNumber('ac9-free');
        $freeId = $this->writeProductFromBuilder(
            (new ProductBuilder($this->ids, $freeNumber, 10))->price(19.99)->visibility($salesChannel['id']),
            ['shippingFree' => true],
        );
        $controlNumber = $this->productNumber('ac9-control');
        $controlId = $this->writeProductFromBuilder(
            (new ProductBuilder($this->ids, $controlNumber, 10))->price(19.99)->visibility($salesChannel['id']),
            ['shippingFree' => false],
        );

        $browser = $this->createStorefrontBrowser();

        $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $freeId);
        static::assertStringContainsString($freeNumber, $html, 'shipping free product: wrong product rendered.');
        $xpath = $this->createXPath($html);
        $hints = $xpath->query($hintXPath);
        static::assertNotFalse($hints);
        static::assertSame(1, $hints->length, 'shipping free product: stock free shipping hint missing.');
        $hint = $hints->item(0);
        static::assertInstanceOf(\DOMElement::class, $hint);
        static::assertSame('Free shipping', trim($hint->textContent), 'shipping free product: stock hint text changed.');
        static::assertStringNotContainsString('sdd-free-shipping-note', $hint->getAttribute('class'), 'stock hint replaced by the note.');
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, 'shipping free product');

        $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $controlId);
        static::assertStringContainsString($controlNumber, $html, 'control product: wrong product rendered.');
        static::assertSame(0, $this->countByXPath($html, $hintXPath), 'control product: stock free shipping hint rendered.');
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, 'control product without shipping free');
    }

    #[Group('SDD-1-AC11')]
    public function testAc11NoteInEveryBuyBox(): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $marker = $this->runPrefix . '-ac11-two-buy-boxes';
        $layoutId = $this->createMerchantProductDetailLayout('ac11-two-buy-boxes', $marker, 2);

        $simpleNumber = $this->productNumber('ac11-simple');
        $simpleId = $this->writeProductFromBuilder(
            (new ProductBuilder($this->ids, $simpleNumber, 10))->price(19.99)->visibility($salesChannel['id']),
            ['cmsPageId' => $layoutId],
        );
        $variants = $this->createVariantProduct('ac11-variant', [$salesChannel['id']]);
        static::getContainer()->get('product.repository')->update(
            [['id' => $variants['parent'], 'cmsPageId' => $layoutId]],
            Context::createDefaultContext(),
        );

        $pages = [
            'simple product' => [$simpleId, $simpleNumber],
            'first variant' => [$variants['ownPrice'], $this->productNumber('ac11-variant') . '.1'],
            // A variant switch on a PDP reloads the full page of the other variant.
            'second variant' => [$variants['advancedPrice'], $this->productNumber('ac11-variant') . '.2'],
        ];

        $browser = $this->createStorefrontBrowser();

        foreach ($pages as $label => [$productId, $productNumber]) {
            $html = $this->fetchProductDetailPage($browser, $salesChannel['url'], $productId);
            static::assertStringContainsString($marker, $html, $label . ': two buy box layout was not used.');
            static::assertStringContainsString($productNumber, $html, $label . ': wrong product rendered.');
            static::assertSame(2, $this->countByXPath($html, self::PRICE_CONTAINER_XPATH), $label . ': buy box price count.');
            static::assertSame(2, $this->countByXPath($html, self::NOTE_XPATH), $label . ': note count.');
            $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, $label);
        }
    }

    /**
     * Same as createStorefrontSalesChannel(), with the sales channel and its domain in the given currency.
     *
     * @return array{id: string, url: string, languageId: string, snippetSetId: string, countryId: string}
     */
    private function createStorefrontSalesChannelInCurrency(string $locale, string $languageId, string $currencyId): array
    {
        $snippetSetId = $this->getSnippetSetIdForLocale($locale);
        static::assertNotNull($snippetSetId, \sprintf('No snippet set for %s in the test database.', $locale));

        $url = \sprintf('http://%s-%s.test', $this->runPrefix, bin2hex(random_bytes(4)));

        $salesChannel = $this->createSalesChannel([
            'name' => $this->runPrefix . ' storefront ' . $currencyId,
            'languageId' => $languageId,
            'currencyId' => $currencyId,
            'snippetSetId' => $snippetSetId,
            'languages' => [['id' => $languageId]],
            'domains' => [[
                'languageId' => $languageId,
                'currencyId' => $currencyId,
                'snippetSetId' => $snippetSetId,
                'url' => $url,
            ]],
        ]);

        return [
            'id' => $salesChannel['id'],
            'url' => $url,
            'languageId' => $languageId,
            'snippetSetId' => $snippetSetId,
            'countryId' => $salesChannel['countryId'],
        ];
    }

    /**
     * Writes the builder's product with extra fields the builder has no setter for.
     *
     * @param array<string, mixed> $overrides
     */
    private function writeProductFromBuilder(ProductBuilder $builder, array $overrides): string
    {
        $payload = array_replace($builder->build(), $overrides);
        static::getContainer()->get('product.repository')->create([$payload], Context::createDefaultContext());
        $builder->writeDependencies(static::getContainer());

        return $payload['id'];
    }

    /**
     * A merchant-built product_detail layout: a text block carrying a unique marker, then
     * $buyBoxCount gallery/buy-box blocks, the way the stock layout editor stores them.
     */
    private function createMerchantProductDetailLayout(string $key, string $marker, int $buyBoxCount): string
    {
        $layoutId = $this->ids->create($this->runPrefix . '-layout-' . $key);

        $blocks = [[
            'type' => 'text',
            'position' => 0,
            'sectionPosition' => 'main',
            'slots' => [[
                'type' => 'text',
                'slot' => 'content',
                'config' => ['content' => ['source' => 'static', 'value' => '<p>' . $marker . '</p>']],
            ]],
        ]];

        for ($index = 0; $index < $buyBoxCount; ++$index) {
            $blocks[] = [
                'type' => 'gallery-buybox',
                'position' => $index + 1,
                'sectionPosition' => 'main',
                'slots' => [
                    ['type' => 'image-gallery', 'slot' => 'left'],
                    ['type' => 'buy-box', 'slot' => 'right'],
                ],
            ];
        }

        static::getContainer()->get('cms_page.repository')->create([[
            'id' => $layoutId,
            'name' => $this->runPrefix . ' ' . $key,
            'type' => 'product_detail',
            'sections' => [[
                'type' => 'default',
                'position' => 0,
                'blocks' => $blocks,
            ]],
        ]], Context::createDefaultContext());

        return $layoutId;
    }

    private function countByXPath(string $html, string $expression): int
    {
        $nodes = $this->createXPath($html)->query($expression);
        static::assertNotFalse($nodes);

        return $nodes->length;
    }

    private function textOfFirstPriceContainer(string $html): string
    {
        $nodes = $this->createXPath($html)->query(self::PRICE_CONTAINER_XPATH);
        static::assertNotFalse($nodes);
        $node = $nodes->item(0);
        static::assertNotNull($node, 'No price container rendered.');

        return trim($node->textContent);
    }

    /**
     * Offcanvas cart, cart page, confirm page, finish page, the order confirmation mail and the
     * invoice HTML carry no note. Negative control: the same product's PDP shows the note and the
     * marker counter used for every assertion finds it there.
     */
    #[Group('SDD-1-AC7')]
    public function testAc7NoNoteInCartCheckoutMailDocument(): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $productId = $this->createSimpleProduct('ac7-cart', [$salesChannel['id']]);
        $productNumber = $this->productNumber('ac7-cart');
        $url = $salesChannel['url'];
        $browser = $this->createStorefrontBrowser();

        $pdp = $this->fetchProductDetailPage($browser, $url, $productId);
        $this->assertNoteRightAfterEveryPrice($pdp, self::NOTE_EN, 'AC-7 control PDP');
        static::assertGreaterThan(0, $this->countFreeShippingNoteMarkers($pdp), 'Control: marker counter must detect the note on the PDP.');

        $customerId = $this->loginCustomerInOwnGroup($browser, $salesChannel);
        $browser->request('POST', $url . '/checkout/line-item/add', [
            'redirectTo' => 'frontend.checkout.cart.page',
            'lineItems' => [$productId => [
                'id' => $productId,
                'type' => 'product',
                'referencedId' => $productId,
                'quantity' => 1,
                'stackable' => 1,
                'removable' => 1,
            ]],
        ]);
        static::assertLessThan(400, $browser->getResponse()->getStatusCode(), 'Add to cart failed.');

        $pages = [
            'offcanvas cart' => ['/checkout/offcanvas', true],
            'cart page' => ['/checkout/cart', false],
            'confirm page' => ['/checkout/confirm', false],
        ];
        foreach ($pages as $label => [$path, $xhr]) {
            $html = $this->fetchAc7Page($browser, $url . $path, $xhr);
            static::assertStringContainsString($productNumber, $html, $label . ': cart line item not rendered.');
            $this->assertNoFreeShippingNoteMarker($html, $label);
        }

        /** @var list<\Symfony\Component\Mime\Email> $mails */
        $mails = [];
        $listener = static function (\Shopware\Core\Content\MailTemplate\Service\Event\MailBeforeSentEvent $event) use (&$mails): void {
            $mails[] = $event->getMessage();
        };
        $dispatcher = static::getContainer()->get('event_dispatcher');
        $dispatcher->addListener(\Shopware\Core\Content\MailTemplate\Service\Event\MailBeforeSentEvent::class, $listener);

        // The order is placed through CartService::order() (same CheckoutOrderPlacedEvent, flow and
        // mail as the storefront), not POST /checkout/order: in the test env the payment token signer
        // rejects the short APP_SECRET of .env.test (lcobucci InvalidKeyProvided, 104 bits).
        try {
            $orderId = $this->placeAc7Order($salesChannel['id'], $customerId, $productId);
        } finally {
            $dispatcher->removeListener(\Shopware\Core\Content\MailTemplate\Service\Event\MailBeforeSentEvent::class, $listener);
        }

        $finish = $this->fetchAc7Page($browser, $url . '/checkout/finish?orderId=' . $orderId, false);
        $this->assertNoFreeShippingNoteMarker($finish, 'finish page');

        $order = static::getContainer()->get('order.repository')
            ->search(new \Shopware\Core\Framework\DataAbstractionLayer\Search\Criteria([$orderId]), Context::createDefaultContext())
            ->first();
        static::assertInstanceOf(\Shopware\Core\Checkout\Order\OrderEntity::class, $order);

        static::assertNotSame([], $mails, 'No order confirmation mail was rendered for the placed order.');
        $orderMailFound = false;
        foreach ($mails as $index => $mail) {
            $body = (string) $mail->getHtmlBody() . "\n" . (string) $mail->getTextBody();
            $orderMailFound = $orderMailFound || str_contains($body, (string) $order->getOrderNumber());
            $this->assertNoFreeShippingNoteMarker($body, 'mail #' . $index . ' (' . (string) $mail->getSubject() . ')');
        }
        static::assertTrue($orderMailFound, 'No captured mail carries the order number, so the order confirmation mail was not checked.');

        $invoice = static::getContainer()->get(\Shopware\Core\Checkout\Document\Service\DocumentGenerator::class)->preview(
            'invoice',
            new \Shopware\Core\Checkout\Document\Struct\DocumentGenerateOperation($orderId, \Shopware\Core\Checkout\Document\Service\HtmlRenderer::FILE_EXTENSION, [], null, false, true),
            (string) $order->getDeepLinkCode(),
            Context::createDefaultContext(),
        );
        $invoiceHtml = $invoice->getContent();
        static::assertStringContainsString($productNumber, $invoiceHtml, 'Invoice HTML does not list the ordered product.');
        $this->assertNoFreeShippingNoteMarker($invoiceHtml, 'invoice HTML');
    }

    /**
     * BR-1: the note is text only. Shipping costs equal the configured shipping method price
     * (baseline) for a normal product and stay 0 for a shippingFree product, while the note is shown
     * on both PDPs.
     */
    #[Group('SDD-1-AC7')]
    public function testAc7ShippingCostsUnchanged(): void
    {
        $baseline = 4.99;
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $shippingMethodId = $this->createAc7ShippingMethod($baseline);
        static::getContainer()->get('sales_channel.repository')->update([[
            'id' => $salesChannel['id'],
            'shippingMethodId' => $shippingMethodId,
            'shippingMethods' => [['id' => $shippingMethodId]],
        ]], Context::createDefaultContext());

        $normalId = $this->createSimpleProduct('ac7-ship-normal', [$salesChannel['id']]);
        $freeId = $this->createSimpleProduct('ac7-ship-free', [$salesChannel['id']]);
        static::getContainer()->get('product.repository')->update([['id' => $freeId, 'shippingFree' => true]], Context::createDefaultContext());

        $browser = $this->createStorefrontBrowser();
        foreach (['normal' => $normalId, 'shippingFree' => $freeId] as $label => $productId) {
            $this->assertNoteRightAfterEveryPrice($this->fetchProductDetailPage($browser, $salesChannel['url'], $productId), self::NOTE_EN, 'AC-7 ' . $label . ' PDP');
        }

        static::assertEqualsWithDelta($baseline, $this->ac7ShippingTotal($salesChannel['id'], $shippingMethodId, $normalId), 0.001, 'Shipping total differs from the configured baseline.');
        static::assertEqualsWithDelta(0.0, $this->ac7ShippingTotal($salesChannel['id'], $shippingMethodId, $freeId), 0.001, 'shippingFree product must keep zero shipping costs.');
    }

    /**
     * Buy boxes on a category (product_list) layout and on a landing page layout render the buy
     * widget (price container present) but no note; the buy-box variant switch ajax response neither.
     * Negative control: the same products' PDPs show the note.
     */
    #[Group('SDD-1-AC8')]
    public function testAc8NoNoteInBuyBoxOnCategoryAndLandingLayout(): void
    {
        $salesChannel = $this->createStorefrontSalesChannel('en-GB');
        $url = $salesChannel['url'];
        $simpleId = $this->createSimpleProduct('ac8-simple', [$salesChannel['id']]);
        $variants = $this->createVariantProduct('ac8-variant', [$salesChannel['id']]);
        $browser = $this->createStorefrontBrowser();

        foreach ([$simpleId, $variants['ownPrice']] as $productId) {
            $pdp = $this->fetchProductDetailPage($browser, $url, $productId);
            $this->assertNoteRightAfterEveryPrice($pdp, self::NOTE_EN, 'AC-8 control PDP');
            static::assertGreaterThan(0, $this->countFreeShippingNoteMarkers($pdp));
        }

        $context = Context::createDefaultContext();
        [$listLayoutId] = $this->createAc8BuyBoxLayout('product_list', $simpleId);
        [$landingLayoutId, $landingSlotId] = $this->createAc8BuyBoxLayout('landingpage', $simpleId);

        $rootId = Uuid::randomHex();
        $categoryId = Uuid::randomHex();
        static::getContainer()->get('category.repository')->create([[
            'id' => $rootId,
            'name' => $this->runPrefix . ' ac8 root',
            'active' => true,
            'children' => [[
                'id' => $categoryId,
                'name' => $this->runPrefix . ' ac8 category',
                'active' => true,
                'visible' => true,
                'cmsPageId' => $listLayoutId,
            ]],
        ]], $context);
        static::getContainer()->get('sales_channel.repository')->update([[
            'id' => $salesChannel['id'],
            'navigationCategoryId' => $rootId,
        ]], $context);

        $landingPageId = Uuid::randomHex();
        static::getContainer()->get('landing_page.repository')->create([[
            'id' => $landingPageId,
            'name' => $this->runPrefix . ' ac8 landing',
            'url' => $this->runPrefix . '-ac8-landing',
            'active' => true,
            'cmsPageId' => $landingLayoutId,
            'salesChannels' => [['id' => $salesChannel['id']]],
        ]], $context);

        $pages = [
            'category buy box (product_list)' => [$url . '/navigation/' . $categoryId, false],
            'landing page buy box' => [$url . '/landingPage/' . $landingPageId, false],
        ];
        foreach ($pages as $label => [$pageUrl, $xhr]) {
            $html = $this->fetchAc7Page($browser, $pageUrl, $xhr);
            static::assertStringContainsString($this->productNumber('ac8-simple'), $html, $label . ': buy box product not rendered.');
            static::assertGreaterThan(0, $this->countPriceContainers($html), $label . ': buy widget price not rendered.');
            $this->assertNoFreeShippingNoteMarker($html, $label);
        }

        $group = $this->productNumber('ac8-variant') . '-color';
        $switchUrl = $url . '/widgets/cms/buybox/' . $variants['parent'] . '/switch?' . http_build_query([
            'elementId' => $landingSlotId,
            'switched' => $this->ids->get($group),
            'options' => json_encode([$this->ids->get($group) => $this->ids->get($this->productNumber('ac8-variant') . '-red')], \JSON_THROW_ON_ERROR),
        ]);
        $switch = $this->fetchAc7Page($browser, $switchUrl, true);
        static::assertStringContainsString($this->productNumber('ac8-variant') . '.1', $switch, 'Buy box switch did not render the variant.');
        static::assertGreaterThan(0, $this->countPriceContainers($switch), 'Buy box switch rendered no price.');
        $this->assertNoFreeShippingNoteMarker($switch, 'buy box variant switch ajax');
    }

    /**
     * A new language with its own new snippet set (nl-NL), and the German language on a new de-AT
     * set, have no own note row: no note, no raw key, no English or German text. Control: an en-GB
     * domain shows the note for the same product.
     */
    #[Group('SDD-1-AC10')]
    public function testAc10NewLanguageWithoutTextShowsNothing(): void
    {
        $context = Context::createDefaultContext();
        $connection = static::getContainer()->get(\Doctrine\DBAL\Connection::class);
        $localeId = $connection->fetchOne('SELECT LOWER(HEX(id)) FROM locale WHERE code = :code', ['code' => 'nl-NL']);
        static::assertIsString($localeId, 'Locale nl-NL missing in the test database.');

        $dutchLanguageId = Uuid::randomHex();
        static::getContainer()->get('language.repository')->create([[
            'id' => $dutchLanguageId,
            'name' => $this->runPrefix . ' Nederlands',
            'localeId' => $localeId,
            'translationCodeId' => $localeId,
        ]], $context);

        $sets = [];
        foreach (['nl-NL', 'de-AT'] as $iso) {
            $sets[$iso] = Uuid::randomHex();
            static::getContainer()->get('snippet_set.repository')->create([[
                'id' => $sets[$iso],
                'name' => $this->runPrefix . ' ' . $iso,
                'iso' => $iso,
                'baseFile' => 'messages.' . $iso,
            ]], $context);
        }

        $english = $this->createStorefrontSalesChannel('en-GB');
        $dutch = $this->createAc10SalesChannel($dutchLanguageId, $sets['nl-NL']);
        $austrian = $this->createAc10SalesChannel($this->getDeDeLanguageId(), $sets['de-AT']);
        $productId = $this->createSimpleProduct('ac10', [$english['id'], $dutch['id'], $austrian['id']]);
        $productNumber = $this->productNumber('ac10');
        $browser = $this->createStorefrontBrowser();

        $control = $this->fetchProductDetailPage($browser, $english['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($control, self::NOTE_EN, 'AC-10 control en-GB PDP');

        foreach (['nl-NL language and set' => $dutch['url'], 'German language on de-AT set' => $austrian['url']] as $label => $domainUrl) {
            $html = $this->fetchProductDetailPage($browser, $domainUrl, $productId);
            static::assertStringContainsString($productNumber, $html, $label . ': wrong product rendered.');
            static::assertGreaterThan(0, $this->countPriceContainers($html), $label . ': no price container rendered.');
            $this->assertNoFreeShippingNoteMarker($html, $label);
        }
    }

    /**
     * Counts note wrappers plus every occurrence of the English text, German text and raw key.
     */
    private function countFreeShippingNoteMarkers(string $html): int
    {
        $nodes = $this->createXPath($html)->query(self::NOTE_XPATH);
        static::assertNotFalse($nodes);

        return $nodes->length
            + substr_count($html, self::NOTE_EN)
            + substr_count($html, self::NOTE_DE)
            + substr_count($html, self::SNIPPET_KEY);
    }

    private function assertNoFreeShippingNoteMarker(string $html, string $message): void
    {
        static::assertNotSame('', trim($html), $message . ': empty response.');
        static::assertSame(0, $this->countFreeShippingNoteMarkers($html), $message . ': free shipping note, its text or its raw key found.');
    }

    private function countPriceContainers(string $html): int
    {
        $nodes = $this->createXPath($html)->query(self::PRICE_CONTAINER_XPATH);
        static::assertNotFalse($nodes);

        return $nodes->length;
    }

    private function fetchAc7Page(TestBrowser $browser, string $pageUrl, bool $xmlHttpRequest): string
    {
        $server = $xmlHttpRequest ? ['HTTP_X_REQUESTED_WITH' => 'XMLHttpRequest'] : [];
        // Technical URLs (/landingPage/{id}, /navigation/{id}) answer 301 to their SEO URL on the same domain.
        $browser->followRedirects(true);
        $browser->request('GET', $pageUrl, [], [], $server);
        $browser->followRedirects(false);
        $response = $browser->getResponse();
        static::assertSame(200, $response->getStatusCode(), \sprintf('%s answered %d (Location: %s).', $pageUrl, $response->getStatusCode(), (string) $response->headers->get('Location')));

        return (string) $response->getContent();
    }

    private function placeAc7Order(string $salesChannelId, string $customerId, string $productId): string
    {
        $token = Uuid::randomHex();
        $salesChannelContext = static::getContainer()->get(\Shopware\Core\System\SalesChannel\Context\SalesChannelContextFactory::class)->create(
            $token,
            $salesChannelId,
            [\Shopware\Core\System\SalesChannel\Context\SalesChannelContextService::CUSTOMER_ID => $customerId],
        );
        $cartService = static::getContainer()->get(\Shopware\Core\Checkout\Cart\SalesChannel\CartService::class);
        $lineItem = (new \Shopware\Core\Checkout\Cart\LineItem\LineItem($productId, \Shopware\Core\Checkout\Cart\LineItem\LineItem::PRODUCT_LINE_ITEM_TYPE, $productId, 1))
            ->setStackable(true)
            ->setRemovable(true);
        $cart = $cartService->add($cartService->getCart($token, $salesChannelContext), $lineItem, $salesChannelContext);

        return $cartService->order($cart, $salesChannelContext, new \Shopware\Core\Framework\Validation\DataBag\RequestDataBag(['tos' => true]));
    }

    private function createAc7ShippingMethod(float $gross): string
    {
        $id = Uuid::randomHex();
        static::getContainer()->get('shipping_method.repository')->create([[
            'id' => $id,
            'name' => $this->runPrefix . ' ac7 shipping',
            'technicalName' => 'shipping_' . str_replace('-', '_', $this->runPrefix) . '_ac7',
            'active' => true,
            'taxType' => 'auto',
            'deliveryTime' => ['id' => Uuid::randomHex(), 'name' => $this->runPrefix . ' 1-3 days', 'min' => 1, 'max' => 3, 'unit' => 'day'],
            'prices' => [[
                'id' => Uuid::randomHex(),
                'calculation' => 1,
                'quantityStart' => 1,
                'currencyPrice' => [[
                    'currencyId' => Defaults::CURRENCY,
                    'gross' => $gross,
                    'net' => round($gross / 1.19, 2),
                    'linked' => false,
                ]],
            ]],
        ]], Context::createDefaultContext());

        return $id;
    }

    private function ac7ShippingTotal(string $salesChannelId, string $shippingMethodId, string $productId): float
    {
        $token = Uuid::randomHex();
        $salesChannelContext = static::getContainer()->get(\Shopware\Core\System\SalesChannel\Context\SalesChannelContextFactory::class)->create(
            $token,
            $salesChannelId,
            [\Shopware\Core\System\SalesChannel\Context\SalesChannelContextService::SHIPPING_METHOD_ID => $shippingMethodId],
        );
        static::assertSame($shippingMethodId, $salesChannelContext->getShippingMethod()->getId(), 'Test shipping method not selected.');

        $cartService = static::getContainer()->get(\Shopware\Core\Checkout\Cart\SalesChannel\CartService::class);
        $lineItem = (new \Shopware\Core\Checkout\Cart\LineItem\LineItem($productId, \Shopware\Core\Checkout\Cart\LineItem\LineItem::PRODUCT_LINE_ITEM_TYPE, $productId, 1))
            ->setStackable(true)
            ->setRemovable(true);
        $cart = $cartService->add($cartService->getCart($token, $salesChannelContext), $lineItem, $salesChannelContext);

        static::assertTrue($cart->has($productId), 'Product not in the cart.');
        static::assertCount(1, $cart->getDeliveries(), 'Cart has no delivery.');

        return $cart->getShippingCosts()->getTotalPrice();
    }

    /**
     * @return array{0: string, 1: string} layout id, buy-box slot id
     */
    private function createAc8BuyBoxLayout(string $type, string $productId): array
    {
        $layoutId = Uuid::randomHex();
        $slotId = Uuid::randomHex();
        static::getContainer()->get('cms_page.repository')->create([[
            'id' => $layoutId,
            'name' => $this->runPrefix . ' ac8 ' . $type,
            'type' => $type,
            'sections' => [[
                'type' => 'default',
                'position' => 0,
                'blocks' => [[
                    'type' => 'text',
                    'position' => 0,
                    'sectionPosition' => 'main',
                    'slots' => [[
                        'id' => $slotId,
                        'type' => 'buy-box',
                        'slot' => 'content',
                        'config' => ['product' => ['source' => 'static', 'value' => $productId]],
                    ]],
                ]],
            ]],
        ]], Context::createDefaultContext());

        return [$layoutId, $slotId];
    }

    /**
     * @return array{id: string, url: string}
     */
    private function createAc10SalesChannel(string $languageId, string $snippetSetId): array
    {
        $url = \sprintf('http://%s-ac10-%s.test', $this->runPrefix, bin2hex(random_bytes(4)));
        $salesChannel = $this->createSalesChannel([
            'name' => $this->runPrefix . ' ac10 storefront',
            'languageId' => $languageId,
            'snippetSetId' => $snippetSetId,
            'languages' => [['id' => $languageId]],
            'domains' => [[
                'languageId' => $languageId,
                'currencyId' => Defaults::CURRENCY,
                'snippetSetId' => $snippetSetId,
                'url' => $url,
            ]],
        ]);

        return ['id' => $salesChannel['id'], 'url' => $url];
    }

    /**
     * Warmed HTTP cache, stock snippet save, delayed invalidation processed, same PDP URL again:
     * the new English text is shown (escaped), the German page keeps its own text.
     */
    #[Group('SDD-1-AC5')]
    public function testAc5ChangedEnglishSnippetShown(): void
    {
        $englishSetId = $this->createEditableNoteSnippetSet('en-GB', self::NOTE_EN);
        $germanSetId = $this->createEditableNoteSnippetSet('de-DE', self::NOTE_DE);
        $english = $this->createSalesChannelOnSnippetSet(Defaults::LANGUAGE_SYSTEM, $englishSetId, 'ac5-en');
        $german = $this->createSalesChannelOnSnippetSet($this->getDeDeLanguageId(), $germanSetId, 'ac5-de');
        $productId = $this->createSimpleProduct('ac5', [$english['id'], $german['id']]);

        foreach ([[$english, self::NOTE_EN], [$german, self::NOTE_DE]] as [$salesChannel, $text]) {
            $this->fetchPdpAsGuestWithCacheStatus($salesChannel['url'], $productId);
            [$html, $cacheStatus] = $this->fetchPdpAsGuestWithCacheStatus($salesChannel['url'], $productId);
            static::assertStringContainsString('fresh', $cacheStatus, 'Precondition: the PDP must be served from the HTTP cache once warmed.');
            $this->assertNoteRightAfterEveryPrice($html, $text, 'warmed PDP before the edit');
        }

        // No bare "&": the DAL HTML sanitizer of snippet.value stores it as "&amp;" (stock write behaviour).
        $newText = 'Versandkostenfrei ✓ für Bestellungen über 50 € <b>jetzt</b> "heute" ' . bin2hex(random_bytes(3));
        static::getContainer()->get('snippet.repository')->update(
            [['id' => $this->findNoteSnippetId($englishSetId), 'value' => $newText, 'author' => 'user/admin']],
            Context::createDefaultContext(),
        );
        $this->runDelayedCacheInvalidation();

        [$html, $cacheStatus] = $this->fetchPdpAsGuestWithCacheStatus($english['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($html, $newText, 'English PDP after the snippet edit (HTTP cache: ' . $cacheStatus . ')');
        static::assertStringNotContainsString(self::NOTE_EN, $html, 'Old English text still rendered.');
        static::assertStringContainsString('&lt;b&gt;jetzt&lt;/b&gt;', $html, 'HTML in the snippet value must be escaped.');
        static::assertStringNotContainsString('<b>jetzt</b>', $html, 'HTML in the snippet value rendered unescaped.');

        [$html] = $this->fetchPdpAsGuestWithCacheStatus($german['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_DE, 'German PDP after the English edit');
        static::assertStringNotContainsString('Versandkostenfrei ✓', $html, 'English edit leaked into the German set.');
    }

    /**
     * Warmed PDPs; the German row is cleared (DAL delete, as the Administration does) for an
     * untouched default and for a previously edited value in one batch, together with an
     * unrelated row; delayed invalidation processed, never a full cache flush. Both German
     * pages lose the note, English and an unrelated German set keep theirs; re-entry shows the
     * new text on the previously cached empty page.
     */
    #[Group('SDD-1-AC6')]
    public function testAc6EmptiedGermanSnippetHidesNote(): void
    {
        $germanLanguageId = $this->getDeDeLanguageId();
        $englishSetId = $this->createEditableNoteSnippetSet('en-GB', self::NOTE_EN);
        $untouchedSetId = $this->createEditableNoteSnippetSet('de-DE', self::NOTE_DE);
        $editedSetId = $this->createEditableNoteSnippetSet('de-DE', self::NOTE_DE);
        $controlSetId = $this->createEditableNoteSnippetSet('de-DE', self::NOTE_DE);

        $english = $this->createSalesChannelOnSnippetSet(Defaults::LANGUAGE_SYSTEM, $englishSetId, 'ac6-en');
        $untouched = $this->createSalesChannelOnSnippetSet($germanLanguageId, $untouchedSetId, 'ac6-de-untouched');
        $edited = $this->createSalesChannelOnSnippetSet($germanLanguageId, $editedSetId, 'ac6-de-edited');
        $control = $this->createSalesChannelOnSnippetSet($germanLanguageId, $controlSetId, 'ac6-de-control');
        $productId = $this->createSimpleProduct('ac6', [$english['id'], $untouched['id'], $edited['id'], $control['id']]);

        $editedText = 'Versand gratis ✓ ab 40 € ' . bin2hex(random_bytes(3));
        static::getContainer()->get('snippet.repository')->update(
            [['id' => $this->findNoteSnippetId($editedSetId), 'value' => $editedText, 'author' => 'user/admin']],
            Context::createDefaultContext(),
        );
        $this->runDelayedCacheInvalidation();

        $expected = [
            'en-GB' => [$english, self::NOTE_EN],
            'de-DE untouched default' => [$untouched, self::NOTE_DE],
            'de-DE previously edited' => [$edited, $editedText],
            'de-DE unrelated set' => [$control, self::NOTE_DE],
        ];
        foreach ($expected as $label => [$salesChannel, $text]) {
            $this->fetchPdpAsGuestWithCacheStatus($salesChannel['url'], $productId);
            [$html, $cacheStatus] = $this->fetchPdpAsGuestWithCacheStatus($salesChannel['url'], $productId);
            static::assertStringContainsString('fresh', $cacheStatus, $label . ': precondition, warmed PDP must come from the HTTP cache.');
            $this->assertNoteRightAfterEveryPrice($html, $text, $label . ' warmed');
        }

        // One batch delete: both German note rows plus an unrelated row of the English set.
        $unrelatedEnglishRowId = $this->findSnippetId($englishSetId, 'sddShopFreeShippingNote.unrelatedKey');
        static::getContainer()->get('snippet.repository')->delete([
            ['id' => $this->findNoteSnippetId($untouchedSetId)],
            ['id' => $this->findNoteSnippetId($editedSetId)],
            ['id' => $unrelatedEnglishRowId],
        ], Context::createDefaultContext());
        $this->runDelayedCacheInvalidation();

        foreach (['de-DE untouched default' => $untouched, 'de-DE previously edited' => $edited] as $label => $salesChannel) {
            [$html, $cacheStatus] = $this->fetchPdpAsGuestWithCacheStatus($salesChannel['url'], $productId);
            $message = \sprintf('%s after clearing (HTTP cache: %s)', $label, $cacheStatus);
            static::assertSame(0, $this->countByXPath($html, self::NOTE_XPATH), $message . ': cached German note survived the deletion.');
            static::assertGreaterThan(0, $this->countByXPath($html, self::PRICE_CONTAINER_XPATH), $message . ': no price rendered.');
            static::assertStringNotContainsString(self::NOTE_DE, $html, $message . ': German default rendered.');
            static::assertStringNotContainsString($editedText, $html, $message . ': old edited value rendered.');
            static::assertStringNotContainsString(self::NOTE_EN, $html, $message . ': English replacement rendered.');
            static::assertStringNotContainsString(self::SNIPPET_KEY, $html, $message . ': raw key rendered.');
        }

        [$html] = $this->fetchPdpAsGuestWithCacheStatus($english['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_EN, 'en-GB after the German clear');
        [$html] = $this->fetchPdpAsGuestWithCacheStatus($control['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($html, self::NOTE_DE, 'unrelated de-DE set after the German clear');

        // The empty page is cached now; re-entry through a stock snippet insert must replace it.
        [, $cacheStatus] = $this->fetchPdpAsGuestWithCacheStatus($untouched['url'], $productId);
        static::assertStringContainsString('fresh', $cacheStatus, 'Precondition: empty German page served from the HTTP cache.');

        $reenteredText = 'Neu: kostenloser Versand ab 60 EUR ' . bin2hex(random_bytes(3));
        static::getContainer()->get('snippet.repository')->create([[
            'id' => Uuid::randomHex(),
            'setId' => $untouchedSetId,
            'translationKey' => self::SNIPPET_KEY,
            'value' => $reenteredText,
            'author' => 'user/admin',
        ]], Context::createDefaultContext());
        $this->runDelayedCacheInvalidation();

        [$html] = $this->fetchPdpAsGuestWithCacheStatus($untouched['url'], $productId);
        $this->assertNoteRightAfterEveryPrice($html, $reenteredText, 'de-DE after re-entry');
        [$html] = $this->fetchPdpAsGuestWithCacheStatus($edited['url'], $productId);
        static::assertSame(0, $this->countByXPath($html, self::NOTE_XPATH), 'Re-entry in one set must not bring the note back in another set.');
    }

    /**
     * Own snippet set per test (rolled back with the test transaction) carrying the seeded note
     * row plus one unrelated row, so no test mutates the shared BASE sets.
     */
    private function createEditableNoteSnippetSet(string $iso, string $note): string
    {
        $setId = Uuid::randomHex();
        static::getContainer()->get('snippet_set.repository')->create([[
            'id' => $setId,
            'name' => $this->runPrefix . ' snippets ' . $iso . ' ' . $setId,
            'iso' => $iso,
            'baseFile' => 'messages.' . $iso,
            'snippets' => [
                ['translationKey' => self::SNIPPET_KEY, 'value' => $note, 'author' => 'SddShopFreeShippingNote'],
                ['translationKey' => 'sddShopFreeShippingNote.unrelatedKey', 'value' => 'unrelated', 'author' => 'sdd-test'],
            ],
        ]], Context::createDefaultContext());

        return $setId;
    }

    /**
     * @return array{id: string, url: string}
     */
    private function createSalesChannelOnSnippetSet(string $languageId, string $snippetSetId, string $label): array
    {
        $url = \sprintf('http://%s-%s-%s.test', $this->runPrefix, $label, bin2hex(random_bytes(4)));
        $salesChannel = $this->createSalesChannel([
            'name' => $this->runPrefix . ' ' . $label,
            'languageId' => $languageId,
            'snippetSetId' => $snippetSetId,
            'languages' => [['id' => $languageId]],
            'domains' => [[
                'languageId' => $languageId,
                'currencyId' => Defaults::CURRENCY,
                'snippetSetId' => $snippetSetId,
                'url' => $url,
            ]],
        ]);

        return ['id' => $salesChannel['id'], 'url' => $url];
    }

    /**
     * Guest request (fresh cookie jar) through the HTTP cache kernel. The test client runs
     * with kernel reboot disabled, so kernel.reset services (request-local memoization) are
     * reset here, as at the start of a new PHP-FPM request or a worker-mode kernel reset.
     * This resets service state only; it does not touch any cache pool.
     *
     * @return array{0: string, 1: string} HTML and the X-Symfony-Cache trace of the final response
     */
    private function fetchPdpAsGuestWithCacheStatus(string $domainUrl, string $productId): array
    {
        static::getContainer()->get('services_resetter')->reset();
        $browser = $this->createStorefrontBrowser();
        $browser->getCookieJar()->clear();
        $html = $this->fetchProductDetailPage($browser, $domainUrl, $productId);

        return [$html, (string) $browser->getResponse()->headers->get('X-Symfony-Cache')];
    }

    /**
     * Processes the stored delayed cache invalidations exactly like the scheduled
     * InvalidateCacheTask and DELETE /api/_action/cache-delayed do. No full cache flush.
     */
    private function runDelayedCacheInvalidation(): void
    {
        static::getContainer()->get(\Shopware\Core\Framework\Adapter\Cache\CacheInvalidator::class)->invalidateExpired();
    }

    private function findNoteSnippetId(string $setId): string
    {
        return $this->findSnippetId($setId, self::SNIPPET_KEY);
    }

    private function findSnippetId(string $setId, string $translationKey): string
    {
        $id = static::getContainer()->get(\Doctrine\DBAL\Connection::class)->fetchOne(
            'SELECT LOWER(HEX(id)) FROM snippet WHERE snippet_set_id = :setId AND translation_key = :key',
            ['setId' => Uuid::fromHexToBytes($setId), 'key' => $translationKey],
        );
        static::assertIsString($id, \sprintf('No snippet row %s in set %s.', $translationKey, $setId));

        return $id;
    }
}
