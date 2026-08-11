#!/bin/bash
#
# Unloads and removes the launchd agents.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENTS_DIR="$HOME/Library/LaunchAgents"
cd "$PROJECT_DIR"

LABEL_PREFIX=""
if [[ -f .env ]]; then
  LABEL_PREFIX="$(grep -E '^LAUNCHD_LABEL_PREFIX=' .env | cut -d= -f2- | tr -d ' \r' || true)"
fi
LABEL_PREFIX="${LABEL_PREFIX:-com.zenhr}"

for action in clockin clockout; do
  label="$LABEL_PREFIX.$action"
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  rm -f "$AGENTS_DIR/$label.plist"
  echo "Removed $label"
done

if pmset -g sched | grep -qi 'repeating power events'; then
  echo
  echo "A scheduled wake is still active:"
  pmset -g sched | sed -n '/[Rr]epeating power events/,$p'
  echo "Clear it with: sudo pmset repeat cancel"
fi
