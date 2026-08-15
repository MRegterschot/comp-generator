# comp-generator

A single CLI tool that runs the whole OverDrive league pipeline, from team
registration to a live bracket on Nadeo's
[Meet](https://meet.trackmania.nadeo.club) platform:

1. **Team registration** — turn a CSV export of team-registration form
   responses into structured team JSON, split by region, with random seeding.
2. **Asset sync** — upload team logos/signs to the Dashmap CDN and build the
   team list for closed qualifiers.
3. **Competition generation** — turn a competition description (teams,
   bracket type, match config) into the full round/bracket structure Nadeo's
   API expects, create the competition, and register all teams and
   spectators.

Everything is invoked through `index.ts`; stage 1 and 2 are subcommands of
it, stage 3 is the default behavior.

## How it works

### 1. Generate teams from registrations — `generate-teams.ts`

All input for this stage lives in `registrations/input/`, all output in
`registrations/output/` (created automatically if missing).

Reads `registrations/input/<file>-registration-requests.csv` (a CSV export of
`team_create`/`team_join` form submissions) — **required** — and, optionally,
`registrations/input/<file>-photos.csv` (player photo submissions).

Both the CSV and the registration images come from
[trackmania.events](https://trackmania.events): open your event → **Manage
event** → **Export** → **Registration requests**, then:

- **Export CSV** downloads the registration requests CSV — save it as
  `registrations/input/<file>-registration-requests.csv`.
- **Download request images** downloads a `.zip` containing a folder named
  `{event-name}-registration-request-images/`. Unzip it straight into
  `registrations/input/` — as long as `<file>` matches `{event-name}`, the
  folder is already named exactly what `generate-teams.ts` expects, no
  renaming needed.

It:

- Uploads any new logo/photo images (from
  `registrations/input/<file>-registration-request-images[-override]/` and
  `registrations/input/<file>-photos/`, both optional) to the Dashmap CDN.
- Groups players into teams and writes `registrations/output/<file>.json`
  (full list, all regions combined) — use this one as the `teams` array in
  `competition.json` when running a **single open qualifier bracket**
  covering every region at once. For an open qualifier, also upload this
  file to Pastebin and use its raw URL for `config.scriptSettings.S_TeamsUrl`
  — it behaves exactly like `assets/output/teams.json` in stage 2 (see
  below), just sourced from open registrations across all regions instead of
  the fixed closed-qualifier roster.
- Splits teams by `Region you want to play in` and writes one file per
  region, e.g. `registrations/output/<file>-emea.json` — use these instead
  when each region gets its own separate qualifier bracket. Both are already
  shaped like the `teams` array `competition.json` expects (`teamName`,
  `region`, `players` with `accountId`/`name`/`country`/`role`).
- Randomly seeds every non-qualified team in each region. If
  `registrations/input/<file>-qualified.json` exists (optional — a JSON array of
  already-qualified team names, e.g. byes from a previous split), those teams
  are marked `qualified: true`, `seed: 0`, and skipped from creation later —
  see [Input format](#input-format). If it doesn't exist, every team is
  treated as unqualified.
- Warns about teams with only 1 player, more than 1 starter, or more than 2
  substitutes.
- Copies a TSV summary (grouped by region, one team per row) to your
  clipboard for pasting into a spreadsheet. If clipboard access isn't
  available (e.g. WSL without clipboard interop), this step just prints the
  TSV to the console instead — the JSON files above are unaffected either way.

### 2. Sync assets & closed qualifiers — `sync-assets.ts`

All input for this stage lives in `assets/input/`, all output in
`assets/output/` (created automatically if missing).

Reads `assets/input/teams.csv` (team name, logo, sign, and up to 4 players
per row) — **required** — and:

- Uploads team logos (`assets/input/Logo_Teams/`) and division signs
  (`assets/input/Team_Sign_2_3/Div1/` and `.../Div2/`) to the Dashmap CDN
  — all optional, skipped if the folder doesn't exist.
- Cross-checks every player's account ID against their current in-game
  display name via the Trackmania OAuth API, warning about mismatches and
  duplicate account IDs.
- Writes `assets/output/teams.json`, a `Team`/`Player` list
  (with `LogoUrl`/`Sign2x3Url`) used for the closed-qualifier bracket.

`assets/output/teams.json` isn't read by any script afterwards — it's meant
to be hosted, not consumed locally. Upload its contents as a new paste on
[Pastebin](https://pastebin.com), then put that paste's **raw** URL (the
`https://pastebin.com/raw/<id>` link, not the regular paste page) into
`competition.json`'s `config.scriptSettings.S_TeamsUrl`. The closed-qualifier
match server reads team logos/signs live from that URL, so re-run this stage
and update the paste any time the roster or assets change — the existing
paste can just be edited in place, no need to change the URL in
`competition.json` again.

`assets/input/Team_Sign_2_3/Regionals/` is **not read by this script** —
only `Div1/` and `Div2/` are uploaded. It's left in place for reference /
future divisions; see [Files that aren't read](#files-that-arent-read-by-the-app).

### 3. Generate & create the competition — the default `index.ts` flow

1. You describe the competition in `competition.json` — often by pasting in
   one of the regional files stage 1 produced as its `teams` array (see
   [Input format](#input-format)).
2. `index.ts` reads that file and, based on `bracketType`, hands it to a
   generator in `brackets/team/`:
   - `double-elimination.ts` — builds a full double-elimination bracket
     (upper bracket, lower bracket, grand final) for a given number of teams,
     seeding round 1 by seed (1 vs N, 2 vs N-1, ...) and wiring every later
     round's `spotStructure` to reference winners/losers of earlier matches.
   - `rounds.ts` — builds a flat sequence of rounds (e.g. a Swiss/round-robin
     style stage) with empty matches per round, one round per entry in
     `rounds`.
   Both generators also compute `startDate`/`endDate` for every round from
   `startDate`, `matchLength`, and `matchGap`.
3. The generated `Competition` object is sent to Nadeo via `nadeo.ts`
   (`createCompetition`), which returns a competition ID.
4. Each team in `teams` is registered with `createTeam`, and each entry in
   `spectators` is registered with `addSpectator` (as `SPECTATOR`, `REFEREE`,
   or `ADMIN`).
5. The final `Competition` object (as sent to Nadeo) is written to
   `generated_competition.json` for reference/debugging.

All Meet API calls authenticate with a service account: `nadeo.ts` exchanges
`SERVICE_NAME`/`SERVICE_PASS` for a bearer token via Nadeo's basic-auth token
endpoint, then sends it as `Authorization: nadeo_v1 t=<token>` on every
request. This is separate from the `NADEO_CLIENT_ID`/`NADEO_CLIENT_SECRET`
OAuth credentials stage 2 uses to look up display names — different auth
mechanism, different Nadeo API.

## Setup

Requires [Bun](https://bun.com).

```bash
bun install
```

Copy `.env.template` to `.env` and fill in credentials:

```bash
cp .env.template .env
```

```
SERVICE_NAME=""          # Meet API service account — stage 3
SERVICE_PASS=""          # Meet API service account — stage 3
DASHMAP_AUTH_TOKEN=""    # Dashmap CDN upload token — stages 1 & 2 (image uploads are skipped without it)
NADEO_CLIENT_ID=""       # Trackmania OAuth API app — stage 2 (display-name check is skipped without it)
NADEO_CLIENT_SECRET=""   # Trackmania OAuth API app — stage 2
```

You can create/manage the Meet API service account (and get its
`SERVICE_NAME`/`SERVICE_PASS`) at
[trackmania.com/player/service-account](https://www.trackmania.com/player/service-account).
The account needs to be an admin of the club (`clubId`) the competition is
created under.

To get `NADEO_CLIENT_ID`/`NADEO_CLIENT_SECRET`, create an OAuth app following
the "Creating an OAuth app" section of
[webservices.openplanet.dev/oauth/auth](https://webservices.openplanet.dev/oauth/auth).

## Usage

### Stage 1 — generate teams from registrations

```bash
bun run index.ts generate-teams <file>
# or: bun run generate-teams <file>
```

where `<file>` is the shared prefix of the CSVs in `registrations/input/`, e.g. for
`registrations/input/overdrive-split-1-registration-requests.csv` run
`bun run index.ts generate-teams overdrive-split-1`.

### Stage 2 — sync assets & build closed-qualifier list

```bash
bun run index.ts sync-assets
# or: bun run sync-assets
```

Reads from `assets/input/` and writes to `assets/output/` (no
arguments).

### Stage 3 — generate and create a competition

Edit `competition.json` to describe the competition you want to create
(commonly by copying one of the region files stage 1 produced into its
`teams` field), then run:

```bash
bun run index.ts
```

This generates the bracket, creates the competition on Nadeo, adds all teams
and spectators, and writes the result to `generated_competition.json`.

#### Working with an existing competition

If a competition already exists (you have its numeric ID), you can (re-)add
teams and/or spectators from `competition.json` without generating a new
competition or bracket:

```bash
bun run index.ts <competitionId>            # add teams and spectators
bun run index.ts <competitionId> teams       # add teams only
bun run index.ts <competitionId> spectators  # add spectators only
```

This is useful for late team registrations or adding a caster/referee to a
competition that's already live.

## Full walkthrough (step by step example)

This walks through creating a real competition end to end, using the example
data already checked into this repo (`registrations/input/overdrive-split-1-*`).
Follow it in order.

**1. Install and configure the app (one-time setup).**

```bash
bun install
cp .env.template .env
```

Open `.env` and fill in `SERVICE_NAME`/`SERVICE_PASS` (from
[trackmania.com/player/service-account](https://www.trackmania.com/player/service-account))
and, if you'll be uploading images or checking display names,
`DASHMAP_AUTH_TOKEN`/`NADEO_CLIENT_ID`/`NADEO_CLIENT_SECRET`.

**2. Export the registration requests from trackmania.events.**

Go to [trackmania.events](https://trackmania.events), open your event →
**Manage event** → **Export** → **Registration requests**, then:

- Click **Export CSV** and save the download as
  `registrations/input/<split-name>-registration-requests.csv`.
- Click **Download request images** — this downloads a `.zip` containing a
  folder named `{event-name}-registration-request-images/`. Unzip it into
  `registrations/input/` (if `<split-name>` matches the event name, the
  unzipped folder is already named exactly what the script expects).

For this example, `<split-name>` is `overdrive-split-1`, so the file is
`registrations/input/overdrive-split-1-registration-requests.csv` — already present
in this repo as a worked example. If some teams are already qualified (byes,
e.g. from a previous split), list their exact team names in
`registrations/input/overdrive-split-1-qualified.json` (optional — skip this file
entirely if there are no byes).

**3. Generate the team files.**

```bash
bun run index.ts generate-teams overdrive-split-1
```

This reads the CSV, uploads any new logos/photos to the Dashmap CDN, and
writes:

- `registrations/output/overdrive-split-1.json` — every team, all regions
  combined; use this for a single open qualifier bracket (step 5). If you're
  running an open qualifier, also upload this file to Pastebin now and copy
  its **raw** URL (`https://pastebin.com/raw/<id>`) — you'll need it for
  step 5, the same way step 4 does for a closed qualifier.
- `registrations/output/overdrive-split-1-emea.json`,
  `registrations/output/overdrive-split-1-ncsa.json`,
  `registrations/output/overdrive-split-1-apac.json` — one file per region;
  use these instead for separate regional brackets. Every file is already
  seeded and shaped exactly like the `teams` array `competition.json` needs.
- A TSV summary of every region, copied straight to your clipboard, ready to
  paste into a spreadsheet.

Check the console output for warnings (teams with 1 player, 2+ starters, or
3+ substitutes) and fix the source data if needed before moving on.

**4. (Optional) Sync team logos/signs for a closed qualifier bracket.**

If this split also has a closed-qualifier stage using
`assets/input/teams.csv` and the images under `assets/input/Logo_Teams/`
and `assets/input/Team_Sign_2_3/`, run:

```bash
bun run index.ts sync-assets
```

This uploads the images, checks every player's account ID against their
current in-game name, and writes `assets/output/teams.json`.
Skip this step if you're only running the open bracket from step 3.

Then upload `assets/output/teams.json` as a new paste on
[Pastebin](https://pastebin.com) and copy its **raw** URL
(`https://pastebin.com/raw/<id>`) — you'll need it for step 5.

**5. Build `competition.json` for the region/division you're creating.**

Open the team file from step 3 that matches what you're creating: for a
single open qualifier covering every region, use
`registrations/output/overdrive-split-1.json`; for a region-specific
bracket, use e.g. `registrations/output/overdrive-split-1-emea.json`. Copy
its full JSON array and paste it as the `teams` field in `competition.json`.
Then fill in the rest of `competition.json` by hand — see [Input format](#input-format)
for what every field means, or copy an example from `competitions/` (e.g.
`competitions/overdrive-division-1.json`) and adjust `clubId`, `name`,
`bracketType`, `startDate`, `matchLength`, `matchGap`, `config`, and
`spectators`. If you're running an open qualifier (step 3) or ran step 4 for
a closed qualifier, also set `config.scriptSettings.S_TeamsUrl` to whichever
Pastebin raw URL you copied above.

**6. Create the competition on Nadeo.**

```bash
bun run index.ts
```

Watch the console: it logs bracket generation progress, then
`Competition created with ID: <id>` — **save that ID**, you'll need it for
step 7. It then registers every team and spectator, and finally writes the
full generated competition object to `generated_competition.json` so you can
double check exactly what was sent.

**7. Handle late changes after the competition is live.**

If a team registers late, or you need to add a caster/referee, do **not**
re-run step 6 (it would try to create a brand new competition). Instead, use
the competition ID from step 6:

```bash
bun run index.ts 123456 teams        # add/update teams from competition.json
bun run index.ts 123456 spectators   # add spectators from competition.json
bun run index.ts 123456              # add both
```

That's the whole pipeline: registrations in → teams generated → assets
synced → competition created → late additions handled, all through the one
`index.ts` entry point.

## Input format (`competition.json`)

See `types.ts` (`CompetitionInput`) for the full shape. Key fields:

| Field | Description |
|---|---|
| `clubId` | Nadeo club ID the competition is created under |
| `name`, `description`, `rulesUrl` | Competition metadata |
| `participantType` | Currently only `"TEAM"` is supported |
| `bracketType` | `"DOUBLE_ELIMINATION"` or `"ROUNDS"` |
| `startDate` | Local start time (`Europe/Amsterdam`), e.g. `"2026-05-31 17:00"` |
| `matchLength`, `matchGap` | Minutes per match, and gap between matches, used to schedule each round |
| `numTeams` | Bracket size for `DOUBLE_ELIMINATION` if `teams` isn't fully known yet (defaults to `teams.length`) |
| `rounds` | For `ROUNDS`: list of `{ name?, startDate, matchCount }` |
| `config` | Server config shared by every round: `script`, `maps`, `pluginSettings`, `scriptSettings`. If `scriptSettings.S_MatchInfo` contains `"{round}"`, it's expanded per round with that round's name. `scriptSettings.S_TeamsUrl` should be the Pastebin **raw** URL of a paste containing the relevant teams JSON — `registrations/output/<file>.json` for an open qualifier, or `assets/output/teams.json` for a closed qualifier — see "Sync assets & closed qualifiers" above |
| `teams` | `{ teamName, seed, region?, players: [{ accountId, name?, country?, role? }], qualified? }`. Teams marked `qualified: true` are skipped (already registered) — this is exactly the shape `generate-teams.ts` writes to `registrations/output/<file>.json` (open qualifier, all regions) and `registrations/output/<file>-<region>.json` (regional bracket) |
| `spectators` | `{ accountId, role?: SPECTATOR \| REFEREE \| ADMIN }` |

The `competitions/` directory holds saved copies of past/other competition
inputs (e.g. `overdrive-division-1.json`) as references/templates — copy one
over `competition.json` (or point at it) to reuse a known-good config.

## Project structure

```
index.ts                               CLI entry point: stage 3 by default, dispatches to
                                       generate-teams.ts / sync-assets.ts as subcommands
generate-teams.ts                      Stage 1: registration CSVs -> per-region team JSON + TSV
sync-assets.ts                         Stage 2: asset upload + closed-qualifier team JSON
nadeo.ts                               Meet API client (auth, create competition/team/spectator)
types.ts                               Shared types for competition input and Nadeo's API shapes
brackets/team/double-elimination.ts    Double-elimination bracket + spot structure generator
brackets/team/rounds.ts                Flat multi-round bracket + spot structure generator
competition.json                       The competition to generate/act on when you run the CLI (stage 3 input)
competitions/                          Saved example/past competition input files (never read by code)
generated_competition.json             Output: last competition object generated and sent to Nadeo
registrations/input/                   Stage 1 input: registration/photos CSVs, qualified-teams list, images
registrations/output/                  Stage 1 output: generated team JSON, full + per region
assets/input/                          Stage 2 input: teams.csv, team logos, division signs
assets/output/                         Stage 2 output: teams.json
```

## Getting help

If you run into issues using this app, reach out to **marijnregterschot** on
Discord.
