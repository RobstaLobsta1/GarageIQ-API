# GarageIQ-API

Minimal Node.js and Express backend for the GarageIQ SwiftUI application. This project is intended to be deployed to Render and will eventually serve as the backend between the iOS application and OpenAI. This initial version contains only the two status endpoints.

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
