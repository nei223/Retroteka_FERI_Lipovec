# US-22 – Implementation plan

## Current architecture

The backend is Django REST Framework. `CollectionViewSet` in `backend/collection/views.py` is owner-scoped and uses `IsCollectionOwner`; routes are registered by `backend/collection/urls.py` under `/api/`. Collection items store region, condition, purchase/estimated price, notes, and foreign keys to cached games/platforms. The React detail page is `frontend/src/pages/CollectionPage.jsx`; `frontend/src/api/client.js` supplies the authenticated Axios client.

The repository now has the US-22 exporter and the US-21 importer. The US-22 plan below records the export-side implementation; the importer is a separate feature that follows the shared contract in `spec.md`.

## Proposed backend implementation

1. Add a small standard-library exporter in `backend/collection/` (for example `csv_export.py`). Keep CSV serialization, formula-safe text encoding, and filename normalization in testable functions. Use Python's `csv` module with comma delimiter and CRLF records; encode the response as UTF-8 with BOM.
2. Add a read-only detail action to `CollectionViewSet` at `GET /api/collections/{id}/export-csv/`. Use the owner-scoped queryset and existing `IsCollectionOwner` permission. Return `text/csv; charset=utf-8` with a safe attachment `Content-Disposition` filename.
3. Select only the requested collection's items and related `game`/`platform` values (`select_related` or a guaranteed prefetch), avoiding N+1 queries. Order deterministically by title and item ID; each item remains a separate row.
4. Emit headers in the exact order `title,platform,region,condition,purchase_price,notes,estimated_price`. Use model codes for region and condition, platform abbreviation with name fallback, blank nullable prices, and the specified decimal representation. Empty collections produce header-only output.
5. Apply the `spec.md` apostrophe formula-protection encoding only to text columns (`title`, `platform`, `region`, `condition`, `notes`), including reversible handling of literal leading apostrophes. Never prefix or otherwise mutate numeric price cells.
6. Filename generation must follow the documented safe slug rules and framework-safe header handling. Avoid raw interpolation of the collection name into response headers.

## API endpoint

**Proposed:** `GET /api/collections/{id}/export-csv/`

- Authentication: required.
- Authorization: owner only, via `CollectionViewSet.get_queryset()` and `IsCollectionOwner`.
- Success: `200` CSV attachment; empty collection returns header-only CSV.
- Unknown or non-owned collection: same not-found behavior as existing collection detail access to avoid disclosing another user's collection.
- Other methods: unsupported (405).
- No schema or model changes are required.

## US-21 importer contract

The importer accepts the canonical seven headers (the first six form the downloadable template), allows `estimated_price` as an optional export-only extension, and ignores that column for persistence and price-history purposes. It parses UTF-8 BOM, comma or semicolon delimiter, CRLF, model region/condition codes, platform abbreviation/name, blank prices, duplicate rows and the formula-protection encoding. After confirmed rows are saved, it uses the existing US-13 `fetch_price` flow independently of the CSV values. The 2 MB US-21 upload limit means an export larger than that limit cannot currently be re-imported; the round-trip criterion is limited to exports within the upload cap unless a product decision changes one of the limits. Title-only matching cannot guarantee exact selection when multiple games share a title, so those rows enter the documented multiple-match flow instead of being called invalid.

## Frontend integration

Add an “Export CSV” action to the existing collection detail action group. Call the shared authenticated client with `responseType: 'blob'`; create an object URL, trigger a download using the server-provided filename when safely parseable, and otherwise apply the documented fallback slug. Revoke the object URL after use. The action is available for empty collections and must not navigate away or alter collection state.

## Error handling

- Let the existing Axios refresh/session behavior handle expired access tokens; show concise retryable feedback if the export request ultimately fails.
- For a missing/non-owned collection, preserve the existing not-found behavior and do not disclose private-resource details.
- On network/server errors, do not download an error body as a CSV; keep the page usable and allow retry.
- Always clean up temporary object URLs. Sanitize the filename on the server and apply equivalent fallback handling in the frontend.

## Test strategy

Backend tests should cover exact headers/order, comma delimiter, UTF-8 BOM, CRLF, quoting and escaping, Unicode, formula-protection/reversal semantics for text, unchanged numeric price strings, nullable prices, empty output, duplicate rows, deterministic order, safe filename and response headers. Endpoint tests cover owner success, anonymous/non-owner denial, unknown IDs, no cross-collection leakage, bounded related-object queries, no external calls, and no mutations.

Frontend tests should mock the API client and browser download primitives to verify the action, blob request, filename handling/fallback, object URL cleanup, empty-collection availability, and failure behavior without starting a download on error.

The US-21 integration/contract tests feed exported CSV through the actual importer. They verify the extra `estimated_price` header is accepted but ignored for database updates, the exporter-specific formula encoding is reversed for text, duplicate items remain distinct, and valid rows with ambiguous titles enter the selection flow.

## Minimum required changes

- Backend: one exporter module/service, one owner-only collection detail action, and focused backend tests.
- Frontend: one export action in the existing collection detail page and focused frontend tests (a small helper is optional if it improves testability).
- Documentation: keep the US-21 importer aligned with this canonical contract when that feature is implemented.

The implementation requires **no database migrations, new dependencies, GitHub Actions changes, or `frontend/vite.config.js` changes**. It uses existing Django/DRF, Python standard library, React, and Axios patterns. No model changes are needed.
