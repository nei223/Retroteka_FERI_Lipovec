# US-16 – Implementation plan

## Current architecture

`backend/collection/serializers.py` annotates owner collection list/detail responses with estimated value, unpriced-item count, and purchase total. The collection detail endpoint is owner-scoped in `backend/collection/views.py`. Public serializers omit purchase fields. `MyCollectionsPage.jsx` and `PublicCollectionPage.jsx` already render the values they are allowed to show; `CollectionValue.jsx` provides the shared display.

## Implementation

1. Add `CollectionValue` to `frontend/src/pages/CollectionPage.jsx` using the already-loaded detail response and enable its purchase-total field for the authenticated owner.
2. Place the value summary with the collection details, independent of active item filters, so it represents the entire collection.
3. Add a page regression test asserting the estimated value, items without a price, and owner purchase total are rendered from the detail response.
4. Preserve the public page's default `CollectionValue` behavior and existing backend privacy guarantees; no backend change is needed.

## Security and dependencies

The page loads from the existing authenticated, owner-scoped detail API. Do not accept user identity from the client or expose owner totals on public views. Reuse existing components and dependencies; no migration or new dependency is required.

## Verification

Run the focused CollectionPage test, then the required checks from `AGENTS.md`: backend Ruff and pytest, frontend lint, frontend coverage tests, and frontend build.
