
# Retroteka Agent Guide

## 1. Project overview

Retroteka is a Django REST Framework API with a React/Vite single-page frontend. PostgreSQL stores application data; Docker Compose defines the local `db`, `backend`, and `frontend` services.

Backend applications:

- `users/` — user accounts, authentication, and roles.
- `collection/` — collections, collection items, ownership and collection API behavior.
- `games/` — game/platform data, IGDB integration and search.
- `pricing/` — estimated prices and price history, including eBay integration.

## 2. Project structure

- `backend/` — Django project, application code, settings, and Python dependency files.
- `backend/tests/` — pytest backend tests and shared fixtures.
- `frontend/` — React/Vite application, source, npm scripts, and frontend tests under `src/`.
- `docs/` — project overview, requirements, data model, architecture, user stories, wireframes, ADRs, and feature specifications.
- `.github/workflows/` — GitHub Actions CI/CD workflows.
- `docker-compose.yml` — local PostgreSQL, backend, and frontend services.

## 3. Documentation

- Read `docs/05-uporabniske-zgodbe.md` before implementing a user-facing story; it contains the acceptance criteria.
- Read `docs/06-wireframes.md` and the referenced wireframe when changing a screen or interaction.
- Read relevant files in `docs/adr/` before changing an architectural decision or a design with an existing ADR.
- Read the relevant `docs/specs/` feature `spec.md`, `plan.md`, and `tasks.md` before implementing a specified feature. These files refine stories; they do not prove that the feature exists.
- Consult `docs/02-funkcionalnosti-in-obseg.md` for feature scope, `docs/03-podatkovni-model.md` for data relationships, and `docs/04-arhitektura-in-tehnoloski-sklad.md` for architecture when work touches those areas. `docs/01-zasnova-resitve.md` and `docs/07-pregled-projekta.md` provide broader context.

## 4. Development commands

Use the repository's existing commands. Do not invent package scripts or service names.

Install development dependencies when working outside the containers:

```sh
# From backend/
pip install -r requirements-dev.txt

# From frontend/
npm ci
```

Start services from the repository root:

```sh
docker compose up --build
```

README database setup commands (run after services are available):

```sh
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py loaddata platforms
```

Backend lint (from `backend/`, as in CI):

```sh
ruff check . --select E4,E7,E9,F
```

Backend tests (from repository root, as in README):

```sh
docker compose exec backend pytest
```

Frontend commands (from `frontend/`; scripts are defined in `package.json`):

```sh
npm run lint
npm run test:coverage
npm run build
```

## 5. Coding conventions

- Follow the existing Django/DRF app structure: models for persisted entities, serializers for API representation and validation, viewsets/actions for endpoints, and permission classes for access control. Put shared business logic in an appropriate existing service/module.
- Follow existing React functional component and hooks patterns. Use the shared Axios client in `frontend/src/api/client.js` for API requests.
- Follow local naming: Python modules and functions use `snake_case`; React component files/components use the existing PascalCase component naming; backend tests use `test_*.py`, frontend tests use `*.test.*`.
- Add tests alongside the existing backend pytest suite or frontend Vitest/Testing Library tests, matching nearby fixtures and patterns.
- Reuse existing serializers, permissions, API helpers, and business logic. Do not copy/paste or create a second implementation of behavior already provided by the project.
- Ruff settings are in `backend/pyproject.toml`; frontend lint/build/test scripts are in `frontend/package.json`.

## 6. Safety rules

- Never read, print, or expose secrets from `.env` or `.env.example`. Do not modify either file.
- Do not modify GitHub workflow files, database migrations, or `frontend/vite.config.js` without explicit user permission.
- Do not run `git push --force` or destructive commands.
- Preserve the user's local changes. Inspect `git status` before editing, avoid overwriting unrelated work, and never discard or reset user changes.
- Do not commit or push unless the user explicitly asks.
- Never approve your own pull request, remove the `needs-human` label yourself, or bypass branch protection, required reviews, CI, or merge queue.

## 7. Mandatory verification

Before completing code changes, run backend lint and backend tests, plus frontend lint, frontend tests, and frontend build using the commands above.

Report any command that fails, including its relevant output. If a check cannot be run, say so and why. Never claim a test or check passed unless it was actually run successfully.

## 8. Git workflow

- Do project work on a dedicated feature branch; keep changes focused and suitable for a pull request targeting `main`.
- Open one pull request per issue and link it using `Closes #<issue-number>`.
- Do not merge a pull request yourself. Leave review and merge to the user or designated maintainer.

## 9. Issue handling and implementation scope

These instructions apply both to the AI agent implementing an issue and to the separate agent reviewing the pull request.

Before starting work:

- Read the issue description and all relevant comments.
- Check the Issue Type and labels.
- Read relevant project documentation and existing specifications.
- Identify acceptance criteria and expected behavior.
- If a key requirement is missing, document the ambiguity in the pull request and state any necessary assumption. Do not invent production behavior.

### Scope based on issue type and size

- `Bug` or `Task` with the `size:small` label: make the smallest change that resolves the issue and run the relevant targeted checks and tests. Do not expand the scope.
- `Bug` or `Task` with the `size:large` label: publish a short implementation plan and list of checks in an issue or pull request comment before making changes. Implement in steps and run the stated checks.
- `Feature`: prepare a `spec`, `plan`, and `tasks` before implementation and publish them in the pull request. Keep them concise for `size:small`; break `size:large` work into smaller verifiable steps. Human approval is mandatory regardless of size.
- If the size label is missing, or both `size:small` and `size:large` are present, ask the maintainer for clarification or document the ambiguity in the pull request. Do not guess the size.

Always follow the existing architecture, documentation, and project conventions. Add or update tests when required by the change. Do not introduce new dependencies without justification.

## 10. Pull request and independent review

- Open one pull request for one issue and link it using `Closes #<issue-number>`.
- The review must be performed by a separate reviewer role or agent that did not implement the changes.
- The reviewer must check correctness, security, regressions, acceptance criteria coverage, and CI results.
- The reviewer must leave concrete comments describing any problems and the required corrections.
- Do not approve a pull request while unresolved issues or requested changes remain.
- The implementation agent may address review comments in at most three repair rounds.
- After the third unsuccessful repair attempt, stop automatic changes, add the `needs-human` label to the pull request, and document what remains unresolved.
- Every change made in response to a review must pass CI again and be reviewed again by the independent reviewer.
- Approval must apply to the latest version of the pull request. An approval of an earlier version does not count after further changes.

## 11. Merge policy

Automatic merging is allowed only when **all** of the following conditions are met:

1. The Issue Type is `Bug` or `Task`.
2. The issue has the `size:small` label.
3. An independent reviewer has approved the latest version without unresolved comments or requested changes.
4. All required CI checks and merge queue checks have passed.
5. The pull request does not have the `needs-human` label.
6. The pull request does not modify sensitive files or security-related configuration.

Human approval is mandatory for:

- Every `Feature`.
- Every issue labeled `size:large`.
- Every pull request labeled `needs-human`.
- Every pull request that modifies agent instructions or configuration, including `AGENTS.md`, `SKILL.md`, `.mcp.json`, and `.github/mcp.json`.
- Every pull request that modifies GitHub Actions workflows or pipeline configuration under `.github/workflows/**`.
- Any other security-sensitive configuration or file.

Automatic merging is prohibited for these sensitive changes, even when CI and the independent review pass.

The agent must never:

- Approve its own pull request.
- Remove the `needs-human` label to enable automatic merging.
- Bypass branch protection.
- Bypass required reviews or CI checks.
- Bypass the merge queue.
- Merge a pull request when human approval is required.

The final merge decision remains with the user or designated maintainer whenever the policy requires human approval.
