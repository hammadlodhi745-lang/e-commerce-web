# Gen Z Store

A responsive streetwear storefront for customers in Pakistan. The site supports product discovery, a local shopping bag, account sign-in, and server-validated Cash on Delivery (COD) orders. Firebase powers authentication, product/order data, image storage, and callable backend functions. Netlify serves the static website; Firebase services are deployed separately.

## Features

- Responsive homepage, collections, product details, search, filters, and sorting
- Shopping bag with size/color variants, stock-aware quantities, and PKR totals
- Guest or signed-in COD checkout with server-side price/stock validation and idempotent order creation
- Firebase Authentication, customer order history, and custom-claim protected admin dashboard
- Admin order status updates and product image uploads
- Newsletter signup with server-side email validation, duplicate detection, honeypot check, and hashed-IP rate limiting
- Shipping, returns, contact, privacy, and terms pages
- Netlify security headers and a deployment wrapper that allowlists the Firebase project

## Tech stack

- HTML, CSS, browser JavaScript modules
- Firebase Authentication, Cloud Firestore, Cloud Storage, and Cloud Functions for Firebase (Node.js 20)
- Firebase Emulator Suite and `node:test` for security and order tests
- Netlify for static hosting

## Repository layout

```text
.
├── index.html, shop.html, product.html, cart.html, checkout.html
├── auth.html, account.html, admin.html, 404.html
├── shipping-policy.html, returns-policy.html, contact.html
├── privacy-policy.html, terms.html
├── *.js                 Browser features and Firebase client setup
├── style.css            Shared responsive styles
├── functions/
│   ├── index.js         Callable order, newsletter, and admin functions
│   └── package.json
├── tests/security.test.js
├── scripts/             Firebase seed, admin, and guarded deploy utilities
├── firestore.rules
├── storage.rules
├── firebase.json
└── netlify.toml
```

## Firebase setup

1. Create or select the Firebase project. The current checked-in client configuration and deploy allowlist target `my-gen-z-store`; change these deliberately if setting up a different project.
2. Enable Email/Password in Firebase Authentication.
3. Create the default Firestore database and Firebase Storage bucket.
4. Install root and Functions dependencies with `npm install` in the repository root and `npm install` in `functions/`.
5. Set up Firebase CLI access for the intended project. Apply Firestore and Storage rules and deploy Functions only after reviewing the target project and data impact.
6. Configure a Firebase Authentication custom claim (`admin: true`) for approved administrator accounts using the documented admin setup below.
7. Seed products only when intentionally initializing or updating the target Firestore project.
8. Configure Firestore TTL for the `newsletterRateLimits` collection's `expiresAt` field. Expiry is for cleanup; rate-limit windows reset in the function even if TTL is not enabled.
9. Before publishing, complete all highlighted policy placeholders, verify support operations, and obtain appropriate legal review.

`firebase-config.js` contains Firebase **web client configuration**, including a Firebase API key. These browser values are not server credentials. Protect Firestore/Storage with the checked-in rules and Firebase App Check/risk controls as appropriate. Never place service-account JSON, private keys, payment credentials, or other secrets in browser files or the public site.

## Environment variable names

No build-time environment variables are currently required by the static frontend; Firebase web configuration is read from `firebase-config.js`.

The administrative scripts/deployment wrapper may use:

- `GOOGLE_APPLICATION_CREDENTIALS` — local path to a private service-account JSON file; keep it outside the repository and never publish it.
- `FIREBASE_DEPLOY_PROJECT` — must match the project allowlist in `scripts/deploy.js`.
- `CONFIRM_FIREBASE_DEPLOY` — must be set to `YES` to proceed with a Firebase deployment.

Do not put credentials or secret values in README files, source control, Netlify's published directory, or browser code.

## Local development

1. Install root dependencies: `npm install`.
2. Start the static site: `npm start` (serves the repository on `http://localhost:4173`).
3. Start local Firebase services in a second terminal with `firebase emulators:start --project demo-genz-security --only auth,firestore,storage,functions`.
4. Open the local URL in a browser. On `localhost`/`127.0.0.1`, the client is deliberately pinned to the demo project and local Auth, Firestore, Storage, and Functions emulators; it cannot place orders in the live project. Product data has a bundled local fallback until seeded in the emulator.
5. To safely exercise checkout, seed an in-stock product in the local Firestore emulator, add it to the bag, and submit a COD order while all emulators are running. Confirm the returned order ID in the emulator's local Firestore data. Never use a preview or production URL for this test.

## Tests

Run the Firebase Emulator Suite tests from the repository root:

```sh
npm test
```

The test command runs Firestore and Storage emulators using the demo project ID `demo-genz-security`; it covers rules, order validation/stock/idempotency, admin status updates, newsletter validation/deduplication/rate limits, and deployment safeguards. It does not create live orders.

## Admin setup

1. Create the user's account through the normal signup flow.
2. Provide the authorized Firebase Admin SDK credential through `GOOGLE_APPLICATION_CREDENTIALS` in a trusted local shell or deployment environment.
3. From the repository root, run `npm run set-admin -- admin@example.com` with the actual authorized account email.
4. Have the user sign out and back in so the refreshed ID token contains the custom admin claim.
5. Revoke the claim when access is no longer required. Never share or commit service-account credentials.

The admin dashboard currently reports product/order counts and supports order status changes. It does not provide product CRUD controls.

## Netlify deployment

1. Review `netlify.toml` headers/redirects and `.netlifyignore`; the published site should include frontend assets only, not Firebase rules, Functions source, scripts, tests, credentials, or environment files.
2. Link the intended Netlify site and use the repository root as the configured publish directory (`.`). Its build command generates a public runtime config file; this file contains Firebase web client configuration, not server credentials.
3. Before enabling preview writes, create/select a separate staging Firebase project and add these Netlify environment variables for **Deploy Previews** and **Branch deploys** only. Supply actual values from that staging project's Firebase web app configuration; do not copy production values:
   - `FIREBASE_STAGING_API_KEY`
   - `FIREBASE_STAGING_AUTH_DOMAIN`
   - `FIREBASE_STAGING_PROJECT_ID`
   - `FIREBASE_STAGING_STORAGE_BUCKET`
   - `FIREBASE_STAGING_MESSAGING_SENDER_ID`
   - `FIREBASE_STAGING_APP_ID`
   - `FIREBASE_STAGING_MEASUREMENT_ID` (optional)
   The staging project must separately have Authentication, Firestore, Storage, the callable Functions, and the reviewed rules configured. Provision a staging-only admin claim through an authorized staging process. `scripts/set-admin.js` is hard-coded to production and must not be used for staging.
4. An incomplete staging configuration generates a `preview-unconfigured` runtime marker. In this state the browser uses no production Firebase config and disables checkout, newsletter signup, account creation/password reset, and admin order updates. A staging project ID or project-bound configuration value matching production is also rejected. Netlify preview hostnames independently reject a production runtime marker.
5. Netlify's `production` build context selects the existing production Firebase project. Other/unknown contexts fail closed. Do not set staging variables to production values.
6. Deploy a preview and verify its selected Firebase environment before any write-capable test. In the browser console inspect `window.__GENZ_FIREBASE_STATUS__` or the root element's `data-firebase-*` attributes; confirm `environment` is `staging`, the project ID matches the separately approved staging project, and `writesEnabled` is `true`. If it says `preview-unconfigured`, do not test checkout, newsletter, signup, or admin updates.
7. Publish to production only after the owner approves. Netlify does not deploy Firebase Functions or rules; the existing Firebase deploy wrapper remains restricted to `my-gen-z-store`. Prepare staging rules and Functions separately using an approved staging-only process; do not broaden the production allowlist.
8. No server secret variables are needed by the current static build. Keep administrative credentials out of Netlify build/publish output.

The Firebase deployment wrapper requires both `FIREBASE_DEPLOY_PROJECT=my-gen-z-store` and `CONFIRM_FIREBASE_DEPLOY=YES`. It rejects project overrides. A Firebase deployment is a separate live change and requires explicit approval.

## Production monitoring and incident investigation

- `createOrder` logs failed callable requests to Firebase/Google Cloud Logging using an error code only, then rethrows the original error. This captures server-side validation, stock, and transaction failures without logging customer details.
- `subscribeNewsletter` logs unexpected server failures with an error code only. Email addresses and raw IP addresses are not written to logs; the rate-limit document ID is a SHA-256 hash of the request IP.
- Checkout and newsletter browser handlers log only Firebase error codes to the browser console and display customer-safe messages. Browser console output is not centralized telemetry; add an approved, privacy-reviewed client monitoring provider before relying on centralized visibility for client-only/network failures.
- There is no online payment provider configured. Payment-provider failures therefore cannot occur in this implementation; COD order/checkout failures are visible in callable function logs.
- In Firebase/Google Cloud Console, inspect Cloud Functions/Cloud Run logs for `createOrder` and `subscribeNewsletter`, filter by function and error severity/code, then correlate timestamps with the order ID only when one was returned. Do not copy customer records into incident tickets.
- Check Firebase Authentication, Firestore, and Storage service health and rules when diagnosing access errors. Review `firestore-debug.log`/emulator output only for local tests.
- Configure Cloud Monitoring alerting on callable function error rates and latency before launch. Set thresholds with expected traffic and alert an operator-controlled destination; test alert delivery without placing a production order.
- For a suspected data exposure, restrict affected access, preserve relevant audit logs, rotate compromised credentials, and follow the store's legal/privacy incident-response process.

## Payment gateway integration plan (not implemented)

JazzCash or Easypaisa must not be enabled with a client-only success button or simulated confirmation. Integration requires an official merchant account and credentials issued by the provider. Keep signing keys/secrets in a managed server-side secret store; create payment intents and verify signatures, amount, currency, order reference, and final status on the server; verify provider callbacks/webhooks server-side with replay protection and idempotency; update order/payment state only after verified provider confirmation; and test against the provider's official sandbox before an owner-approved production rollout. Confirm refund, reconciliation, failure, and support workflows with the merchant and provider first.

## Pre-launch owner actions

- Replace all `[ ... ]` policy placeholders and confirm the return window, eligibility, return shipping, refund method, and contact hours.
- Complete legal review and publish approved policy effective dates.
- Confirm actual delivery coverage and operations; do not promise an unverified delivery time.
- Configure Firestore TTL for newsletter rate-limit cleanup and Cloud Monitoring alerts.
- Review production Firebase rules, admin access, backups/recovery, and deployment targets.
- Run the safe production smoke checklist in the final handoff; do not create test orders in the live project.
