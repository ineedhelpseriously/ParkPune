# ParkPune • Pune city

The Roadside map contains 70 records across Pune. Twelve P1/P2 polygons alternate by calendar date in India. The remaining 58 have direct OpenStreetMap evidence of parking but no confirmed date schedule. They include 11 point locations, nine parking areas and 38 curb sections. The latter are sections of five mapped road ways split at junctions, not counts of spaces. The overview shows 64 records for either date parity before any reports-only filter. Zoom to level 16 for individual features. Blue means mapped with no vacancy reading. Check current signage and access. The data does not establish permission, continuous parking along a marked side or real-time availability.

**Sources.** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The linked nodes and ways are shown on each card. [Parisar](https://www.parisar.org/parisar-in-media/blogs/making-a-city-walkable-fix-the-parking) independently describes the Aundh DP Road bays. The Sources panel distinguishes area guidance from parking geometry, including [Maha Metro’s October 2024 mobility plan](https://www.punemetrorail.org/download/Updation%20of%20CMP%20for%20PMR.pdf#page=143), Table 2-58. Its survey values never generate availability. The [Pune parking study](https://www.ictct.net/wp-content/uploads/26-Maribor-2013/26-Abhyankar-Full-paper.pdf#page=7) explains the P1/P2 convention.

Run node import-parking.cjs parking-export.json road-export.json with the two Overpass exports described in that file to refresh mapped-parking.js. Review new records, access, exclusions and duplicate features before publishing. The street-network.json dataset is only used for street search. The original twelve alternating sections remain in parking-rules.js. Availability reports expire after five minutes and at Pune midnight. Hourly trends need observations from at least three eligible dates for that section and hour. The system keeps the last reading per hour over 42 days, up to 12,000 readings.

[Issue map](https://parkpune.vercel.app/?tool=pmc) groups unresolved observations by place and category. Sign in with Google before submitting to track reports across devices. Guest history stays separate. Only the private studio session can update cases or export reports. Open the private studio, follow Driver map, then Issues to print or download a CSV when cases exist. Review the suggested destination and jurisdiction manually. Data includes places with unknown access and the Pune City subdistrict is not an official PMC service boundary. No report is forwarded automatically.

Priority uses category severity (1–5), time decay (100% up to one day, 60% up to seven days, 25% thereafter) and verification (guest half weight). Only the strongest report per profile, up to ten distinct profiles per group, contributes. These are prototype settings and do not represent PMC policy.

**Data and licensing.** [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Both pune-spots.json and pune-places.json are available under ODbL. Run node import-city.cjs manually for a fresh Overpass extract from relation 10351626. The snapshot date is recorded in pune-places.json. Unnamed sites use nearby place labels. Known restricted sites are filtered out, customer-only sites are flagged. No API key is needed for navigation. See [Firebase setup](FIREBASE.md) for configuring Google sign-in on a new deployment.


[Live website](https://parkpune.vercel.app/) · [Garage studio preview](https://parkpune.vercel.app/admin.html)

## Run locally

Install Node.js 24 and Git, then run the following commands.

```sh
git clone https://github.com/ineedhelpseriously/ParkPune.git
cd ParkPune
npm ci
npm start
```

Local development uses a file-backed server. You can edit and test both screens without any Vercel credentials.

## Where to make changes

| Area | Files |
| --- | --- |
| Driver UI and map | `index.html`, `street.css`, `app.js`, `street.js`, `driver.js` |
| Garage studio and floor plans | `admin.html`, `admin.js`, `studio.css` |
| Shared parking model and road geometry | `model.js`, `roads.js` |
| Shared reservation logic | `garages.cjs` |
| Local HTTP server | `server.cjs` |
| Production API and private storage | `api/state.js` |
| Build and routing | `build.cjs`, `vercel.json` |
| Browser tests | `check.cjs` |

Work on a feature branch and open a pull request into main. The Vercel project is connected to this repository. Run `node build.cjs` to check the production build. If you add a browser asset, include it in both the local server file list and the build script.

Production uses `BLOB_READ_WRITE_TOKEN` and `STUDIO_KEY` from Vercel. Keep secrets, private studio links, and reservation data out of Git and pull requests.

Open [the map](http://127.0.0.1:4173/) and [Garage studio](http://127.0.0.1:4173/admin.html) in separate windows. Map tiles require internet. The sun or moon button saves the theme across both screens.

## Presentation

1. Explore FC Road and JM Road. Select a curb to submit a community report. Gray means unknown. Reports expire in five minutes.
2. Open Garage studio on the server computer. Select a site, add a floor, resize its frame with the lower-right handle or enter dimensions. Insert a batch of EV or Green bays. Drag to move and select to rotate, renumber or change mode. Publish to update drivers within a few seconds.
3. Use Book ahead, select an arrival time and a facility, then reserve a numbered bay. Check the same time in a second browser. Cancel through My bookings on the original device.

## Data and limitations

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the map, road geometry and locations under ODbL. The three descriptive labels correspond to [FC Road underground](https://www.openstreetmap.org/node/2273971079), [FC Road north underground](https://www.openstreetmap.org/way/1348639838), and [JM Road surface parking](https://www.openstreetmap.org/way/217431387). Polygon markers are approximate. Paid access is mapped. Current opening, ownership and permission to book are unverified. Check signs at the location.

Garage layouts, rates, occupancy and payment are simulated. Walk-in bays appear only in current availability. Valet bays are reservable. Green indicates low-emission vehicles and EV includes charging. The frame is measured in pixels and is not an engineering drawing. Maximum frame dimension is 20,000 px. Insertions depend on remaining space. The server limits requests to 2 MB.

Published layouts and reservations persist in garages.local.json on the Node server. Cancellation receipts are stored in the browser. Previous browser-only prototype data is separate. Do not publish the data file. The local server accepts layout changes from localhost only.

For a trusted LAN demo start node server.cjs followed by the host's private IPv4 address instead of npm start. Share the second printed URL including its private fragment only with trusted participants. The HTTP link grants shared reporting and demo booking access. Firewalls may prevent access.

Run npm test with Edge installed against a fresh local demo. Tests temporarily change a mapped curb report and FC layout, create and cancel a booking, and restore the original layout. Avoid running tests during presentations.

## Website safeguards and access diagrams

Drivers can review bookings before confirming. Interrupted booking attempts can be checked in My bookings on the same browser. Keep the cancellation receipt in local storage. Draft layouts are saved per facility on the editing device and offered for recovery when the published revision still matches.

The entry and exit diagrams are illustrations. FC Road uses [OSM service road 1117975151](https://www.openstreetmap.org/way/1117975151), FC Road North uses [driveway 1348639839](https://www.openstreetmap.org/way/1348639839) and [entrance 12475106960](https://www.openstreetmap.org/node/12475106960), and the JM Road example uses [nearby service road 1117971042](https://www.openstreetmap.org/way/1117971042). Check signs. These are not verified navigation routes.

Each floor has a through aisle with an entry and exit. Studio can reverse traffic, move the aisle or find an open strip. Objects may not overlap it.

The live site uses private Vercel Blob storage for reports and garage data. Production publishing requires the private studio URL. The localhost rules above apply to local development only.

## Finding a bay and using tickets

Filter paid parking by bay type to update map counts, floor counts and available choices together. Pick near entry selects the nearest matching free bay on the chosen floor, measured from the floor diagram's entry point. With All bays selected, the shortcut looks for a standard car bay.

My bookings shows the next booking first. Save ticket downloads a PNG. Calendar exports an ICS event with a 15-minute reminder. Imported events are independent of ParkPune, so remove them manually after cancellation. Book again opens the same facility with the previous duration and bay type, subject to availability. It still requires confirmation.

## Pilot walkthrough

Use the driver map at /, the [gate desk](https://parkpune.vercel.app/attendant.html), the [studio](https://parkpune.vercel.app/admin.html) and [operations](https://parkpune.vercel.app/operations.html). The grid icon opens all services. Localhost enables staff tools. On Vercel start from the private studio bookmark, then follow Operations or Driver map. The secret grants all staff privileges. Keep it out of screenshots, shared links and commits. The roster documents shifts and roles without separate accounts.

1. Choose a garage and Book ahead. Review a bay and tick Start now to demonstrate immediate check-in. Confirm simulated UPI, show the QR or copy the check-in code. In the gate desk verify the demo vehicle, floor and bay, mark parked, then mark departure. Check the wallet and rate the visit. A QR grants check-in and departure access. Keep tickets private.
2. Try Near me, My car, the hourly Outlook, EV charging filters and monthly walk-in passes. GPS and camera require HTTPS or localhost and browser permission. Pins are local. Reminders and status updates require an open page. Forecasts are illustrative. The walk-in pass gives no reserved bay or charging entitlement.
3. Use Community to ask for a street check. Use another browser near that segment to reply with a fresh photo. Open Inbox for reports and updates. The authority queue is internal. No agency is contacted. Use staged, non-sensitive photos without faces, plates or private documents. Location checks are indicative. Device-local identity and review tools are for demonstration.
4. Add a lot in Operations, approve it and allow up to a minute for the directory to refresh. Trace a local plan in Studio, edit bays and publish. The original plan stays in the tab. The default concurrent reservation limit is 35% per floor rounded down with at least one slot when enabled. Set zero to disable. The default premium is 15%. The default grace period is 15 minutes with half credit for a missed arrival. Walk-ins use counters. Historical occupancy reflects recorded reservations.
5. Use Operations for charger approvals and sessions, pass validation, staff, offers, reports, disputes, refunds and settlements. Money, payouts, plates, partner sites and charger data are simulated. No bank, hardware, FASTag, ANPR or government connection is configured.

## Development

The driver services are in hub.js and booking.js. The gate desk uses attendant.js and lifecycle.cjs. Community and operations each have a browser script, CSS, server module and test file. The routes in vercel.json use api/state.js and api/services.js. Local shared state uses ignored *.local.json files. Production uses a private Vercel Blob store and STUDIO_KEY. No Firebase service is required. Browser polling pauses in hidden tabs for the main feeds. Public garage and street views refresh about every 15 and 20 seconds. Monitor hosting and storage usage before wider rollout.

Run node --test *.test.cjs for model tests, npm test with the local server running for Edge, and node build.cjs for the public bundle. Only files listed in assets.cjs and generated vendor scripts are needed in dist. Never publish local databases or studio keys.
