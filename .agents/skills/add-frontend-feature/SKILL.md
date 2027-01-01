---
name: add-frontend-feature
description: Use when adding or changing a user-facing React feature in Retroteka's frontend.
---

# Add a Retroteka frontend feature

Read the root `AGENTS.md` first and follow its safety and verification rules.

## Inspect first

- Read the relevant user story and acceptance criteria in `docs/05-uporabniske-zgodbe.md`, matching wireframe in `docs/06-wireframes.md`, and any applicable `docs/specs/` documents.
- Read related ADRs and architecture documentation if the change affects frontend/backend boundaries or another established design.
- Inspect the relevant page in `frontend/src/pages/`, reusable components in `frontend/src/components/`, route setup in `frontend/src/main.jsx` when routing is involved, and auth context when login state matters.
- Inspect `frontend/src/api/client.js` and nearby tests (`*.test.*`) to learn the existing API and Vitest/Testing Library patterns. Check `frontend/package.json` for available scripts; do not invent packages or commands.

## Implement

- Follow the existing functional React component and hooks style. Keep reusable UI in existing components when that matches nearby code; avoid duplicating a component or helper that already exists.
- Use the shared Axios client from `frontend/src/api/client.js` for API calls so its base URL, bearer token, refresh, and session-expiry behavior remain in effect.
- Keep server-side validation and authorization authoritative. Frontend checks improve interaction but do not replace backend permissions.
- Match existing loading, error, empty-state, accessible-label, and responsive-layout patterns relevant to the page.
- Do not add dependencies or edit `frontend/vite.config.js` unless explicitly authorized.

## Tests and verification

- Add or update Vitest tests with React Testing Library in the relevant `*.test.*` area. Cover the user-visible success path, user interaction, loading/empty/error states, and API failure behavior as applicable; mock the shared client and browser APIs where needed.
- Run frontend tests, lint, and build using the commands in root `AGENTS.md`. Also satisfy its backend verification requirements for code changes. Report failures or checks not run accurately.

## Safety

Follow all root `AGENTS.md` rules. Preserve local changes, do not inspect or modify secrets, and do not edit protected configuration/workflow files or commit/push without authorization.
