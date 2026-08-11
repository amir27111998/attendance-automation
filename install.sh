#!/bin/bash
#
# Installs the launchd agents for ZenHR clock-in/clock-out.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENTS_DIR="$HOME/Library/LaunchAgents"
LABELS=(com.zenhr.clockin com.zenhr.clockout)

if [[ ! -f "$PROJECT_DIR/.env" ]]; then
  echo "ERROR: $PROJECT_DIR/.env not found. Copy .env.example to .env first." >&2
  exit 1
fi

mkdir -p "$AGENTS_DIR" "$PROJECT_DIR/logs"
chmod +x "$PROJECT_DIR/run.sh"

for label in "${LABELS[@]}"; do
  target="$AGENTS_DIR/$label.plist"
  sed "s|__PROJECT_DIR__|$PROJECT_DIR|g" "$PROJECT_DIR/launchd/$label.plist" > "$target"

  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$UID" "$target"
  echo "Loaded $label"
done

echo
echo "Scheduled jobs:"
launchctl list | grep zenhr || true

echo
echo "Next (optional, needs sudo) — wake the Mac before the 9:30 clock-in:"
echo "  sudo pmset repeat wakeorpoweron MTWRF 09:25:00"
echo "Verify with: pmset -g sched"
