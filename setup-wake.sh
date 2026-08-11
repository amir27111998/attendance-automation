#!/bin/bash
#
# Schedules a recurring Mac wake shortly before clock-in, derived from .env.
# A sleeping Mac runs no launchd job, so without this the clock-in fires late.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

if [[ ! -f .env ]]; then
  echo "ERROR: $PROJECT_DIR/.env not found. Copy .env.example to .env first." >&2
  exit 1
fi

WAKE_COMMAND="$(npx tsx src/generate-wake-command.ts)"

if [[ -z "$WAKE_COMMAND" ]]; then
  echo "Scheduled wake is disabled (WAKE_LEAD_MINUTES=0). Nothing to do."
  exit 0
fi

echo "Wake schedule to install:"
echo "  sudo $WAKE_COMMAND"
echo
echo "This replaces any existing 'pmset repeat' schedule — macOS keeps only one."
echo

# shellcheck disable=SC2086
sudo $WAKE_COMMAND

echo
echo "Current power schedule:"
pmset -g sched
