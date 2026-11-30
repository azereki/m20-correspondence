# Combat console

The console remains in the self-contained sheet engine. No new runtime dependencies or build steps are required. Tracker integration is a separate follow-up; initiative still rolls in Roll20 and returns its result normally.

## Character data

Weapons retain their existing fields and unknown properties. Optional additions are `id`, `category`, `ammoCapacity`, `ammoLoaded`, `ammoReserve`, and `reloadTiming`. No numeric capacity is derived from `clip`. Generated weapon IDs persist in the sheet app and exports; explicit IDs survive renaming and reordering. Shared legacy sheets without IDs remember their initial weapon definitions locally. If whoever built the file changes an unidentified weapon definition, it is treated as a new weapon rather than inheriting another weapon’s ammunition.

`combatTransactions` is an internal per-weapon list of applied action IDs, saved alongside ammunition. It prevents a result collected again after a refresh from consuming ammunition twice. Preserve it when editing/importing the character. Starting a new turn clears transaction IDs once no actions remain pending or uncertain; archived actions cannot execute again.

Shared sheets save only ammunition, transaction IDs, and fields explicitly edited by the viewer. Changes to other fields in the character file remain visible. Identical legacy entries use their occurrence within the same definition to distinguish paired weapons; export the assigned IDs before reordering indistinguishable copies.

## Difficulty and damage

The console uses weapon difficulty plus a maneuver modifier, with the result editable for each action. A custom `difficultyModifier` is relative; when absent, legacy custom `difficulty` remains an absolute target, displayed as the equivalent adjustment from the weapon base. The weapon default changes only through the explicit save-default button. Results outside 2–10 require correction before rolling.

Ordinary planned actions change dice through Allocation; they do not expose an ignored adjustment field. Quick and exceptional actions retain their adjustment control. Damage starts with the weapon or applicable maneuver pool plus attack successes minus one, never less than zero extra dice. Ambiguous or special maneuver damage prompts for the expression, and extra dice remain editable.

## Execution and recovery

Each action has its own ID, trait expression, allocation, difficulty, timing, notes and status. Executing freezes a structured request, including the character name and unique attempt ID. Sending or pending actions cannot be edited or cancelled. A result is associated with that action and the originating Roll20 tab, not with the current tray selection. Completed ordinary actions keep their allocation in the turn budget. New turn archives results; it does not replenish resources.

Up to four transient polling failures are tolerated, resetting the counter on a successful pending response. Explicit terminal errors immediately require reconciliation.

A pending action survives a same-origin refresh and exposes Check result. A lost start acknowledgement becomes uncertain. Reconcile it against Roll20 chat; do not automatically retry, restore ammunition or send a fallback command. Closing or switching away from the character does not resend the request. Roll20 tab reloads lose the extension’s in-memory jobs and require reconciliation. Terminal job results remain available for repeated polling during their retention window.

Same-origin Web Locks grant one page control; other views are read-only and receive storage updates. Close the controlling view and reopen another view to transfer control. Browser/website boundaries cannot synchronize without a server. Standalone sheets where storage is blocked work for the current session and display an export warning.

## Tests

Run the repository checks in AGENTS.md, plus:

```sh
node --test tests/combat.test.js
CHROME=/path/to/chrome node tests/e2e/combat.js
CHROME=/path/to/chrome node tests/e2e/combat-review.js
```

The combat browser test uses a structured bridge mock to exercise budgets, wounds, per-action difficulty, specialty defaults, ammunition, reloads, exceptional actions, damage, initiative, uncertain delivery, repeated clicks, refresh, multiple views and mobile overflow. The existing app and extension suites exercise the real extension against mock Roll20. These are not evidence of a live Roll20 game test.
