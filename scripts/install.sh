#!/usr/bin/env bash
set -euo pipefail
if [[ "$(uname -s)" != Linux ]]; then
  echo 'This script is for Linux. On Windows use scripts/install.ps1.' >&2
  exit 1
fi
operation="${1:-install}"
case "$operation" in
  install) operation=setup ;;
  update|doctor|uninstall) ;;
  *) echo 'Usage: bash scripts/install.sh [install|update|doctor|uninstall]' >&2; exit 2 ;;
esac
if ! command -v python3 >/dev/null || ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
  echo 'Install Python 3.11 or later and run this script again.' >&2
  exit 1
fi
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
exec python3 "$script_dir/team.py" "$operation"
