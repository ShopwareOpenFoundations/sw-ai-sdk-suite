<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Subscriber;

use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use SddShop\FreeShippingNote\Snippet\FreeShippingNoteResolver;
use Shopware\Core\Framework\Adapter\Cache\CacheInvalidator;
use Shopware\Core\Framework\Adapter\Translation\Translator;
use Shopware\Core\Framework\DataAbstractionLayer\Event\EntityDeleteEvent;
use Shopware\Core\Framework\Uuid\Uuid;
use Shopware\Core\System\Snippet\SnippetDefinition;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;

/**
 * Before note snippet rows are deleted, remembers their snippet sets and invalidates
 * the translator tags of those sets once the delete succeeded.
 *
 * @final
 *
 * @codeCoverageIgnore
 *
 * @see \SddShop\FreeShippingNote\Tests\Integration\Subscriber\FreeShippingNoteSnippetDeleteSubscriberTest
 */
class FreeShippingNoteSnippetDeleteSubscriber implements EventSubscriberInterface
{
    public function __construct(
        private readonly Connection $connection,
        private readonly CacheInvalidator $cacheInvalidator,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [EntityDeleteEvent::class => 'onEntityDelete'];
    }

    public function onEntityDelete(EntityDeleteEvent $event): void
    {
        $ids = array_values(array_filter(
            $event->getIds(SnippetDefinition::ENTITY_NAME),
            static fn (array|string $id): bool => \is_string($id) && Uuid::isValid($id),
        ));
        if ($ids === []) {
            return;
        }

        /** @var list<string> $setIds */
        $setIds = $this->connection->fetchFirstColumn(
            'SELECT DISTINCT LOWER(HEX(snippet_set_id)) FROM snippet WHERE id IN (:ids) AND translation_key = :key',
            ['ids' => Uuid::fromHexToBytesList($ids), 'key' => FreeShippingNoteResolver::SNIPPET_KEY],
            ['ids' => ArrayParameterType::BINARY],
        );
        if ($setIds === []) {
            return;
        }

        $tags = array_values(array_unique(array_map(Translator::tag(...), $setIds)));

        $event->addSuccess(function () use ($tags): void {
            $this->cacheInvalidator->invalidate($tags);
        });
    }
}
