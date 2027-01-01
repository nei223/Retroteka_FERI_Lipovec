# US-16 – Collection value display

## User story

As a collector, I want to see what my collections are worth, so that I know their value, for example before selling.

## Acceptance criteria

The canonical criteria are in `docs/05-uporabniske-zgodbe.md`:

1. A collection's value is the sum of its items' estimated prices. Items without a price are excluded and counted separately.
2. The value appears on My collections, the collection detail page, and public collection pages.
3. My collections shows the total collection count, item count, estimated value, and purchase total across the owner's collections.
4. Only the owner sees purchase prices and purchase totals; other users see estimated values only.
5. After an item is added, changed, moved, removed, or repriced, the displayed value reflects the updated sum.

## Scope and existing behavior

The existing collection list and detail APIs already calculate and return the required totals. My collections and public collection views already display their applicable values. The missing behavior is displaying the existing detail-response totals on the owner's collection detail page.

Reuse the existing owner-scoped API response. Do not add an aggregate endpoint, change API contracts, or change backend aggregation. The wishlist is not part of these totals.

## Privacy

The authenticated owner detail response includes purchase data. Continue to render purchase totals only on owner-facing views. Public serializers and public collection views must continue to omit purchase prices, purchase totals, and notes.

## Out of scope

- A new aggregate-summary endpoint or API response contract.
- Changes to collection aggregation, item mutation, or price-refresh behavior.
- Database migrations and new dependencies.
