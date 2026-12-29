# QA checklist (spec §13 / §17)

Automated (`npm test`): 17 passing unit/integration tests covering audio quality gates, 32-band log-mel feature extraction, conservative matcher outcomes (`known / possible / unknown / unusable`), canonical message rendering, essential card immutability, features-only retention, raw audio purge, profile export, and cascade deletion.

Manual verification required on reference tablet before pilot:

| # | Scenario | Expected |
|---|---|---|
| 1 | No microphone permission granted | Board works fully; listening shows clear permission error; no crash |
| 2 | Microphone permission revoked while app open | Listening/recording stops with notice; board works |
| 3 | Silence and common background noise | `unknown` or `unusable`; never a fabricated message |
| 4 | Very short, clipped, low-volume audio | `unusable` with `too_short` / `poor_audio_clipped` / `poor_audio_low_level` |
| 5 | New pattern, no matching signature | `unknown` ("I heard you"), optional familiar choices, no forced selection |
| 6 | Two signatures with similar features | Conservative `possible` or `unknown`, never confident false `known` |
| 7 | Same signature at different intensity / distance | Features are level-normalized; check with held-out recordings |
| 8 | Caregiver changes or removes association | History/candidates reflect updated signatures; archived excluded |
| 9 | Child rejects proposed interpretation | `NO / NOT THAT` records `child_rejected`, clears suggestion, board remains |
| 10 | Device restarts while sample saving | No corrupted profile; features-only default minimizes risk |
| 11 | Offline use and app upgrade | App shell cached by SW; IndexedDB migration v1→v2 preserves data |
| 12 | Multiple profiles on same device | Only active child's signatures used for matching; data isolated |
| 13 | Data export followed by profile deletion | JSON export succeeds; delete cascades to cards/samples/events/feedback/blobs |

Held-out evaluation: create signatures from consented examples, then test with separate recordings of the same child. Measure false-match, unknown and missed-event rates; tune thresholds in Caregiver → Profile. Recognition accuracy is not the product's success measure.
