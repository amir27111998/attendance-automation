# ZenHR Attendance Automation

Clocks in around 9:30 AM and out around 7:00 PM (Pakistan time), Monday–Friday, using Playwright. Skips the day when you are on leave, when it is a company holiday, or when the action was already recorded.

## Setup

```bash
cd ~/Desktop/scripts/attendance
npm install
npx playwright install chromium
cp .env.example .env      # then fill in ZENHR_EMAIL / ZENHR_PASSWORD
```

`ZENHR_BASE_URL` defaults to `https://app.zenhr.com` — note that `www.zenhr.com` is only the marketing site. If your company uses its own subdomain, set it in `.env`.

## How today's state is detected

Selectors in `src/selectors.ts` are verified against the live account. The dashboard renders a clocking card containing two submit buttons, and ZenHR marks the action that already happened with `disabled` rather than hiding it:

```html
<div class="clocking-card-checking__in">Clock-In: 09:07 AM</div>
<button class="clocking-card-checking__button" name="action_type" disabled>Clock-In</button>
<button class="clocking-card-checking__button" name="action_type">Clock-Out</button>
```

So `disabled` on the relevant button is the authoritative "already done" signal, and `.clocking-card-checking__in` supplies the recorded time. Leave and holiday days disable *both* buttons with no recorded time, which is treated as on-leave.

If ZenHR changes its markup, re-inspect with:

```bash
npm run status
```

That opens a visible browser, prints the clocking card text, and writes a screenshot plus HTML dump to `screenshots/` — then fix `src/selectors.ts` only.

## Daily use

```bash
npm run clockin           # headless, real click
npm run clockout
npm run clockin:debug     # visible browser, slowed down
DRY_RUN=1 npm run clockin # run every check, never click
```

Every run appends one JSON line to `logs/attendance.log`:

```json
{"timestamp":"2026-08-11T04:31:12.884Z","action":"clockin","outcome":"done","recordedTime":"09:31 AM","durationMs":8123}
```

Outcomes are `done`, `error`, or `skipped:<reason>` where reason is one of `weekend`, `holiday`, `on-leave`, `already-clocked-in`, `already-clocked-out`, `not-clocked-in`, `dry-run`.

## Scheduling

```bash
./install.sh      # writes both plists to ~/Library/LaunchAgents and loads them
./uninstall.sh    # unloads and removes them
```

launchd fires at exactly 9:30 and 19:00 on weekdays; `run.sh` then sleeps a random 0–10 minutes before acting, so the recorded time lands between 9:30–9:40 and 19:00–19:10.

### Waking the Mac

If the Mac is asleep at 9:30 the job runs whenever it next wakes — the timestamp will be late but the clock-in still happens. To wake it in time:

```bash
sudo pmset repeat wakeorpoweron MTWRF 09:25:00
pmset -g sched     # verify
```

`pmset repeat` holds only one schedule, so the 7 PM clock-out relies on the Mac being awake or waking later. Lid-closed wake requires AC power. If the Mac is fully powered off, that run is missed; the next manual or scheduled run is safe because of the already-clocked checks.

## Testing the schedule without waiting

```bash
launchctl start com.zenhr.clockin
tail -f logs/attendance.log logs/clockin.out.log
```

Note this still applies the 0–10 minute jitter. To skip it: `JITTER_SECONDS=0 ./run.sh clockin`.

## Files

| Path | Purpose |
| --- | --- |
| `src/attendance.ts` | Entry point: browser lifecycle, skip decisions, logging |
| `src/zenhr.ts` | Login, day-status scraping, clock button press |
| `src/selectors.ts` | All DOM selectors — the only file to edit when ZenHR's UI changes |
| `src/config.ts` | Env loading, argument parsing, timezone/weekday logic |
| `run.sh` | launchd entrypoint: resolves node, applies jitter |
| `install.sh` / `uninstall.sh` | launchd agent management |

`state/storageState.json` holds the saved browser session so most runs skip the login form. Delete it to force a fresh login.
