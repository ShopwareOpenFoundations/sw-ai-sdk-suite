<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Snippet;

use Doctrine\DBAL\Connection;
use Shopware\Core\Framework\Adapter\Cache\CacheTagCollector;
use Shopware\Core\Framework\Adapter\Translation\Translator;
use Shopware\Core\Framework\Uuid\Uuid;
use Symfony\Contracts\Service\ResetInterface;

/**
 * Resolves the free shipping note strictly from the snippet row of the active snippet set.
 * No locale fallback and no snippet file lookup: a set without its own non-blank row yields null.
 *
 * @final
 */
class FreeShippingNoteResolver implements ResetInterface
{
    public const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    /**
     * Request-local memoization, keyed by hex snippet set id. Cleared on kernel reset.
     *
     * @var array<string, string|null>
     */
    private array $resolved = [];

    public function __construct(
        private readonly Connection $connection,
        private readonly Translator $translator,
        private readonly CacheTagCollector $cacheTagCollector,
    ) {
    }

    public function resolve(): ?string
    {
        $setId = $this->translator->getSnippetSetId();
        if ($setId === null || !Uuid::isValid($setId)) {
            return null;
        }

        // Tag also a missing or blank result, so a later insert of the row invalidates the cached absence.
        $this->cacheTagCollector->addTag(Translator::tag($setId));

        if (\array_key_exists($setId, $this->resolved)) {
            return $this->resolved[$setId];
        }

        $value = $this->connection->fetchOne(
            'SELECT `value` FROM `snippet` WHERE `snippet_set_id` = :setId AND `translation_key` = :key',
            ['setId' => Uuid::fromHexToBytes($setId), 'key' => self::SNIPPET_KEY],
        );

        $note = \is_string($value) && trim($value) !== '' ? $value : null;

        return $this->resolved[$setId] = $note;
    }

    public function reset(): void
    {
        $this->resolved = [];
    }
}
