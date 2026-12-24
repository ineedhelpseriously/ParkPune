# Google sign-in for parking reports

Guests can browse the map. Signed-in accounts default to driver. The server verifies each ID token and looks up staff assignments in private ROLE_SEED or roles.local.json. See README for the assignment format.

## Set up a Firebase web app

1. Open the [Firebase console](https://console.firebase.google.com/) and select the intended ParkPune project. For CLI access use `npx firebase-tools login --reauth` and check `npx firebase-tools projects:list`.
2. In Project settings, register a Web app or choose the existing ParkPune web app. Firebase Hosting is unnecessary. Copy the four public config values below from the app's SDK configuration.
3. In Authentication, open Sign-in method, enable Google, choose the support email and save. Follow the [Firebase Google sign-in guide](https://firebase.google.com/docs/auth/web/google-signin).
4. Under Authentication settings, add `parkpune.vercel.app` to Authorized domains. Add `127.0.0.1` for local testing if needed. Enter hostnames without protocols or paths.
5. Add a production Vercel environment variable named `FIREBASE_WEB_CONFIG` containing a JSON object with the four fields below. Replace all placeholders and redeploy to apply it. Use the Firebase app's original authDomain.

```json
{"projectId":"your-project-id","authDomain":"your-project-id.firebaseapp.com","appId":"your-web-app-id","apiKey":"your-web-api-key"}
```

Only use public web configuration here. Keep service account files, CLI tokens, OAuth client secrets and the studio key out of this variable. For local testing, set the same variable in the shell that runs `npm start`. If using Node 24 and an ignored local environment file, run `node --env-file=.env.local server.cjs`.

## Verify

Open the landing page and choose Continue with Google. Verify the account opens the expected workspace. Sign out and check that direct staff links redirect to sign-in. Private admin links skip Firebase sign-in.

The browser uses the [Firebase Web SDK](https://firebase.google.com/docs/web/alt-setup). The server [verifies ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) against Google's public keys, the configured project and the Google provider. Reports use a hashed account identifier. The verifier checks token expiration without a separate revocation lookup. No Firebase database or service account is needed.
