# US-22 – Export collection to CSV

## Status and scope

US-22 export and US-21 import are implemented. This specification records their shared canonical CSV format and compatibility contract. The format below was an agreed contract before implementation, not a claim that an earlier CSV format existed.

## User story

As a collector, I want to export a collection to a CSV file, so that I have a backup and can work with it in Excel.

## Existing acceptance criteria

These are the four criteria recorded in `docs/05-uporabniske-zgodbe.md`:

1. "Export CSV" on the collection page downloads a CSV file named after the collection (e.g. `main-shelf.csv`).
2. The file has the same columns as the import template, plus the estimated price.
3. An exported file can be imported again without any invalid rows.
4. Only the owner can export a collection.

## Canonical CSV format

The following decisions are canonical and are used by the exporter, the US-21 importer, and their tests. The downloadable US-21 template contains the six import fields; the importer also accepts the export-only `estimated_price` column.

| Order | Header | Cell value |
| --- | --- | --- |
| 1 | `title` | Cached game title. A title alone does not uniquely identify a game. |
| 2 | `platform` | Platform abbreviation; use platform name if abbreviation is empty. |
| 3 | `region` | Stored model code: `pal`, `ntsc_u`, or `ntsc_j`. |
| 4 | `condition` | Stored model code: `loose`, `cib`, or `new`. |
| 5 | `purchase_price` | Decimal amount with period decimal separator, at most two fractional digits, no currency/thousands separators; empty if null. |
| 6 | `notes` | Stored notes text; empty if blank. |
| 7 | `estimated_price` | Decimal amount with period decimal separator, at most two fractional digits, no currency/thousands separators; empty if null. |

Additional canonical encoding and record rules:

- Delimiter: comma.
- Encoding: UTF-8 with BOM.
- Record line endings: CRLF.
- Use a standard CSV writer/dialect. Quote fields when required; double embedded double quotes. Commas, quotes, CR/LF and multiline text must round-trip through CSV parsing. Semicolons in fields are ordinary text and must not split a field.
- Null prices are empty cells, never `None` or `null` text.
- Each stored collection item produces a separate data row. Duplicate games/copies are not grouped or deduplicated.
- An empty collection produces a valid header-only CSV.
- Export every item in the collection; presentation filters or pagination must not omit rows.
- Region and condition are model codes, not translated display labels. Platform uses abbreviation with name fallback. The project ADR-0007 describes platform names and abbreviations as CSV matching values; abbreviation is not asserted to be an immutable identifier.

These decisions normalize the existing US-21 prose field names into the exact headers above. No prior implementation or template established literal header spelling/order.

## Functional requirements

- An authenticated collection owner can request an export from the collection detail page.
- Export rows come from the requested collection's stored `CollectionItem` records and cached game/platform data. Export must not call IGDB/eBay, change data, or create price history.
- The exported filename is derived from the collection name and ends in `.csv` (example: `Main Shelf` → `main-shelf.csv`). The server returns it as an attachment.
- An empty collection remains downloadable as a header-only file.
- The importer explicitly allows the `estimated_price` header as the export's additional column and ignores its value when creating items. It does not use CSV data to change `CollectionItem.estimated_price` or create a price check. Ordinary US-21 files without this column remain valid.
- After confirmed rows are saved, estimated prices are looked up separately through the existing US-13 pricing flow; those prices come from eBay, not from `estimated_price` cells in the uploaded file. A pricing lookup failure does not invalidate the imported row.
- The importer must recognize the seven-column exported file and not classify an otherwise valid row as invalid merely because it contains `estimated_price`.

## Game matching and round-trip limit

The agreed headers contain `title`, not a stable game identifier. Exact identification of a game among distinct games sharing the same title is therefore **not guaranteed**. The importer applies US-21's matching behavior: report multiple matches and let the collector choose, rather than silently selecting the wrong game or marking a syntactically valid row invalid. US-22 round-trip means an exported row can be parsed and reaches the normal found/multiple-match resolution flow without invalid-row status; it does not promise automatic, identity-preserving re-import for ambiguous titles. Adding an identifier column would require an explicit change to the agreed format and user stories.

## CSV formula-injection protection

CSV quoting alone does not prevent spreadsheet software from evaluating text beginning with formula markers. Protect **text cells only** (title, platform, region, condition, and notes) when their first non-whitespace/control character is `=`, `+`, `-`, or `@`. Price columns are numeric values and must not receive text-prefix protection; their decimal serialization remains unchanged.

**Canonical protection rule:** prefix risky text with an apostrophe (`'`) so spreadsheet applications treat it as text. To keep literal leading apostrophes distinguishable in the importer, double a text cell's first apostrophe when it is already present. The importer reverses this protection encoding for text values: remove one apostrophe from a doubled leading apostrophe, or remove the protection apostrophe when it precedes a formula-risk value (possibly after leading whitespace/control characters). It does so only for text columns. This makes the exported text usable in spreadsheets and preserves the source text on import when the canonical escaping rule is followed.

Tests must cover formula markers after leading whitespace/control characters, literal leading apostrophes, and numeric values. If an importer implementation cannot reverse the specified encoding, that is a compatibility defect to resolve before claiming round-trip support.

## Filename and response safety

- Derive the filename from the collection name. **Canonical proposed normalization:** lowercase; replace whitespace runs with `-`; remove/replace path-reserved and control characters; trim leading/trailing dots, spaces and hyphens; use `collection` if empty; append `.csv`.
- Use a safe `Content-Disposition: attachment` filename; collection names must not enable path traversal, control-character injection, or header injection.
- Exact Unicode transliteration is not specified. Preserve safe Unicode letters if the framework supports a safe encoded filename; otherwise use a deterministic ASCII fallback. Document and test the chosen behavior.

## Security requirements

- Authentication and server-side ownership checks are mandatory for every export. Use the existing owner-scoped collection queryset and `IsCollectionOwner` pattern.
- A non-owner must not learn whether another user's collection exists. Match existing collection detail behavior (not found) for non-owned IDs.
- Include only items from the requested collection. Do not expose internal IDs, price-check history, or another user's data.
- Apply the formula-injection protection above to textual cells only. Do not alter numeric price cells.
- Use `text/csv; charset=utf-8` and a safe attachment disposition. Export is read-only and has no external API side effects.

## US-21 compatibility

The US-21 importer accepts the exact seven-column export headers and order above, with `estimated_price` explicitly allowed as an optional export-only column. Its downloadable template contains the six ordinary import columns, and ordinary six-column input remains accepted. The importer ignores estimated price for persistence, accepts UTF-8 BOM, parses comma or semicolon delimiters and CRLF, model codes, platform abbreviation/name, blank prices, escaped multiline text, and the formula protection encoding. It preserves duplicate rows as separate import candidates. Ambiguous titles follow the multiple-match selection flow; exact identity is not guaranteed.

US-21 rejects uploads above 2 MB as required by its acceptance criteria, while US-22 has no export-size limit. Therefore an export larger than 2 MB cannot currently be re-imported; the round-trip criterion is guaranteed only for exports within the US-21 upload limit. Resolving this size-boundary conflict requires a product decision. The importer accepts both comma and semicolon separators per US-21; exported files always use comma.

Integration/contract tests feed representative exports through the actual importer and assert no rows are invalid solely due to the export format or `estimated_price` column. Parser acceptance does not remove the need for user selection where titles are ambiguous.

## Out of scope

- Implementing the importer, preview, or game matching (US-21).
- Importing estimated prices or creating price-history records from CSV.
- Exporting another user's public collection.
- Database model changes or migrations.
