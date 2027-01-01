# Makron

Keyboard-first time registration. Spreadsheet-style daily grid, smart time parsing
(`12:00-13:00`, `12:30→` running timer, `1h30m`), projects → clients → rates → invoicing.

Frontend design by Claude Design.

## Architecture

```
client/         Vite + React + TypeScript, styled with Bob (@terjeballestad/bob, the shared design system)
server-dotnet/  ASP.NET Core + EF Core on Postgres: login, roles, companies, the API
tools/          makes the client's API types from the server's contract
```

The C# request and response types are the contract. `server-dotnet/openapi.json` is the published
copy, and `npm run api-types` makes `client/src/api-types.ts` from it. The data model is described in
`server-dotnet/docs/data-model.md`.

**Roles:** each person has a role in each company they belong to.

- `admin`: everything in the company: clients, projects, people, rates, review, reports, invoicing.
- `employee`: logs time and manages their own tasks. Rates and amounts are never sent to an
  employee's browser.

## Run it

You need Node 22, the .NET 10 SDK and Docker. Once:

```sh
npm install
docker compose up -d   # Postgres on localhost:5432

# The certificate that protects the keys behind the session cookies. Keep it outside the repo.
mkdir -p ~/.makron
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj /CN=makron-dev \
  -keyout ~/.makron/key.pem -out ~/.makron/cert.pem
openssl pkcs12 -export -inkey ~/.makron/key.pem -in ~/.makron/cert.pem \
  -out ~/.makron/keys.pfx -passout pass:dev
dotnet user-secrets --project server-dotnet/src/Makron.Api set KeyCertificate:Path ~/.makron/keys.pfx
dotnet user-secrets --project server-dotnet/src/Makron.Api set KeyCertificate:Password dev

# The first company and its admin. It asks for the password.
dotnet run --project server-dotnet/src/Makron.Api -- \
  create-admin --company "Turtle AS" --email you@example.com --name You
```

Then, each time:

```sh
npm run dev            # API on :5044, app on http://localhost:5173. The app follows your edits; restart for the server
```

The server brings the database up to date when it starts. An admin adds everybody else under
Settings → Users.

### Settings of the server

As environment variables, with `__` where the name has a colon.

| setting                     | default  | purpose                                                        |
| --------------------------- | -------- | -------------------------------------------------------------- |
| `ConnectionStrings:makron`  | required | the Postgres database. Development has the one in compose.yaml |
| `KeyCertificate:Path`       | required | a PKCS #12 file that protects the session keys                 |
| `KeyCertificate:Password`   | none     | its password                                                   |
| `Proxies`                   | `0`      | how many proxies a visit passes before the server              |
| `LoginLimits:WindowMinutes` | `15`     | how long password attempts are counted                         |
| `LoginLimits:PerAccount`    | `10`     | attempts for one email address in that time                    |
| `LoginLimits:PerAddress`    | `100`    | attempts from one network address in that time                 |

### Production

One image holds the server and the built client, on port 8080. CI publishes it from main as
`ghcr.io/terjeballestad/makron:<commit>`. It needs the required settings above, and `/api/health`
answers 200 while the database does.

Set `Proxies` to the exact number. With too few, every visitor counts as one address in the login
limits. With too many, a visitor can choose their own address. Each proxy must pass on
`X-Forwarded-For` and `X-Forwarded-Proto` from the one before it, and the server must be reachable
only through them.

The first login is made inside the running container:

```sh
dotnet Makron.Api.dll create-admin --company "Turtle AS" --email you@example.com --name You
```

## Tests

```sh
npm test               # the client's logic
npm run test:browser   # the built client on the real server, in Chromium. Needs Docker
cd server-dotnet && dotnet test   # the server on a real Postgres. Needs Docker

# The image, started as in production (from the root folder)
docker build -t makron . && tools/check-image.sh makron
```

## Known limitations

- No email, so no self-service password reset: people change their own password while logged in, and
  an admin can set a new one for somebody who belongs to that company only.
- One currency, Norwegian kroner.
