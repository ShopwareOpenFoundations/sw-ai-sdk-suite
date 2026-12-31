<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Tests\Unit\Snippet;

use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;
use SddShop\FreeShippingNote\Snippet\FreeShippingNoteResolver;
use Shopware\Core\Framework\Adapter\Cache\CacheTagCollector;
use Shopware\Core\Framework\Adapter\Translation\Translator;
use Shopware\Core\Framework\Context;
use Shopware\Core\Framework\Uuid\Uuid;
use Shopware\Core\Framework\Test\TestCaseBase\DatabaseTransactionBehaviour;
use Shopware\Core\Framework\Test\TestCaseBase\KernelTestBehaviour;
use Shopware\Core\Test\Stub\EventDispatcher\CollectingEventDispatcher;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Contract under test:
 *   new FreeShippingNoteResolver(Connection $connection, Translator $translator, CacheTagCollector $cacheTagCollector)
 *   FreeShippingNoteResolver::resolve(): ?string
 *
 * The resolver is a DBAL adapter, so the Connection is the real test database connection
 * (never a Connection mock). Only the Translator (active snippet set id) is stubbed and the
 * CacheTagCollector is a real instance on a collecting dispatcher, so no kernel request is needed.
 *
 * Shared helpers (snippetSetIdsForIso, createResolver) are meant to be reused by the
 * AC-5, AC-6 and AC-10 tests appended to this class.
 */
#[CoversClass(FreeShippingNoteResolver::class)]
class FreeShippingNoteResolverTest extends TestCase
{
    use DatabaseTransactionBehaviour;
    use KernelTestBehaviour;

    private const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    private const NOTE_EN = 'Free shipping on orders over 50 EUR';

    private const NOTE_DE = 'Kostenloser Versand ab 50 EUR Bestellwert';

    #[Group('SDD-1-AC1')]
    public function testAc1ReturnsSeededEnglishText(): void
    {
        $englishSetIds = $this->snippetSetIdsForIso('en-GB');
        static::assertNotSame([], $englishSetIds, 'Test database has no en-GB snippet set.');

        foreach ($englishSetIds as $setId) {
            $note = $this->createResolver($setId)->resolve();

            static::assertSame(self::NOTE_EN, $note, \sprintf('en-GB set %s must resolve the seeded English note.', $setId));
            static::assertNotSame(self::NOTE_DE, $note);
            static::assertNotSame(self::SNIPPET_KEY, $note);
        }
    }

    private function createResolver(?string $activeSnippetSetId): FreeShippingNoteResolver
    {
        $translator = $this->createStub(Translator::class);
        $translator->method('getSnippetSetId')->willReturn($activeSnippetSetId);

        return new FreeShippingNoteResolver(
            static::getContainer()->get(Connection::class),
            $translator,
            new CacheTagCollector(new RequestStack(), new CollectingEventDispatcher()),
        );
    }

    /**
     * @return list<string> hex ids of every snippet set with exactly this ISO
     */
    private function snippetSetIdsForIso(string $iso): array
    {
        /** @var list<string> $ids */
        $ids = static::getContainer()->get(Connection::class)->fetchFirstColumn(
            'SELECT LOWER(HEX(id)) FROM snippet_set WHERE iso = :iso ORDER BY name',
            ['iso' => $iso],
        );

        return $ids;
    }

    /**
     * Strict resolver: a snippet set without its own row for the note key resolves to null,
     * even when the English and German sets carry the seeded text and the set itself carries
     * other rows. No locale fallback (de-AT must not inherit the German text).
     */
    #[Group('SDD-1-AC10')]
    public function testAc10OtherSetWithoutRowReturnsNull(): void
    {
        $dutchSetId = $this->createAc10SnippetSet('nl-NL');
        $austrianSetId = $this->createAc10SnippetSet('de-AT', ['sddShopFreeShippingNote.unrelatedKey' => 'Andere Zeile']);

        // Negative control: the same resolver construction returns the seeded text for a set that has the row.
        $englishSetIds = $this->snippetSetIdsForIso('en-GB');
        static::assertNotSame([], $englishSetIds, 'Test database has no en-GB snippet set.');
        static::assertSame(self::NOTE_EN, $this->createResolver($englishSetIds[0])->resolve(), 'Control: en-GB set must resolve the seeded note.');

        foreach (['nl-NL' => $dutchSetId, 'de-AT' => $austrianSetId] as $iso => $setId) {
            static::assertNull(
                $this->createResolver($setId)->resolve(),
                \sprintf('%s set without its own note row must resolve to null (no fallback text, no raw key).', $iso),
            );
        }

        // Same resolver instance, switching sets: memoization must not leak the English text into the new set.
        $translator = $this->createStub(Translator::class);
        $translator->method('getSnippetSetId')->willReturnOnConsecutiveCalls($englishSetIds[0], $dutchSetId);
        $resolver = new FreeShippingNoteResolver(
            static::getContainer()->get(Connection::class),
            $translator,
            new CacheTagCollector(new RequestStack(), new CollectingEventDispatcher()),
        );
        static::assertSame(self::NOTE_EN, $resolver->resolve());
        static::assertNull($resolver->resolve(), 'nl-NL set resolved after en-GB on the same instance must still be null.');
    }

    /**
     * @param array<string, string> $rows translation key => value rows for the new set
     *
     * @return string hex id of the new snippet set (rolled back with the test transaction)
     */
    private function createAc10SnippetSet(string $iso, array $rows = []): string
    {
        $setId = Uuid::randomHex();
        $snippets = [];
        foreach ($rows as $key => $value) {
            $snippets[] = ['translationKey' => $key, 'value' => $value, 'author' => 'sdd-test'];
        }

        static::getContainer()->get('snippet_set.repository')->create([[
            'id' => $setId,
            'name' => 'SDD AC10 ' . $iso . ' ' . $setId,
            'iso' => $iso,
            'baseFile' => 'messages.' . $iso,
            'snippets' => $snippets,
        ]], Context::createDefaultContext());

        return $setId;
    }

    /**
     * The resolver returns the stored row of the active set verbatim (unicode and HTML kept raw,
     * escaping is the template's job) and never another set's row of the same ISO, although the
     * plugin snippet file carries an empty value for the key.
     */
    #[Group('SDD-1-AC5')]
    public function testAc5PrefersDatabaseValue(): void
    {
        // No bare "&": the DAL HTML sanitizer of snippet.value stores it as "&amp;" (stock write behaviour).
        $editedValue = 'Gratis Versand ✓ über 30 € <b>jetzt</b> "heute" ' . bin2hex(random_bytes(3));
        $editedSetId = $this->createOwnNoteSnippetSet('en-GB', $editedValue);
        $otherSetId = $this->createOwnNoteSnippetSet('en-GB', self::NOTE_EN);

        static::assertSame($editedValue, $this->createResolver($editedSetId)->resolve(), 'Edited en-GB set must resolve its database value.');
        static::assertSame(self::NOTE_EN, $this->createResolver($otherSetId)->resolve(), 'Second en-GB set must keep its own value.');

        // Second edit of the same row: the new database value wins on a fresh resolver.
        $changedValue = 'Changed again ' . bin2hex(random_bytes(3));
        $snippetId = static::getContainer()->get(Connection::class)->fetchOne(
            'SELECT LOWER(HEX(id)) FROM snippet WHERE snippet_set_id = :setId AND translation_key = :key',
            ['setId' => Uuid::fromHexToBytes($editedSetId), 'key' => self::SNIPPET_KEY],
        );
        static::assertIsString($snippetId);
        static::getContainer()->get('snippet.repository')->update(
            [['id' => $snippetId, 'value' => $changedValue]],
            Context::createDefaultContext(),
        );
        static::assertSame($changedValue, $this->createResolver($editedSetId)->resolve());
    }

    /**
     * @param string|null $rowValue null = no row for the note key in the active set
     */
    #[Group('SDD-1-AC6')]
    #[\PHPUnit\Framework\Attributes\DataProvider('provideAc6MissingOrBlankRows')]
    public function testAc6MissingOrBlankRowReturnsNull(?string $rowValue): void
    {
        $setId = $this->createOwnNoteSnippetSet('de-DE', $rowValue, ['sddShopFreeShippingNote.unrelatedKey' => self::NOTE_DE]);
        $controlSetId = $this->createOwnNoteSnippetSet('de-DE', self::NOTE_DE);

        $dispatcher = new CollectingEventDispatcher();
        $translator = $this->createStub(Translator::class);
        $translator->method('getSnippetSetId')->willReturn($setId);
        $resolver = new FreeShippingNoteResolver(
            static::getContainer()->get(Connection::class),
            $translator,
            new CacheTagCollector(new RequestStack(), $dispatcher),
        );

        static::assertNull($resolver->resolve(), 'A missing or blank row must resolve to null: no fallback text, no raw key.');

        // The absence is tagged with the set's translator tag, so a later re-entry invalidates the cached empty page.
        $tags = [];
        foreach ($dispatcher->getEventsOfClass(\Shopware\Core\Framework\Adapter\Cache\Event\AddCacheTagEvent::class) as $event) {
            $tags = [...$tags, ...$event->tags];
        }
        static::assertContains(Translator::tag($setId), $tags);

        // Negative control: same construction, a set with the German row resolves it.
        static::assertSame(self::NOTE_DE, $this->createResolver($controlSetId)->resolve());
    }

    /**
     * @return iterable<string, array{string|null}>
     */
    public static function provideAc6MissingOrBlankRows(): iterable
    {
        yield 'the set has no row for the note key' => [null];
        yield 'the row value is an empty string' => [''];
        yield 'the row value is whitespace only' => [" \t\n "];
    }

    /**
     * @param string|null $noteValue value of the note row, null for no note row
     * @param array<string, string> $otherRows further translation key => value rows
     *
     * @return string hex id of the new snippet set (rolled back with the test transaction)
     */
    private function createOwnNoteSnippetSet(string $iso, ?string $noteValue, array $otherRows = []): string
    {
        $setId = Uuid::randomHex();
        $rows = $otherRows;
        if ($noteValue !== null) {
            $rows[self::SNIPPET_KEY] = $noteValue;
        }

        $snippets = [];
        foreach ($rows as $key => $value) {
            $snippets[] = ['translationKey' => $key, 'value' => $value, 'author' => 'SddShopFreeShippingNote'];
        }

        static::getContainer()->get('snippet_set.repository')->create([[
            'id' => $setId,
            'name' => 'SDD AC5/6 ' . $iso . ' ' . $setId,
            'iso' => $iso,
            'baseFile' => 'messages.' . $iso,
            'snippets' => $snippets,
        ]], Context::createDefaultContext());

        return $setId;
    }
}
