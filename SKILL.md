---
name: spec-adr-review
description: Review a pull request or branch diff against Retroteka feature specifications, user stories, and architectural decisions; use after implementation or before merge.
---

# Review Retroteka changes against specs and ADRs

Check whether the changed behavior follows the project requirements and documented architecture. Review the current pull request diff against its target branch; do not treat a story or plan as proof that code exists.

## Review steps

1. Identify changed files and summarize the behavior they change. Ignore generated output, dependencies, and unrelated changes.
2. Read the relevant user stories in `docs/05-uporabniske-zgodbe.md` and the feature scope in `docs/02-funkcionalnosti-in-obseg.md`.
3. For changed screens, read the matching section of `docs/06-wireframes.md` and the referenced image in `docs/wireframes/` when it clarifies interaction or layout.
4. For specified features, read the applicable `docs/specs/<feature>/spec.md`, `plan.md`, and `tasks.md`. Treat these as requirements and context, then verify implementation in code and tests.
5. Read applicable ADRs under `docs/adr/` and architecture or data-model docs when the change affects API boundaries, persistence, authentication, integrations, or deployment.
6. Compare each relevant acceptance criterion and decision to the actual changed code and tests. Check authorization, privacy, error states, and persisted behavior where relevant.
7. Report only actionable mismatches or uncertainty. Do not invent requirements or call a feature missing solely because a task list is incomplete.

## Output

Start with a short overall summary. For each confirmed deviation, include:

- **Code location:** file and line or the specific behavior.
- **Requirement:** user story acceptance criterion, feature spec section, or ADR number and decision.
- **Mismatch:** what the implementation does and why it differs.
- **Suggested fix:** a concrete change that would align it.

If the documentation is missing, conflicting, or too vague to decide, mark the point **Unclear** and state what information is missing. If no deviations are found, say so and briefly list which stories/specs/ADRs were checked. Keep the report concise and separate confirmed deviations from uncertain points.

## Boundaries

- Review only the requested diff and requirements needed to assess it.
- Do not change code, create issues, or post comments unless separately requested.
- Do not treat generated or vendored files as implementation unless they are the subject of the change.
