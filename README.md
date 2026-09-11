# GarageIQ-API

Minimal Node.js and Express backend for the GarageIQ SwiftUI application. This project is intended to be deployed to Render and will eventually serve as the backend between the iOS application and OpenAI. This version includes status endpoints plus authenticated OpenAI chat and analysis.

## Install dependencies

Install Node.js 22 or newer with npm, then run from the repository root:

```sh
npm install
```

## Run locally

```sh
npm start
```

The server binds to `0.0.0.0` and uses `process.env.PORT`, falling back to port `3000`. Open `http://localhost:3000` locally.

To choose a different port on macOS or Linux:

```sh
PORT=4000 npm start
```

## Test endpoints

In another terminal while the server is running:

```sh
curl http://localhost:3000/
```

Expected response:

```json
{"app":"GarageIQ API","status":"running"}
```

```sh
curl http://localhost:3000/health
```

Expected response:

```json
{"status":"ok"}
```

Both endpoints return HTTP 200 with JSON. Use your chosen port if you set `PORT`.

## Render

Create a Render Web Service connected to the GarageIQ-API repository:

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`

The server reads Render's `PORT` environment variable and listens on `0.0.0.0`. Once deployed, test `/health` on the service's HTTPS URL.

## Files

- `src/server.js`: Express setup, JSON body middleware, routes, and listener.
- `package.json`: Express dependency and start script.
- `package-lock.json`: Locked dependency versions.
- `.gitignore`: Excludes dependencies, local environment secrets, and macOS metadata.


## AI configuration on Render

Set OPENAI_API_KEY, OPENAI_MODEL (for example gpt-4.1-mini), and GARAGEIQ_ACCESS_TOKEN (random, at least 32 characters) in Render Environment. Never commit secrets. Status endpoints work without these; AI routes return 503 until configured.

POST /chat accepts {vehicleContext: {...}, messages: [{role: "user", content: "..."}]} and streams newline-delimited JSON delta/done/error events. POST /analyze accepts {vehicle: {...}, routine: "...", records: [...], schedules: [...]} and returns structured maintenance guidance. Both require Authorization: Bearer <anonymous session token>. The iOS app obtains a token automatically from POST /session and stores it in Keychain. Sessions expire after 30 days. GARAGEIQ_ACCESS_TOKEN now signs sessions on the server; never put it in the app. Rotating it invalidates all sessions.

Requests have a 64 KB JSON limit, 15 requests/hour per session, 30 requests/hour across this instance, and two concurrent requests. These development limits reset on restart. Chat history is supplied by the iOS app; no database or server-side conversation storage is used. The OpenAI key stays on Render, and Responses storage is disabled. A public multi-user release needs individual authentication and persistent per-user quotas.

The assistant distinguishes estimated from confirmed mileage and maintenance documentation from mechanical health. It cannot diagnose or guarantee roadworthiness; no manufacturer-manual retrieval is implemented.

Test stream parsing and failures with `node --test src/chat.test.mjs`. Provider calls in these tests are mocked and incur no API charges.

Session issuance is limited to 20/hour per socket address and 100/hour globally. Behind Render’s proxy, clients may share the socket-address limit. No forwarding headers are trusted. All counters are in memory and reset on restart; these are prototype limits, not persistent production quotas. Anonymous sessions do not attest app identity; public release needs stronger abuse controls such as App Attest and shared persistent quotas.

Run all backend tests with `node --test src/*.test.*`.
