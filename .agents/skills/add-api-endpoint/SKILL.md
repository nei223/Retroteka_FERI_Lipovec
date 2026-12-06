---
name: add-api-endpoint
description: Use when adding or changing a Django REST Framework API endpoint in Retroteka.
---

# Add a Retroteka API endpoint

Read the root `AGENTS.md` first and follow its safety and verification rules.

## Inspect first

- Read the applicable user story and acceptance criteria in `docs/05-uporabniske-zgodbe.md`; also read a matching `docs/specs/` spec/plan/tasks set when present.
- Check relevant architecture/data-model documentation and ADRs before changing an established design.
- Inspect the target app's `models.py`, `serializers.py`, `views.py`, `permissions.py`, and `urls.py`; inspect `backend/config/urls.py` if API mounting matters.
- Read nearby `backend/tests/test_*.py` files and `backend/tests/conftest.py` for fixtures, API client setup, route naming, and assertion style.

## Implement

- Keep behavior in the existing Django app responsible for the resource. Follow current DRF patterns: serializers validate/shape data, viewsets handle requests, and permission classes enforce access.
- Add or update a serializer when request validation or response shape requires it. Reuse existing serializers and shared service logic instead of duplicating behavior.
- For owner-scoped resources, filter the queryset by the authenticated user and retain the relevant object permission check. Do not rely on frontend hiding as authorization.
- Register routes through the app's existing `SimpleRouter` where appropriate; preserve the `/api/` mounting pattern and existing basename conventions.
- Keep external service calls in their existing backend integrations and mock them in tests. Do not add a dependency or alter models/migrations unless the task requires it and the user has authorized it.

## Tests and verification

- Add pytest coverage in `backend/tests/` for success, validation errors, authentication/permissions, ownership and not-found behavior as applicable. Assert response status/body and persisted side effects; include negative access cases.
- Reuse existing fixtures and API-client helpers rather than creating duplicate test setup.
- Run backend tests and required project verification from the root `AGENTS.md`; report failures and checks not run. Do not claim tests passed without running them.

## Safety

Follow all root `AGENTS.md` rules. In particular, preserve local changes and do not read secrets, edit protected configuration/workflow files or migrations, or commit/push without authorization.
