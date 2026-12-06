# US-22 – Implementation tasks

This task list follows the canonical format and decisions in `spec.md`. The implementation is limited to application code and tests; it does not require migrations, new dependencies, GitHub Actions changes, or `frontend/vite.config.js` changes.

## Backend

- [x] **B1 — Implement the canonical CSV serializer.**
  - Completion: emits the exact ordered headers `title,platform,region,condition,purchase_price,notes,estimated_price`, comma delimiter, UTF-8 BOM, and CRLF records using the standard library; empty collection is header-only; duplicates are separate rows.
- [x] **B2 — Serialize item fields per contract.**
  - Completion: platform uses abbreviation with name fallback; region/condition use model codes; prices use period decimal notation with null as empty cells; notes and titles preserve Unicode and CSV escaping.
- [x] **B3 — Protect spreadsheet text cells.**
  - Completion: only text columns are protected for formula-leading values after whitespace/control characters; leading apostrophes are escaped reversibly; numeric price fields are unchanged; focused tests cover the protection and reversal rules.
- [x] **B4 — Generate a safe attachment filename.**
  - Completion: collection name is normalized to the documented slug plus `.csv`; empty, Unicode, reserved, control-character, path-like and header-injection inputs cannot produce an unsafe header.
- [x] **B5 — Add the owner-only API action.**
  - Completion: `GET /api/collections/{id}/export-csv/` returns an attachment to the owner, uses the owner-scoped queryset and `IsCollectionOwner`, and returns the established not-found behavior for unknown/non-owned IDs.
- [x] **B6 — Keep export read-only and query-efficient.**
  - Completion: export includes only the selected collection, deterministically orders all items, loads related game/platform data without per-row queries, and makes no external API calls or database writes.

## Frontend

- [x] **F1 — Add “Export CSV” to collection details.**
  - Completion: action is available on an owned collection detail page including when the collection is empty; it does not change page state or navigation.
- [x] **F2 — Download the CSV blob.**
  - Completion: request uses the shared authenticated Axios client with blob response handling; browser saves the server filename or a safe fallback derived from the collection name.
- [x] **F3 — Handle errors and release browser resources.**
  - Completion: failures show retryable feedback and do not download error bodies; object URLs are revoked after use.

## Tests

- [x] **T1 — Backend serializer contract tests.**
  - Completion: assert exact headers/order, comma, UTF-8 BOM, CRLF, CSV escaping/Unicode, model codes, platform fallback, decimal and blank prices, empty header-only output, duplicate rows, and deterministic order.
- [x] **T2 — Formula-injection tests.**
  - Completion: verify formula markers after leading whitespace/control characters are protected in text columns, leading apostrophes round-trip, and numeric prices are not prefixed or changed.
- [x] **T3 — Backend endpoint/security tests.**
  - Completion: cover owner success, anonymous/non-owner denial and not-found behavior, response metadata/filename, no cross-collection leakage, bounded related-object queries, no external calls and no data mutation.
- [x] **T4 — Frontend download tests.**
  - Completion: cover button availability for empty/non-empty collections, blob request, server filename/fallback, object URL cleanup, and failure handling.
- [ ] **T5 — US-21 importer contract tests (when importer exists).**
  - Completion: exported file parses with no invalid rows caused by headers/encoding/escaping; `estimated_price` is accepted but ignored for persistence; duplicate rows remain distinct; ambiguous title matches use selection flow, since exact identity is not guaranteed.
- [x] **T6 — Run existing project checks.**
  - Completion: backend/frontend tests, Ruff, ESLint, and frontend build pass. No CI/workflow, dependency, migration, or Vite configuration change is introduced.
