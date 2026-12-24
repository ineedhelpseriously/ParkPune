# Street colour pilot

**Decision: keep colours opt-in.** Use Road colours on the Street tab and zoom to 16 or higher. Space likely means a recent observation of at least one free spot on the stretch. Occupancy counts and legal permission are separate questions. A dashed line means the mapped rule excludes parking today. Unknown rules remain grey regardless of observations.

## Geometry and inputs

Both roads.js and street-network.json are present. The latter supports street search. The shared rules module cuts the former by cumulative distance. Geometry from [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright).

| Corridor | Each side | Approximate length per stretch | Rule |
| --- | --- | --- | --- |
| FC Road, facing north | 16 | 87 m | Unknown |
| JM Road, facing south | 16 | 98 m | Unknown |

Existing IDs remain on first halves and second halves add b. An old midpoint lies at the cut. The directory also contains 58 parking features without date rules and 12 alternate-day polygons. See [rule evidence](rules.md).

A reading decays exponentially over 20 minutes. Only the latest reading per contributor during the past hour on the current Pune date counts. Photo and GPS checks have four times the weight of quick signals. Suspended or contested entries are excluded. Reputation scales weights from 0.3 to 1. A total weight below 0.45 is grey. At sufficient confidence, a weighted mean below 0.33 is red, 0.33 to below 0.66 yellow and 0.66 or higher blue.

## Offline simulation

Run `node segments-study.cjs`. Three synthetic days per rate, uniformly random positions across 32 sides of a single road, five-minute sampling from 11–14 and 17–21 IST. Each synthetic reading has full trust and an independent contributor. Coloured share assumes every rule is known and allowed, an optimistic upper bound. No simulated responses are written to app storage.

| Answers per hour | Under 30 minutes | Median age among present | Coloured share |
| --- | --- | --- | --- |
| 3 | 3.9% | 28 min | 2.2% |
| 15 | 21.0% | 26 min | 12.9% |
| 40 | 46.6% | 21 min | 35.9% |

## Field validation pending

No real agreement measurement is available. Recruit 8–10 participants for five days. Have an independent walker count free legal spots on five sign-checked stretches three times per day during those peak windows. Log all sampled stretches including grey. Record time, section, ageMin (null if absent), color, counted (red for zero, yellow for one, blue for several) and the count. Only use the app when stopped. Export a JSON array and run `node segments-study.cjs observations.json` to score coverage and agreement among non-grey observations. Require at least 60% coverage and 80% agreement before enabling by default.
