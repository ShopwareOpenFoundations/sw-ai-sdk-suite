<?php

declare(strict_types=1);

namespace SddShop\FreeShippingNote\Twig;

use SddShop\FreeShippingNote\Snippet\FreeShippingNoteResolver;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * @final
 */
class FreeShippingNoteExtension extends AbstractExtension
{
    public function __construct(private readonly FreeShippingNoteResolver $resolver)
    {
    }

    /**
     * @return list<TwigFunction>
     */
    public function getFunctions(): array
    {
        return [
            new TwigFunction('sdd_shop_free_shipping_note', $this->resolveNote(...)),
        ];
    }

    public function resolveNote(): ?string
    {
        return $this->resolver->resolve();
    }
}
