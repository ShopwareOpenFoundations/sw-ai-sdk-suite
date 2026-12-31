<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Tests\Migration\V6_7;

use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use SddShop\FreeShippingNote\Migration\Migration1798046286SeedFreeShippingNoteSnippets;
use Shopware\Core\Defaults;
use Shopware\Core\Framework\Migration\MigrationCollectionLoader;
use Shopware\Core\Framework\Migration\MigrationRuntime;
use Shopware\Core\Framework\Migration\MigrationSource;
use Shopware\Core\Framework\Test\TestCaseBase\KernelLifecycleManager;
use Shopware\Core\Framework\Uuid\Uuid;

/**
 * Seed migration against the real test database, without a booted container. The migration
 * runs no DDL, so every test works inside its own transaction that is rolled back in tearDown;
 * the test creates its own snippet sets, the shared BASE sets stay untouched.
 */
#[CoversClass(Migration1798046286SeedFreeShippingNoteSnippets::class)]
class Migration1798046286SeedFreeShippingNoteSnippetsTest extends TestCase
{
    private const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    private const NOTE_EN = 'Free shipping on orders over 50 EUR';

    private const NOTE_DE = 'Kostenloser Versand ab 50 EUR Bestellwert';

    private const PLUGIN_NAME = 'SddShopFreeShippingNote';

    private Connection $connection;

    protected function setUp(): void
    {
        $this->connection = KernelLifecycleManager::getConnection();
        $this->connection->beginTransaction();
    }

    protected function tearDown(): void
    {
        $this->connection->rollBack();
    }

    /**
     * Fresh defaults for exact en-GB/de-DE sets, existing overrides (also blank ones) preserved,
     * other locales excluded, update() idempotent; after a merchant clears the German row the
     * normal plugin update path does not seed the text again.
     */
    #[Group('SDD-1-AC6')]
    public function testAc6UpdateDoesNotReseedClearedText(): void
    {
        $connection = $this->connection;

        $englishSetId = $this->createSeedTestSnippetSet('en-GB');
        $germanSetId = $this->createSeedTestSnippetSet('de-DE');
        $overriddenSetId = $this->createSeedTestSnippetSet('de-DE', 'Händlertext <b>bleibt</b>');
        $blankSetId = $this->createSeedTestSnippetSet('de-DE', '');
        $otherSetIds = [
            'de-AT' => $this->createSeedTestSnippetSet('de-AT'),
            'en-US' => $this->createSeedTestSnippetSet('en-US'),
            'nl-NL' => $this->createSeedTestSnippetSet('nl-NL'),
            'de-de (lower case)' => $this->createSeedTestSnippetSet('de-de'),
        ];

        $migration = new Migration1798046286SeedFreeShippingNoteSnippets();
        $migration->update($connection);
        $migration->update($connection);

        static::assertSame([self::NOTE_EN], $this->noteValues($englishSetId), 'en-GB set: exactly one seeded English row.');
        static::assertSame([self::NOTE_DE], $this->noteValues($germanSetId), 'de-DE set: exactly one seeded German row.');
        static::assertSame(['Händlertext <b>bleibt</b>'], $this->noteValues($overriddenSetId), 'Existing merchant value must be preserved.');
        static::assertSame([''], $this->noteValues($blankSetId), 'Existing blank value must be preserved, not reseeded.');
        foreach ($otherSetIds as $label => $setId) {
            static::assertSame([], $this->noteValues($setId), \sprintf('%s set must not receive a seeded row.', $label));
        }

        // Merchant clears the German text in stock Snippets: the Administration deletes the row.
        $germanRowId = $connection->fetchOne(
            'SELECT LOWER(HEX(id)) FROM snippet WHERE snippet_set_id = :setId AND translation_key = :key',
            ['setId' => Uuid::fromHexToBytes($germanSetId), 'key' => self::SNIPPET_KEY],
        );
        static::assertIsString($germanRowId);
        $connection->delete('snippet', ['id' => Uuid::fromHexToBytes($germanRowId)]);
        static::assertSame([], $this->noteValues($germanSetId));

        // Normal plugin update: the lifecycle runs only migrations not recorded as executed.
        static::assertNotFalse(
            $connection->fetchOne(
                'SELECT `update` FROM `migration` WHERE `class` = :class AND `update` IS NOT NULL',
                ['class' => Migration1798046286SeedFreeShippingNoteSnippets::class],
            ),
            'Precondition: the seed migration is recorded as executed by the plugin install.',
        );

        $logger = new NullLogger();
        $loader = new MigrationCollectionLoader($connection, new MigrationRuntime($connection, $logger), $logger);
        $loader->addSource(new MigrationSource(self::PLUGIN_NAME, [
            \dirname(__DIR__, 3) . '/src/Migration' => 'SddShop\\FreeShippingNote\\Migration',
        ]));
        $collection = $loader->collect(self::PLUGIN_NAME);

        static::assertNotContains(Migration1798046286SeedFreeShippingNoteSnippets::class, $collection->getExecutableMigrations());
        $collection->migrateInPlace();

        static::assertSame([], $this->noteValues($germanSetId), 'Cleared German text must not be reseeded by a plugin update.');
        static::assertSame([self::NOTE_EN], $this->noteValues($englishSetId), 'English text stays after the update.');
        static::assertSame(['Händlertext <b>bleibt</b>'], $this->noteValues($overriddenSetId));
    }

    /**
     * @return list<string> note values stored for the set (one entry per row)
     */
    private function noteValues(string $setId): array
    {
        /** @var list<string> $values */
        $values = $this->connection->fetchFirstColumn(
            'SELECT `value` FROM `snippet` WHERE `snippet_set_id` = :setId AND `translation_key` = :key',
            ['setId' => Uuid::fromHexToBytes($setId), 'key' => self::SNIPPET_KEY],
        );

        return $values;
    }

    /**
     * @param string|null $existingNote pre-existing value of the note row, null for no row
     */
    private function createSeedTestSnippetSet(string $iso, ?string $existingNote = null): string
    {
        $setId = Uuid::randomHex();
        $now = (new \DateTimeImmutable())->format(Defaults::STORAGE_DATE_TIME_FORMAT);

        $this->connection->insert('snippet_set', [
            'id' => Uuid::fromHexToBytes($setId),
            'name' => 'SDD seed ' . $iso . ' ' . $setId,
            'iso' => $iso,
            'base_file' => 'messages.' . $iso,
            'created_at' => $now,
        ]);

        $snippets = [['sddShopFreeShippingNote.unrelatedKey', 'unrelated', 'sdd-test']];
        if ($existingNote !== null) {
            $snippets[] = [self::SNIPPET_KEY, $existingNote, 'user/admin'];
        }
        foreach ($snippets as [$key, $value, $author]) {
            $this->connection->insert('snippet', [
                'id' => Uuid::randomBytes(),
                'snippet_set_id' => Uuid::fromHexToBytes($setId),
                'translation_key' => $key,
                'value' => $value,
                'author' => $author,
                'created_at' => $now,
            ]);
        }

        return $setId;
    }
}
