#!/usr/bin/env bash
set -euo pipefail
umask 077

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
sqlite_tool="$script_dir/../apps/api/scripts/backup_databases.py"
export RESTIC_REPOSITORY="${RESTIC_REPOSITORY:-$HOME/.local/share/tursim-backup/repository}"
export RESTIC_PASSWORD_FILE="${RESTIC_PASSWORD_FILE:-$HOME/.config/tursim-backup/restic-password}"

case "${1:-backup}" in
  backup)
    : "${TURSIM_BACKUP_HOST:?Set TURSIM_BACKUP_HOST to the SSH destination}"
    # Restic publishes a snapshot only if the SSH command completes successfully.
    exec restic backup --stdin-from-command --stdin-filename tursim-sqlite.tar \
      --tag tursim-sqlite -- bash "$script_dir/backup-tursim.sh" stream
    ;;
  stream)
    ssh_options=(-F "${TURSIM_BACKUP_SSH_CONFIG:-/dev/null}" -o BatchMode=yes
      -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=30 -o ServerAliveCountMax=3)
    if [[ -n ${TURSIM_BACKUP_IDENTITY:-} ]]; then
      ssh_options+=(-i "$TURSIM_BACKUP_IDENTITY" -o IdentitiesOnly=yes)
    fi
    exec ssh -T "${ssh_options[@]}" "${TURSIM_BACKUP_HOST:?Set TURSIM_BACKUP_HOST to the SSH destination}" \
      'cd /opt/tursim-docker && exec docker compose exec -T api python - snapshot' < "$sqlite_tool"
    ;;
  verify)
    restic dump --tag tursim-sqlite "${2:-latest}" /tursim-sqlite.tar | python3 "$sqlite_tool" verify
    ;;
  *)
    printf 'Usage: %s [backup | verify [snapshot ID]]\n' "$0" >&2
    exit 2
    ;;
esac
