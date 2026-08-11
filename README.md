# Attendance Automation

Clocks you in and out of a web attendance platform on a schedule, using Playwright and macOS launchd. Skips the day when you are on leave, when it is a holiday, or when the action was already recorded.

ZenHR ships as the built-in provider; other platforms plug in without touching the runner.

## Setup

```bash
cd ~/Desktop/scripts/attendance
npm install
npx playwright install chromium
cp .env.example .env      # fill in ATTENDANCE_USERNAME / ATTENDANCE_PASSWORD
./install.sh              # generates the launchd agents from .env and loads them
```

Run `install.sh` **as yourself, not with sudo** — launchd agents are per-user, and under sudo they would install for root and never fire for you. It refuses to run as root for that reason.

At the end it offers to schedule a Mac wake before clock-in and asks for sudo for that one `pmset` command. Answer yes, or decline and run the printed command later. Without it, a sleeping Mac clocks in late — see [Scheduling notes](#scheduling-notes).

After the first scheduled run, confirm it fired:

```bash
tail -3 logs/attendance.log
```

## Configuration

Everything lives in `.env`. Re-run `./install.sh` after changing any schedule value — the launchd agents are generated from these.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PROVIDER` | `zenhr` | Which platform to drive |
| `ATTENDANCE_USERNAME` / `ATTENDANCE_PASSWORD` | — | Credentials, required |
| `ATTENDANCE_BASE_URL` | provider default | Override only for a custom host |
| `CLOCK_IN_TIME` | `09:30` | 24-hour `HH:MM` |
| `CLOCK_OUT_TIME` | `19:00` | 24-hour `HH:MM` |
| `WORK_DAYS` | `mon-fri` | `mon-fri`, `sun-thu`, `1-5`, `mon,wed,fri` — 0 = Sunday |
| `JITTER_MINUTES` | `10` | Random delay after the scheduled time; `0` disables |
| `LAUNCHD_LABEL_PREFIX` | `com.zenhr` | launchd label and generated plist names |
| `WAKE_LEAD_MINUTES` | `5` | Minutes before `CLOCK_IN_TIME` to wake the Mac; `0` disables |
| `TIMEZONE` | `Asia/Karachi` | Working-day checks and browser context |
| `GEO_LAT` / `GEO_LNG` | Karachi | Geolocation reported to the browser |
| `DRY_RUN` | `0` | `1` runs every check but never clicks |

Ranges wrap, so `WORK_DAYS=fri-mon` means Friday through Monday. Bad values fail at load time rather than at 9:30 AM.

## Daily use

```bash
npm run clockin              # headless, real click
npm run clockout
npm run clockin:debug        # visible browser, slowed down
npm run status               # read-only: dumps today's state and a page snapshot
DRY_RUN=1 npm run clockin    # every check, no click
```

Each run appends one JSON line to `logs/attendance.log`:

```json
{"timestamp":"2026-08-11T05:34:41.208Z","provider":"zenhr","action":"clockin","outcome":"skipped:already-clocked-in","detail":"09:07 AM","durationMs":18670}
```

Outcomes are `done`, `error`, or `skipped:<reason>` where reason is one of `non-working-day`, `holiday`, `on-leave`, `already-clocked-in`, `already-clocked-out`, `not-clocked-in`, `dry-run`.

## Adding another platform

The runner knows nothing about any specific site. To add one:

1. Create `src/providers/<name>/` with a `selectors.ts` (every DOM hook) and a class implementing `AttendanceProvider` from `src/providers/types.ts`:

   ```ts
   isAuthenticated(page)                      // past the login wall?
   login(page, credentials, ctx)              // authenticate
   readDayStatus(page, ctx)                   // today's clock-in/out, leave, holiday
   performAction(page, 'clockin'|'clockout')  // do it, return recorded time
   prepareContext?(context, ctx)              // optional browser setup
   ```

2. Register it in `src/providers/index.ts`.
3. Set `PROVIDER=<name>` in `.env`.

Skip decisions, scheduling, jitter, session reuse, logging, and screenshots on failure all come for free — a provider only reports state and performs actions.

## How ZenHR state is detected

Verified against the live `app.zenhr.com` dashboard. Note that `www.zenhr.com` is only the marketing site and has no login form. The clocking card holds two submit buttons, and ZenHR marks the action that already happened with `disabled` rather than hiding it:

```html
<div class="clocking-card-checking__in">Clock-In: 09:07 AM</div>
<button class="clocking-card-checking__button" name="action_type" disabled>Clock-In</button>
<button class="clocking-card-checking__button" name="action_type">Clock-Out</button>
```

So `disabled` is the authoritative "already done" signal and `.clocking-card-checking__in` supplies the time. Leave and holiday days disable both buttons with no recorded time, which is read as on-leave.

If the markup changes, run `npm run status` to dump the card text, a screenshot, and the HTML to `screenshots/`, then fix `src/providers/zenhr/selectors.ts` only.

## Scheduling notes

launchd fires at the configured times in Mac local time; `run.sh` then sleeps a random `0..JITTER_MINUTES` before acting.

A sleeping Mac runs nothing — the job fires once on wake instead, so the timestamp is late but the action still happens. `install.sh` reports whether a wake is scheduled and offers to install one derived from `CLOCK_IN_TIME`, `WORK_DAYS`, and `WAKE_LEAD_MINUTES`. With the defaults that is:

```bash
sudo pmset repeat wakeorpoweron MTWRF 09:25:00
pmset -g sched     # verify
```

Re-run `./install.sh` after changing any of those three values and accept the prompt; `npx tsx src/generate-wake-command.ts` prints the current command on its own if you would rather run it by hand.

Check that everything is in place:

```bash
pmset -g sched              # expect a "Repeating power events" section
launchctl list | grep zenhr # expect both agents
```

A healthy setup looks like this:

```
Repeating power events:
  wakepoweron at 9:25AM weekdays only
-	0	com.zenhr.clockout
-	0	com.zenhr.clockin
```

If the "Repeating power events" section is missing entirely, no wake is scheduled — the entries under "Scheduled power events" are usually macOS's own calendar and update alarms, not yours.

Limits worth knowing:

- macOS keeps only **one** `pmset repeat` schedule, so clock-out relies on the Mac already being awake — or runs late on the next wake.
- A closed lid means sleep unless the Mac is in clamshell mode (AC power plus an external display). Scheduled wake works with the lid closed on AC; on battery the Mac stays asleep until you open it.
- A powered-off Mac misses the run entirely.

None of these lose data: the already-clocked checks read live state, so a late run still clocks in if needed and skips if the action was already recorded. Only the recorded timestamp slips.

Test the scheduled path without waiting:

```bash
launchctl start com.zenhr.clockin
JITTER_SECONDS=0 ./run.sh clockin     # skip the jitter
tail -f logs/attendance.log
```

`./uninstall.sh` unloads and removes the agents.

## Layout

| Path | Purpose |
| --- | --- |
| `src/attendance.ts` | Runner: browser lifecycle, skip decisions, logging |
| `src/providers/types.ts` | The `AttendanceProvider` contract |
| `src/providers/index.ts` | Provider registry |
| `src/providers/zenhr/` | ZenHR implementation and its selectors |
| `src/config.ts` | Env loading, schedule parsing, timezone logic |
| `src/generate-plists.ts` | Renders launchd agents from `.env` |
| `src/generate-wake-command.ts` | Derives the `pmset repeat` wake command from `.env` |
| `run.sh` | launchd entrypoint: resolves node, applies jitter |

`state/<provider>.session.json` holds the saved browser session so most runs skip the login form. Delete it to force a fresh login.
