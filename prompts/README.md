# Prompts

This folder holds the master project prompt and working notes used to build the system.

## Files

- `master-project-prompt.md` — the authoritative specification supplied by the business owner (scope, mandatory phase
  order, domain rules, exclusions, documentation deliverables). Add it here if it is not already present; it is the source
  of truth when this repository and memory disagree.
- `README.md` — this file.

## How the prompt is applied

1. The prompt is read in full before each phase.
2. Phase order is strict: database → backend → frontend → integration. Frontend work does not begin until the API is
   sufficient and documented.
3. Mandatory exclusions are enforced in review: no accounting/journal entries/financial statements, no payroll, no
   microservices.
4. The verification rules in the prompt override optimism: anything not executed is listed as unverified in
   `IMPLEMENTATION_STATUS.md`.

## Prompt maintenance

- Do not rewrite the original prompt to match what was built. Record deviations in ADRs (`docs/adr/`) and status docs.
- When the owner changes requirements, append a dated note here and update `IMPLEMENTATION_STATUS.md`.
