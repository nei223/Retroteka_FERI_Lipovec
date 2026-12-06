---
name: write-adr
description: Use when documenting or updating an architectural decision for Retroteka in docs/adr/.
---

# Write a Retroteka ADR

Read the root `AGENTS.md` first and follow its safety rules.

## Inspect first

- Read `docs/adr/adr-template.md` and at least one nearby ADR, preferably the most recent relevant one, to match the repository's structure and level of detail.
- Read the architecture overview and related ADRs in `docs/adr/`; inspect relevant user stories/specifications if they motivate the decision.
- Check existing filenames and numbering before creating an ADR. Use the next available number; do not overwrite another decision.

## Draft

- Describe the actual context and decision question, then record decision drivers and realistic alternatives where useful.
- State the chosen option and rationale explicitly. Include consequences/trade-offs and how the decision can be confirmed when relevant.
- Match the established Markdown style in `docs/adr/` (title, context, decision drivers, considered options, decision outcome, consequences, and supporting information as appropriate). The template's optional sections need not all be copied.
- Link related docs and ADRs using relative paths. Keep the decision focused, durable, and understandable without conversation history.
- Do not invent stakeholder approval, dates, implementation status, evidence, or a decision that the user has not supplied. Mark unresolved points as open/proposed rather than presenting them as accepted.

## Review

- Check that the ADR does not contradict existing decisions; explain supersession or revision when applicable.
- Review links, filename/number, spelling, and consistency with the documented architecture. Keep the change limited to the requested ADR documentation.
- Do not modify application code, migrations, configuration, or workflows as part of writing an ADR unless separately requested and authorized.

## Safety

Follow all root `AGENTS.md` rules. Preserve local changes and do not commit or push unless explicitly requested.
