---
title: Extension naming and location
nav_order: 1
parent: Decision records
date: 2026-12-22
area: platform
tags: [extensions, naming]
authors: [SDD Test Shop S.r.l.]
status: accepted
---

# Extension naming and location

## Context

The shop is run by SDD Test Shop S.r.l. Every extension the project writes needs a vendor prefix, a composer
name, an author, a licence and a folder, and the first extension sets the pattern for all later ones.

## Decision

- Project extensions are Shopware plugins in `custom/plugins/<Name>/`, installed with Composer.
- The vendor prefix is `SddShop`: plugin class and folder `SddShop<Feature>`, PHP namespace `SddShop\\<Feature>\\`.
- The composer name is `sdd-shop/<feature-in-kebab-case>`; author `SDD Test Shop S.r.l.`; licence `MIT`.
- `extra.manufacturerLink` and `extra.supportLink` are `https://sdd-test-shop.example/` for every language.
- Plugin tests live in the plugin's own `tests/` folder (PHPUnit) and in `tests/acceptance/` (Playwright).

## Consequences

Every new extension follows this pattern without a new decision. A different prefix, folder or licence
needs a new ADR that supersedes this one.
