# Magic console implementation plan

Founder approval is required before integration: keep this work on `codex/magic-console`; do not merge to the default branch, enable auto-merge, deploy, publish, or release without an explicit founder decision. This also applies to any draft PR or handoff.

1. Combine the latest temporary-buff and resource-spending branches with current main, preserving table sync and read-only views; verify their existing tests.
2. Add an opt-in Mage 2e console alongside existing M20 rolls. Capture selected Sphere ranks, classification, modifiers, foci, resources, ritual settings and Storyteller exceptions; use one difficulty calculation for review, submission and history. Above 10, record a Storyteller-supplied supported difficulty and optional success requirement.
3. Model single and extended castings as per-character local records, with frozen attempts, explicit continuation/release/abandonment, checks, interruptions and raw versus adjusted outcomes. Ask the Quintessence duration ruling when first required; do not charge a carried benefit twice. Present unresolved Willpower interactions as explicit rulings.
4. Reuse the resource ledger and Roll20 structured requests. Persist attempts before sending, reconcile uncertain delivery without rerolling, and apply costs once. Serialize competing views and respect read-only sheets. Record Paradox only on confirmation, guard repeat assessments, preserve pending overflow and ask for its disposition.
5. Provide all five countermagick entry points with manual pool, difficulty, cost, opposition and notes until verified 2e procedures are available. Record released Effects and offer explicit temporary-buff creation.
6. Test calculation boundaries, casting transitions, resources and duplicate responses, persistence and browser views, legacy JSON and themes; run repository checks and relevant browser integration tests. Clearly distinguish mocks from a live Roll20 check.

Unresolved rules are Storyteller inputs, not M20 defaults: ritual Quintessence duration; automatic success versus botch and botch mitigation interactions; ritual Paradox formula combination, witnesses, round count and timing; coincidental botch and failure Paradox; mitigation effects; track conflict disposition; and the precise five countermagick procedures. Store each applicable ruling with the casting and expose its calculation.
