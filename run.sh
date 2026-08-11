#!/bin/bash
#
# launchd entrypoint. launchd starts jobs with a minimal environment (no nvm, no
# shell profile), so node must be resolved explicitly here.
#
# Usage: ./run.sh clockin|clockout
set -uo pipefail

ACTION="${1:-}"
if [[ "$ACTION" != "clockin" && "$ACTION" != "clockout" ]]; then
  echo "Usage: $0 clockin|clockout" >&2
  exit 64
fi

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR" || exit 1

mkdir -p logs

resolve_node_bin() {
  # Prefer the version nvm has as default/current, then Homebrew, then PATH.
  local candidate
  for candidate in \
    "$HOME/.nvm/alias/default" ; do
    if [[ -f "$candidate" ]]; then
      local alias_version
      alias_version="$(cat "$candidate")"
      local aliased="$HOME/.nvm/versions/node/v${alias_version#v}/bin"
      if [[ -x "$aliased/node" ]]; then
        echo "$aliased"
        return 0
      fi
    fi
  done

  # Highest installed nvm version.
  if [[ -d "$HOME/.nvm/versions/node" ]]; then
    local newest
    newest="$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | sort -V | tail -1)"
    if [[ -n "$newest" && -x "$HOME/.nvm/versions/node/$newest/bin/node" ]]; then
      echo "$HOME/.nvm/versions/node/$newest/bin"
      return 0
    fi
  fi

  for candidate in /opt/homebrew/bin /usr/local/bin /usr/bin; do
    if [[ -x "$candidate/node" ]]; then
      echo "$candidate"
      return 0
    fi
  done

  return 1
}

NODE_BIN_DIR="$(resolve_node_bin)"
if [[ -z "$NODE_BIN_DIR" ]]; then
  echo "{\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"action\":\"$ACTION\",\"outcome\":\"error\",\"detail\":\"node binary not found\"}" \
    | tee -a logs/attendance.log >&2
  exit 1
fi
export PATH="$NODE_BIN_DIR:$PATH"

# Jitter: launchd fires on the exact minute; spread the actual click over a
# JITTER_MINUTES window so timestamps do not look machine-generated.
if [[ -z "${JITTER_SECONDS:-}" ]]; then
  JITTER_MINUTES="$(grep -E '^JITTER_MINUTES=' .env 2>/dev/null | cut -d= -f2- | tr -dc '0-9' || true)"
  JITTER_MINUTES="${JITTER_MINUTES:-10}"
  if [[ "$JITTER_MINUTES" -gt 0 ]]; then
    JITTER_SECONDS=$((RANDOM % (JITTER_MINUTES * 60)))
  else
    JITTER_SECONDS=0
  fi
fi
echo "[$(date '+%Y-%m-%d %H:%M:%S')] $ACTION scheduled, sleeping ${JITTER_SECONDS}s jitter"
sleep "$JITTER_SECONDS"

exec "$NODE_BIN_DIR/npx" --no-install tsx src/attendance.ts "$ACTION"
