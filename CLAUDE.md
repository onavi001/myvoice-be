# myvoice-be

MyVoice fitness app API: Express, TypeScript, Mongoose 9, Zod 4. The app lives in the sibling repo
`myvoice-fe`. Messages returned to the app are in Spanish. Merging to `main` deploys to production on Vercel.

## Commands

- `npm run format` / `npm run format:check`: Prettier on `src/**/*.ts` and `scripts/**/*.js`.
- `npx tsc --noEmit`: type check.
- `npm test`: Vitest. Route tests start a real Express app on a random port with `mongodb-memory-server` and call
  it with `fetch` (see `src/routes/authorization.test.ts`).
- `npm run build`: `tsc`.

CI runs `format:check`, `test` and `build`; run them before committing.

## Layers

- `src/routes`: declarative only (verb, path, middleware chain, controller). No business logic or DB queries.
  Apply auth and role middleware (`middleware/auth`) consistently to protected endpoints. Keep paths REST-like and
  plural (`/users`, `/routines`).
- `src/controllers`: validate and normalize input at entry with the Zod schemas in `src/validators`, then
  delegate. One clear response per outcome: success, validation error, auth error, not found, unexpected error.
- `src/services`: business logic and Mongo access, reusable across controllers.
- `src/models`: schema concerns only. Keep field names stable and descriptive; declare required fields, defaults,
  enums and indexes the logic depends on; hide sensitive fields. When a schema changes, check the controllers and
  response contracts that use it.
- Config and env values go through `src/config`; never hardcode hosts, keys or ports.

## API rules

- Return errors with `sendError` (`utils/apiResponse`) or let them reach `middleware/errorHandler`; keep a stable
  JSON shape. Never leak stack traces, raw exceptions, secrets or token internals.
- Use clear HTTP status codes: 200/201/204/400/401/403/404/409/500. Client mistakes are 4xx, never 500.
- Hash passwords with bcrypt and verify JWTs properly; keep auth-sensitive fields out of responses.
- Use model methods consistently and `lean()` for read-only payloads where it fits.
- Never trust ids from the client: check ownership before editing, and do not copy a client `_id` into a new
  document (the app may send temporary ids).
- Update the Swagger annotations when an endpoint or its request/response contract changes.

## Tests

- For endpoint or auth changes, test the happy path and at least one failure path, checking status code and body.
- Write the test first and confirm it fails on the old code.
- If no automated test is added, put manual API verification steps in the PR.

## Commits and PRs

- Focused commits with an imperative message; do not mix refactors with behavior or API changes.
- PR description: API impact (routes, payloads, auth, schema) and a verification checklist (build, tested
  endpoints, error paths).
- Never merge changes that fail the build or the tests.
