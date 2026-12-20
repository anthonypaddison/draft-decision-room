# Draft Decision Room

Rehearse a Game 2 draft decision across two fictional best-of-three series. Save a plan, change the evidence or draft, and see which assumption broke and which fallback is still playable.

Built for the Cloud9 × JetBrains hackathon, Category 2. All teams, picks and observations are fictional.

## Run locally

From this directory, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [the local room](http://127.0.0.1:8765/) in a current browser. Python serves the static files. The app has zero package dependencies, accounts or remote runtime calls. For a clean demonstration, use a fresh browser context or remove site storage for that local origin.

Run the deterministic engine tests with Node.js 22 or later:

```sh
node --test
```

## Try it

1. Expand **Match evidence and limits**. Meridian contested first dragon by minute eight in 7 of 10 mock red-side matches across the two fictional patches.
2. Choose whether to follow the recommendation or use an available alternative. Add a reason for an override. Use **Save handoff** to keep the decision. Version 1 records the primary and fallback, draft inputs, note, and evidence rows behind the call.
3. Choose **Current patch**. Two of four matches contest, below the rehearsal policy. The recommended plan switches to the top-side trade. The handoff breakpoint reports why the saved call now needs review.
4. Restore **All patches**, then set Meridian’s opener to **Harbor**. The same fallback now applies for a separate reason. Add a **Kestrel** ban and the room requires coach review before a handoff can be saved.
5. Clear the ban, save version 2 and export it. Version 1 remains expandable in the log.
6. Select **Cedar vs. Ember**. Its separate fixture shows 6 of 10 red-side contests across both patches, so the trade is recommended. Select **Current patch** to see 5 of 6 and a switch to the river call. Save a handoff, then return to Rook vs. Meridian; each matchup retains only its own decision history.

## Method

The app filters the selected hand-authored fixture to the opponent’s red-side records. The denominator is every selected red-side match with a recorded synthetic outcome. The primary call requires at least six such matches, an observed contest rate of at least 65%, and Harbor eligibility. When the primary fails either condition, the fallback requires Kestrel. Both plans include a coaching cue for adapting to in-game lane priority or opponent movement. The opponent’s opening pick and the simulated current-game ban constrain availability along with both Game 1 pick sets.

The threshold is a scenario policy chosen to demonstrate how an assumption changes a call. The observed rates are descriptive counts. The prototype has two fixed synthetic matchups, two hand-authored strategy cards and a narrow Game 2 eligibility check. A proper league ruleset, full pick/ban sequence, eligible player pools, patch coverage, plan edits and shared staff review would require additional implementation and testing.

The app retains handoffs under separate browser-storage keys for each matchup on the current origin and exports the latest for the selected matchup as JSON. The original Rook vs. Meridian key and handoff format are unchanged. Switching matchups discards unsaved input changes and restores that matchup’s latest saved decision, or its default controls if nothing has been saved. The selected matchup is restored on reload when browser storage is available. The log is designed for a single operator in one tab. Exported files include notes and source rows. Browser storage or export files can be edited outside the app. Use fictional notes and clear site storage when finished on a shared machine.

### Data adapter boundary

An adapter can pass approved observations through the existing `decide(settings, rows)` interface; optional roster and opponent arguments supply matchup context. A row has `id` (unique source-match identifier), `patch` (normalised patch identifier), `side` (`red` or `blue`) and `contests` (boolean, observed contest by the eight-minute mark). The embedded code assumes that each fixture has a known outcome in each row and that `P2` names the current patch. Before wiring another source into the UI or handoff serializer, validate IDs, sides and event completeness, parameterise the current patch and record the dataset identifier and observation definition alongside the saved rows. This version ships synthetic fixtures only. A saved override retains its rationale and version label. A changed override requires a fresh rationale before saving.
