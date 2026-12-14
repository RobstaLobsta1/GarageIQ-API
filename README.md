# GarageIQ-API

Separate Node.js and Express backend for the CPSC 411 GarageIQ SwiftUI app. Intended for Render hosting, it provides health checks, anonymous sessions, OpenAI-powered streaming chat, structured vehicle analysis, and proposals that users review and save on their iOS device.

Vehicle data and conversations persist locally through SwiftData. The backend does not write to the app's database or store conversations in a server-side database.

## Setup

Use Node.js 22 or newer. From this repository root:

```sh
npm install
```

Configure these environment variables for AI routes:

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Private OpenAI API credential; never put it in the app or Git |
| `OPENAI_MODEL` | Model ID used by both chat and analysis; no default is hardcoded |
| `GARAGEIQ_ACCESS_TOKEN` | Random session-signing secret of at least 32 characters; server-only |
| `PORT` | Optional listening port; defaults to 3000 |

Generate a signing secret with `openssl rand -hex 32`. For local development, place values in a private, Git-ignored `.env` file and start with:

```sh
node --env-file=.env src/server.js
```

Optional operational monitoring can be enabled by setting `DISCORD_WEBHOOK_URL` on the backend to an HTTPS Discord webhook URL. Keep the URL secret and never place it in the iOS app or Git. If unset or invalid, monitoring is disabled. For authenticated requests accepted by the AI handler, it sends only a fixed event name (received, completed, failed, or provider rate limited), route, randomly generated request ID, and elapsed time. It never sends chat text, assistant replies, vehicle details, VINs, IP addresses, session tokens, or credentials. Delivery is best effort: the bounded queue drops events during a Discord rate limit, applies a capped cooldown and timeout, and never delays or changes an AI response. Treat it as operational visibility rather than an audit log.

If the variables are already available in the process environment:

```sh
npm start
```

The server listens on `0.0.0.0`. Status endpoints work without AI credentials; chat and analysis return 503 until all AI configuration is present. `OPENAI_MODEL` must identify a model available to your OpenAI project with Responses API streaming, function calling, and structured-output support. A model named in documentation is not proof of the deployed setting.

## Endpoints

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/` | Returns `{"app":"GarageIQ API","status":"running"}` |
| GET | `/health` | Returns `{"status":"ok"}` |
| POST | `/session` | Issues an anonymous session token and expiry |
| POST | `/chat` | Streams newline-delimited JSON chat events and optional proposals |
| POST | `/analyze` | Returns structured vehicle-maintenance guidance for older analysis clients |

Check local status with:

```sh
curl http://localhost:3000/health
```

Chat and analysis require `Authorization: Bearer <session token>`. The iOS app obtains a token automatically and stores it in Keychain. Sessions expire after 30 days; rotating the signing secret invalidates issued tokens. Anonymous sessions do not establish individual user identity or attest that a request came from the app.

## Render deployment

Create a Render Web Service connected to this repository:

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`
- Environment: configure the three AI variables above; Render supplies `PORT`

The iOS app currently uses `https://garageiq-api.onrender.com`. If using another host, update both service endpoints and session issuance in the app. After pushing to the branch connected to Render, check the deployment status and the deployed `/health` endpoint. Automatic deployment depends on the service's Render settings; a successful Git push alone does not verify deployment.

## Chat contract and reviewed changes

`POST /chat` accepts `vehicleContext` and `messages`, plus capability flags. Messages must contain 1–40 user/assistant messages, end with a user message, and have at most 12,000 characters per message. Current clients send a garage snapshot containing `vehicles`, `localDate`, `timeZone`, and `asOf`. Each vehicle includes its local ID, identifying specifications, mileage/profile information, service history, and active schedules. Empty garages are supported. Current snapshots also include recent odometer confirmations, observed and adaptive daily rates, and a comparison with expected driving. These are learned locally and supplied to the assistant on each request; the server does not retrain GPT or run continuous background learning.

The stream emits `delta`, `proposal`, `done`, or `error` events. A validated proposal is emitted only after the provider completes successfully. At most one proposal is allowed per response.

| Operation | Required capability | Proposal purpose |
| --- | --- | --- |
| `add`, `update` | `supportsVehicleChanges` | Add a vehicle or update supplied fields |
| `delete` | Also `supportsVehicleDeletion` | Remove a vehicle after destructive confirmation |
| `schedule` | Also `supportsScheduling` | Create an independent vehicle-care reminder |
| `record` | Also `supportsServiceRecords` | Add a reported past service record |

New vehicles require year, make, model, current actual odometer, `drivingPurpose`, `drivingPeriod` (Weekly or Monthly), and `estimatedMilesPerPeriod`. The assistant asks for missing driving inputs instead of guessing. Existing vehicles missing profiles can still receive records and reminders.

The strict `propose_vehicle_change` tool produces review proposals. It never saves local data. The iOS app validates accepted proposals and saves their changes and transcript status together. Saved/dismissed proposals cannot be applied again, and existing-vehicle actions reject a removed or changed target. Vehicle deletion cascades to records and reminders; conversations remain.

### Reminders

Schedules require an existing `vehicleID`, `serviceTitle`, and a first `dueDate` (local YYYY-MM-DD) or `dueMileage`. Optional `repeatMonths`, `repeatMiles`, and `notes` are supported; each recurring dimension needs its first deadline. Both deadlines mean whichever comes first. Reminders are independent tasks and need no past service record or matching service category. These are in-app schedules, not phone notifications.

### Past service records

Records require an existing `vehicleID`, `serviceTitle`, `serviceDate` (local YYYY-MM-DD), and actual historical `serviceMileage`. Optional `serviceCost` is a nonnegative decimal string with up to twelve whole digits and two fractional digits: null means unknown and "0" means free. `shopName` and `notes` are optional. Vehicle edits and schedule fields cannot be mixed into a record.

The app offers **Save service** or **Dismiss**. Saving inserts a MaintenanceRecord without updating the current odometer or completing a reminder. Missing actual date or historical mileage should trigger a follow-up question. Editing/deleting existing service records remains available through the app's Maintenance tab, not Chat.

Deploy the updated API and rebuild the iOS app to enable new client actions. Prompt-only backend updates need an API deployment but no app rebuild.

## Maintenance guidance and data handling

Users can request vehicle-specific or garage-wide analysis directly in Chat. The Analyze menu inserts an editable prompt; `/analyze` remains for older clients.

Instructions ask the assistant to answer routine questions directly, explain practical steps, and provide known typical intervals labeled as general guidance with assumptions. Manual referrals are reserved for uncertain vehicle-specific requirements; professional inspection advice is used for relevant symptoms or tasks. The assistant must not invent manufacturer specifications or claim manual retrieval. General advice needs user confirmation before becoming a saved schedule. Sparse history limits conclusions, but does not block general explanations or reminders.

The assistant distinguishes confirmed odometers from estimates and recorded maintenance from mechanical condition. It cannot guarantee roadworthiness. No manufacturer-reference retrieval is implemented.

The app's garage snapshot excludes saved VIN, plate, costs, shops, and notes. Conversation text and prior proposal fields may still contain such information and are sent to the provider. The OpenAI key stays on the server. Responses use `store: false`; this is not a guarantee of zero provider retention.

## Limits

- JSON request bodies: 64,000 bytes.
- Chat/analysis: 15 requests per hour per session, 30 per hour across the instance, and two concurrent requests.
- Session issuance: 20 per hour per socket address and 100 per hour globally.
- Provider timeouts: 75 seconds for chat; 60 seconds for structured analysis.

Counters are in memory and reset on restart. Behind Render's proxy, clients may share the socket-address issuance limit; forwarding headers are not trusted. A public multi-user release needs stronger abuse controls, individual authentication, and persistent shared quotas.

## Files and tests

| File | Purpose |
| --- | --- |
| `src/server.js` | Express setup, routes, body limits, and listener |
| `src/sessions.js` | Session issuance, signature verification, and rate buckets |
| `src/ai.js` | AI configuration, request limits, shared instructions, and analysis |
| `src/chat.mjs` | Chat validation, provider streaming, and capability gating |
| `src/vehicle-actions.mjs` | Proposal schema, validation, and garage instructions |
| `src/*.test.*` | Automated session, stream, and proposal checks |
| `package.json`, `package-lock.json` | Start script and dependency configuration |

Run all backend tests:

```sh
node --test src/*.test.*
```

All 17 tests passed during the latest update. Tests mock provider calls and incur no API charges; they do not establish model answer quality or successful Render deployment.

Manual QA after deployment:

- Add the first vehicle, resolve ambiguous vehicle targets, and reject stale proposals after manual edits.
- Save or dismiss proposals, relaunch, and confirm each can be saved only once.
- Create free-text care reminders without prior service history, checking first deadlines and recurrence.
- Request a past service with date, historical mileage, and cost; verify it in the correct vehicle's history after relaunch. Test missing details and unknown versus zero cost.
- Check direct routine guidance, uncertain fluid specifications, sparse history, and safety symptoms with live replies.
- Exercise unavailable providers, expired sessions, interrupted streams, and limits.

New-vehicle setup stays conversational: the assistant reuses facts already stated, infers driving use only from clear wording, and asks one short follow-up for typical daily miles when necessary. Daily mileage is converted to the stored weekly baseline. The backend does not invent a travel buffer; the app’s adaptive forecast incorporates later odometer and service readings.

The chat route validates the client's local timestamp and time-zone identifier, promotes them into authoritative model instructions, and passes the local date into proposal validation. New-vehicle proposals may include `acquiredDate` and `acquiredMileage`. Given a current odometer, the server derives `estimatedMilesPerPeriod = round((current - acquired) / elapsedDays * 7)`, stores it as a Weekly baseline, and defaults purpose to Mixed use only when the conversation did not establish one. Future acquisition dates, partial acquisition pairs, and acquisition mileage above the current odometer are rejected.

Natural mileage ranges are accepted during vehicle setup. The tool carries `estimatedMilesPerPeriodLow` and `estimatedMilesPerPeriodHigh`; the assistant interprets the range using driving purpose, frequency, commute patterns, and travel described in the conversation. It must choose a justified `estimatedMilesPerPeriod` inside the range and state its assumption, or ask one brief follow-up when context cannot support a choice. The server validates the model's selection but never substitutes a hardcoded midpoint. Later readings continue refining the selected baseline.

Terse follow-up answers are supported. The assistant interprets one-word purposes, bare numbers using the previously requested unit and period, range-position answers such as low/high/middle, and yes/no against the immediately preceding question. It merges these with prior and pending proposal details. If the model nevertheless emits an invalid tool proposal, the stream returns a short recoverable chat prompt instead of the generic interrupted-response error.

## Model-led action loop

Chat uses a bounded Responses API function-calling loop. The model interprets natural language and decides whether to answer, clarify, or propose an action. Tool calls are checked only for persistence integrity and supported capabilities. The backend returns accepted or rejected results to the model as `function_call_output`; the model can correct its arguments or ask a natural follow-up in the same turn. Intermediate tool text is buffered, so the app receives only the final explanation and a valid review proposal. The loop is capped at three model responses, runs with `store: false`, and passes response output items explicitly between rounds.

Chat and structured analysis now use separate instruction layers. Chat is free to infer a driving profile from meaningful dated odometer history and conversational context. The legacy `/analyze` route keeps its structured-output requirements, but it also treats historical mileage change as sufficient driving evidence. This prevents analysis-specific routine questions from overriding a complete conversational vehicle-creation request.

## AI action reliability

Chat uses five focused review actions: add vehicle, update vehicle, delete vehicle, record completed service, and schedule maintenance. Short replies and corrections are interpreted from the complete conversation before an action is proposed. Every request receives an `X-Request-ID`; streamed failures include the same reference and server logs record it for production diagnosis. The test suite includes table-driven conversational contracts for ranges, one-field corrections, historical service, relative reminders, and contradictory acquisition mileage.
