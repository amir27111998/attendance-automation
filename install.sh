#!/bin/bash
#
# Generates launchd agents from .env and loads them.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENTS_DIR="$HOME/Library/LaunchAgents"
cd "$PROJECT_DIR"

if [[ ! -f .env ]]; then
  echo "ERROR: $PROJECT_DIR/.env not found. Copy .env.example to .env first." >&2
  exit 1
fi

# shellcheck disable=SC1091
LABEL_PREFIX="$(grep -E '^LAUNCHD_LABEL_PREFIX=' .env | cut -d= -f2- | tr -d ' \r' || true)"
LABEL_PREFIX="${LABEL_PREFIX:-com.zenhr}"

mkdir -p "$AGENTS_DIR" logs
chmod +x run.sh

# Rewrites launchd/*.plist from CLOCK_IN_TIME / CLOCK_OUT_TIME / WORK_DAYS.
npx tsx src/generate-plists.ts > /dev/null

for action in clockin clockout; do
  label="$LABEL_PREFIX.$action"
  source_plist="launchd/$label.plist"
  target="$AGENTS_DIR/$label.plist"

  if [[ ! -f "$source_plist" ]]; then
    echo "ERROR: expected generated plist at $source_plist" >&2
    exit 1
  fi

  cp "$source_plist" "$target"
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$UID" "$target"
  echo "Loaded $label"
done

echo
echo "Scheduled jobs:"
launchctl list | grep "$LABEL_PREFIX" || true

echo
echo "Re-run ./install.sh after changing schedule values in .env."

WAKE_COMMAND="$(npx tsx src/generate-wake-command.ts 2>/dev/null || true)"

if [[ -n "$WAKE_COMMAND" ]]; then
  echo
  if pmset -g sched | grep -qi 'repeating power events'; then
    echo "Scheduled wake already present:"
    pmset -g sched | sed -n '/[Rr]epeating power events/,$p'
    echo "Run ./setup-wake.sh to replace it with the current .env schedule."
  else
    echo "No scheduled wake found — a sleeping Mac will run the job late."
    echo "Install it with (needs sudo):"
    echo "  ./setup-wake.sh"
    echo "which runs: sudo $WAKE_COMMAND"
  fi
fi
