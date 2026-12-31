<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Migration;

use Doctrine\DBAL\Connection;
use Shopware\Core\Defaults;
use Shopware\Core\Framework\Migration\MigrationStep;

/**
 * One-time seed of the default free shipping note into every existing snippet set with iso
 * exactly en-GB or de-DE. An existing (set, key) row, also a blank one, is never touched.
 */
class Migration1798046286SeedFreeShippingNoteSnippets extends MigrationStep
{
    private const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    private const AUTHOR = 'SddShopFreeShippingNote';

    private const NOTE_EN = 'Free shipping on orders over 50 EUR';

    private const NOTE_DE = 'Kostenloser Versand ab 50 EUR Bestellwert';

    public function getCreationTimestamp(): int
    {
        return 1798046286;
    }

    public function update(Connection $connection): void
    {
        $connection->executeStatement(
            'INSERT INTO `snippet` (`id`, `snippet_set_id`, `translation_key`, `value`, `author`, `created_at`)
            SELECT
                UNHEX(REPLACE(UUID(), \'-\', \'\')),
                `snippet_set`.`id`,
                :key,
                CASE WHEN CAST(`snippet_set`.`iso` AS BINARY) = CAST(:isoEn AS BINARY) THEN :noteEn ELSE :noteDe END,
                :author,
                :createdAt
            FROM `snippet_set`
            WHERE CAST(`snippet_set`.`iso` AS BINARY) IN (CAST(:isoEn AS BINARY), CAST(:isoDe AS BINARY))
            ON DUPLICATE KEY UPDATE `snippet`.`id` = `snippet`.`id`',
            [
                'key' => self::SNIPPET_KEY,
                'isoEn' => 'en-GB',
                'isoDe' => 'de-DE',
                'noteEn' => self::NOTE_EN,
                'noteDe' => self::NOTE_DE,
                'author' => self::AUTHOR,
                'createdAt' => (new \DateTimeImmutable())->format(Defaults::STORAGE_DATE_TIME_FORMAT),
            ],
        );
    }
}
