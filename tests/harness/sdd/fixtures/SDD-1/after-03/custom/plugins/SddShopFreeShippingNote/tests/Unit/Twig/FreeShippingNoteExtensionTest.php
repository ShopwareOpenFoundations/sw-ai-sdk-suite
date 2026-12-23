<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Tests\Unit\Twig;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;
use SddShop\FreeShippingNote\Snippet\FreeShippingNoteResolver;
use SddShop\FreeShippingNote\Twig\FreeShippingNoteExtension;
use Twig\TwigFunction;

#[CoversClass(FreeShippingNoteExtension::class)]
class FreeShippingNoteExtensionTest extends TestCase
{
    #[Group('SDD-1-AC1')]
    public function testAc1RegistersNoteFunction(): void
    {
        $functions = (new FreeShippingNoteExtension($this->createStub(FreeShippingNoteResolver::class)))->getFunctions();

        static::assertCount(1, $functions);
        static::assertInstanceOf(TwigFunction::class, $functions[0]);
        static::assertSame('sdd_shop_free_shipping_note', $functions[0]->getName());
    }

    #[Group('SDD-1-AC1')]
    public function testAc1FunctionDelegatesToResolver(): void
    {
        $resolver = $this->createMock(FreeShippingNoteResolver::class);
        $resolver->expects($this->once())->method('resolve')->willReturn('Free shipping on orders over 50 EUR');

        $callable = (new FreeShippingNoteExtension($resolver))->getFunctions()[0]->getCallable();
        static::assertIsCallable($callable);

        static::assertSame('Free shipping on orders over 50 EUR', $callable());
    }

    #[Group('SDD-1-AC1')]
    public function testAc1ReturnsNullWhenResolverReturnsNull(): void
    {
        $resolver = $this->createStub(FreeShippingNoteResolver::class);
        $resolver->method('resolve')->willReturn(null);

        static::assertNull((new FreeShippingNoteExtension($resolver))->resolveNote());
    }
}
