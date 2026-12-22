# ParkPune • Shivajinagar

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

Layouts, rates, demand, alternate-day restrictions, occupancy and payment are simulated. Walk-in bays appear only in current availability. Valet bays are reservable. Green indicates low-emission vehicles and EV includes charging. The frame is measured in pixels and is not an engineering drawing. Maximum frame dimension is 20,000 px. Insertions depend on remaining space. The server limits requests to 2 MB.

Published layouts and reservations persist in garages.local.json on the Node server. Cancellation receipts are stored in the browser. Previous browser-only prototype data is separate. Do not publish the data file. The local server accepts layout changes from localhost only.

For a trusted LAN demo start node server.cjs followed by the host's private IPv4 address instead of npm start. Share the second printed URL including its private fragment only with trusted participants. The HTTP link grants shared reporting and demo booking access. Firewalls may prevent access.

Run npm test with Edge installed against a fresh local demo. Tests temporarily change a JM report and FC layout, create and cancel a booking, and restore the original layout. Avoid running tests during presentations.

## Website safeguards and access diagrams

Drivers can review bookings before confirming. Interrupted booking attempts can be checked in My bookings on the same browser. Keep the cancellation receipt in local storage. Draft layouts are saved per facility on the editing device and offered for recovery when the published revision still matches.

The entry and exit diagrams are illustrations. FC Road uses [OSM service road 1117975151](https://www.openstreetmap.org/way/1117975151), FC Road North uses [driveway 1348639839](https://www.openstreetmap.org/way/1348639839) and [entrance 12475106960](https://www.openstreetmap.org/node/12475106960), and the JM Road example uses [nearby service road 1117971042](https://www.openstreetmap.org/way/1117971042). Check signs. These are not verified navigation routes.

Each floor has a through aisle with an entry and exit. Studio can reverse traffic, move the aisle or find an open strip. Objects may not overlap it.

The live site uses private Vercel Blob storage for reports and garage data. Production publishing requires the private studio URL. The localhost rules above apply to local development only.

## Finding a bay and using tickets

Filter paid parking by bay type to update map counts, floor counts and available choices together. Pick near entry selects the nearest matching free bay on the chosen floor, measured from the floor diagram's entry point. With All bays selected, the shortcut looks for a standard car bay.

My bookings shows the next booking first. Save ticket downloads a PNG. Calendar exports an ICS event with a 15-minute reminder. Imported events are independent of ParkPune, so remove them manually after cancellation. Book again opens the same facility with the previous duration and bay type, subject to availability. It still requires confirmation.
