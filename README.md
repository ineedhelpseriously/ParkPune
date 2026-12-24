# ParkPune

[Website](https://parkpune.vercel.app/) · [Guest map](https://parkpune.vercel.app/driver.html) · [Sign-in setup](FIREBASE.md) · [Street rules](docs/rules.md) · [Colour study](docs/colour-study.md)

## Team deployments

Push a feature branch to the linked public GitHub repository and open a pull request. Vercel builds eligible pushes as previews. Merge into main to update parkpune.vercel.app. Each deployment runs the Node tests before building. Check the commit's GitHub deployment status before presenting. Vercel may ask for approval on forks or restrict authors under Hobby. If a collaborator's deployment is blocked, the linked project owner can merge the reviewed change. Keep production secrets off previews.

The front end, server functions, Firebase sign-in flow and token verification deploy together through Vercel. Firebase supplies Authentication only. There are no Firebase Hosting sites, rules or functions managed by this repo. Provider settings, authorized domains, private staff assignments and credentials are managed separately. Do not commit credentials or copy live user data into a branch.

## Access and storage

Use Node 24. After npm ci, run npm start and open http://127.0.0.1:4173/. Guests browse. Configure FIREBASE_WEB_CONFIG as described in FIREBASE.md to sign in. Unassigned verified Google accounts are drivers. Put lower-case staff emails in ignored roles.local.json locally or private ROLE_SEED JSON on Vercel. Example using fictitious addresses and zero-based indexes

```json
{"manager@example.org":{"role":"owner","lotId":0},"entry@example.org":{"role":"gate","lotId":0},"assistant@example.org":{"role":"floor","lotId":0,"floors":[0]}}
```

ROLE_STORE=blob optionally reads private roles.json instead. Production inventory and cases use BLOB_READ_WRITE_TOKEN. Keep STUDIO_KEY private for emergency admin access. Owners manage their assigned lot and approved applications. Google emails are used for access checks. Community profiles use account identifiers, bookings contain plates, and GPS checks discard the submitted position. Avoid faces and plates in evidence photos. Plans stay on the owner's device.

## Demo checklist

1. Sign in as driver. Find a mapped street and request a check for 30 minutes from now. From a second account within 200 m, submit a recent photo and rush level while stationary. Check the reply. Grey means insufficient evidence. Always read posted signs.
2. As owner, choose Floors and Edit floor maps. Add a floor, upload a plan, draw rows, confirm the numbering, set bookings only and publish. Detect bays is experimental and looks for light, closed rectangles on clean plans. Three synthetic drawings are tested. Check every proposal before accepting, especially on scanned images. Use the number range to edit multiple bays. New listings require admin approval.
3. As driver, choose Garage, reserve a bay with Start now and show the QR. The gate account scans it and checks the plate. The floor assistant confirms the bay. Test a blocked bay, departure and extension within the last ten minutes. Cancelling and missing the 15-minute arrival window free the bay without a refund. Money is simulated.
4. File a garage complaint, acknowledge and resolve it as owner, then confirm as reporter. For public cases, use a team-controlled inbox only. MAIL_API_KEY (Resend), MAIL_FROM and PMC_EMAIL_TO enable delivery. Without these, cases stay queued. No agency integration is established.
5. Run node --test *.test.cjs and node build.cjs. Run npm test with Edge for isolated browser tests. This creates a temporary project with mock identities, never a production sign-in bypass. New browser assets belong in assets.cjs.

## Data and limitations

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the map, road geometry and locations under ODbL. The three descriptive labels correspond to [FC Road underground](https://www.openstreetmap.org/node/2273971079), [FC Road north underground](https://www.openstreetmap.org/way/1348639838), and [JM Road surface parking](https://www.openstreetmap.org/way/217431387). Polygon markers are approximate. Paid access is mapped. Current opening, ownership and permission to book are unverified. Check signs at the location.

 [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Both pune-spots.json and pune-places.json are available under ODbL. Run node import-city.cjs manually for a fresh Overpass extract from relation 10351626. The snapshot date is recorded in pune-places.json. Unnamed sites use nearby place labels. Known restricted sites are filtered out, customer-only sites are flagged. No API key is needed for navigation. See [Firebase setup](FIREBASE.md) for configuring Google sign-in on a new deployment.

Garage layouts, prices, occupancy and payments are demonstration data. Community observations do not guarantee a parking space. Monitor Vercel function and storage consumption before expansion.
