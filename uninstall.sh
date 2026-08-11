#!/bin/bash
#
# Removes the launchd agents for ZenHR clock-in/clock-out.
set -euo pipefail

AGENTS_DIR="$HOME/Library/LaunchAgents"
LABELS=(com.zenhr.clockin com.zenhr.clockout)

for label in "${LABELS[@]}"; do
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  rm -f "$AGENTS_DIR/$label.plist"
  echo "Removed $label"
done

echo
echo "Scheduled wake (if configured) can be cleared with: sudo pmset repeat cancel"
