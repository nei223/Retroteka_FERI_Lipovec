# US-16 – Implementation tasks

## Documentation and implementation

- [x] **D1 — Record the approved scope.** Document the acceptance criteria and reuse of the existing API; explicitly exclude a new aggregate endpoint.
- [x] **F1 — Show collection totals on the owner detail page.** Render estimated value, items without a price, and purchase total from the existing collection detail response.
- [x] **T1 — Add a display regression test.** Verify the owner page displays all three values from its loaded detail response, including zero values for an empty collection.
- [ ] **T2 — Run required project checks.** Backend Ruff and frontend lint, coverage tests, and build passed. Backend pytest remains unverified because Compose cannot start without the absent `.env`, and direct pytest cannot initialize without the required Django/PostgreSQL environment.
