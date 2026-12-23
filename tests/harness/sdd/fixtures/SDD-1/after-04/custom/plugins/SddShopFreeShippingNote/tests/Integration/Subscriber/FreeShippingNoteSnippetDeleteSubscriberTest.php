<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Tests\Integration\Subscriber;

use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;
use SddShop\FreeShippingNote\Subscriber\FreeShippingNoteSnippetDeleteSubscriber;
use Shopware\Core\Defaults;
use Shopware\Core\Framework\Adapter\Cache\CacheInvalidator;
use Shopware\Core\Framework\Adapter\Translation\Translator;
use Shopware\Core\Framework\Context;
use Shopware\Core\Framework\DataAbstractionLayer\Event\EntityDeleteEvent;
use Shopware\Core\Framework\DataAbstractionLayer\Write\Command\DeleteCommand;
use Shopware\Core\Framework\DataAbstractionLayer\Write\EntityExistence;
use Shopware\Core\Framework\DataAbstractionLayer\Write\WriteContext;
use Shopware\Core\Framework\Test\TestCaseBase\DatabaseTransactionBehaviour;
use Shopware\Core\Framework\Test\TestCaseBase\KernelTestBehaviour;
use Shopware\Core\Framework\Uuid\Uuid;
use Shopware\Core\System\Snippet\SnippetDefinition;

/**
 * The subscriber is a DBAL adapter, so it runs against the real test database connection
 * (never a Connection mock); only the CacheInvalidator is a test double.
 */
#[CoversClass(FreeShippingNoteSnippetDeleteSubscriber::class)]
class FreeShippingNoteSnippetDeleteSubscriberTest extends TestCase
{
    use DatabaseTransactionBehaviour;
    use KernelTestBehaviour;

    private const SNIPPET_KEY = 'sddShopFreeShippingNote.note';

    #[Group('SDD-1-AC6')]
    public function testAc6SubscribesToEntityDeleteEvent(): void
    {
        static::assertSame(
            [EntityDeleteEvent::class => 'onEntityDelete'],
            FreeShippingNoteSnippetDeleteSubscriber::getSubscribedEvents(),
        );
    }

    #[Group('SDD-1-AC6')]
    public function testAc6BatchDeleteInvalidatesDeduplicatedTagsOnlyAfterSuccess(): void
    {
        $setA = $this->createSnippetSet();
        $setB = $this->createSnippetSet();
        $rowIds = [
            $this->createSnippet($setA, self::SNIPPET_KEY),
            $this->createSnippet($setB, self::SNIPPET_KEY),
            $this->createSnippet($setA, 'sddShopFreeShippingNote.unrelatedKey'),
        ];

        $invalidated = [];
        $event = $this->createDeleteEvent($rowIds);
        $this->createSubscriber($invalidated)->onEntityDelete($event);

        static::assertSame([], $invalidated, 'No invalidation before the delete succeeded.');

        $event->success();

        static::assertCount(1, $invalidated);
        $expected = [Translator::tag($setA), Translator::tag($setB)];
        $actual = $invalidated[0];
        sort($expected);
        sort($actual);
        static::assertSame($expected, $actual, 'One tag per affected snippet set, no duplicates.');
    }

    #[Group('SDD-1-AC6')]
    public function testAc6NoInvalidationWhenDeleteFails(): void
    {
        $setId = $this->createSnippetSet();
        $invalidated = [];
        $event = $this->createDeleteEvent([$this->createSnippet($setId, self::SNIPPET_KEY)]);

        $this->createSubscriber($invalidated)->onEntityDelete($event);
        $event->error();

        static::assertSame([], $invalidated);
    }

    #[Group('SDD-1-AC6')]
    public function testAc6UnrelatedKeysAreIgnored(): void
    {
        $setId = $this->createSnippetSet();
        $invalidated = [];
        $event = $this->createDeleteEvent([
            $this->createSnippet($setId, 'sddShopFreeShippingNote.unrelatedKey'),
            $this->createSnippet($setId, 'footer.serviceHotline'),
        ]);

        $this->createSubscriber($invalidated)->onEntityDelete($event);
        $event->success();

        static::assertSame([], $invalidated);
    }

    #[Group('SDD-1-AC6')]
    public function testAc6OtherEntitiesAreIgnored(): void
    {
        $invalidated = [];
        $event = EntityDeleteEvent::create(WriteContext::createFromContext(Context::createDefaultContext()), []);

        $this->createSubscriber($invalidated)->onEntityDelete($event);
        $event->success();

        static::assertSame([], $invalidated);
    }

    /**
     * @param list<list<string>> $invalidated collects the tag lists passed to invalidate()
     */
    private function createSubscriber(array &$invalidated): FreeShippingNoteSnippetDeleteSubscriber
    {
        $cacheInvalidator = $this->createStub(CacheInvalidator::class);
        $cacheInvalidator->method('invalidate')->willReturnCallback(
            static function (array $tags) use (&$invalidated): void {
                $invalidated[] = $tags;
            },
        );

        return new FreeShippingNoteSnippetDeleteSubscriber(static::getContainer()->get(Connection::class), $cacheInvalidator);
    }

    /**
     * @param list<string> $snippetIds
     */
    private function createDeleteEvent(array $snippetIds): EntityDeleteEvent
    {
        $definition = static::getContainer()->get(SnippetDefinition::class);
        $commands = array_map(
            static fn (string $id): DeleteCommand => new DeleteCommand(
                $definition,
                ['id' => Uuid::fromHexToBytes($id)],
                EntityExistence::createForEntity(SnippetDefinition::ENTITY_NAME, ['id' => $id]),
            ),
            $snippetIds,
        );

        return EntityDeleteEvent::create(WriteContext::createFromContext(Context::createDefaultContext()), $commands);
    }

    private function createSnippetSet(): string
    {
        $id = Uuid::randomHex();
        static::getContainer()->get(Connection::class)->insert('snippet_set', [
            'id' => Uuid::fromHexToBytes($id),
            'name' => 'SDD subscriber ' . $id,
            'iso' => 'de-DE',
            'base_file' => 'messages.de-DE',
            'created_at' => (new \DateTimeImmutable())->format(Defaults::STORAGE_DATE_TIME_FORMAT),
        ]);

        return $id;
    }

    private function createSnippet(string $setId, string $key): string
    {
        $id = Uuid::randomHex();
        static::getContainer()->get(Connection::class)->insert('snippet', [
            'id' => Uuid::fromHexToBytes($id),
            'snippet_set_id' => Uuid::fromHexToBytes($setId),
            'translation_key' => $key,
            'value' => 'value',
            'author' => 'sdd-test',
            'created_at' => (new \DateTimeImmutable())->format(Defaults::STORAGE_DATE_TIME_FORMAT),
        ]);

        return $id;
    }
}
