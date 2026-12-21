#!/usr/bin/env bash
# Install / remove the PersonalFLOW self-hosted macOS runner (Apple Silicon).
# See README.md in this directory before running.
#
#   ci/runners/macos/setup.sh install     # download, register, start launchd service
#   ci/runners/macos/setup.sh uninstall   # stop service, deregister, keep files
#   ci/runners/macos/setup.sh status
#
# The registration token is read from $RUNNER_TOKEN or prompted for (hidden).
# It is never written anywhere by this script; config.sh stores only the
# runner's own credentials inside $RUNNER_DIR, which is outside the repo.
set -euo pipefail

REPO="${GH_REPOSITORY:-ch8ri0s/PersonalFlow}"
RUNNER_DIR="${RUNNER_DIR:-$HOME/actions-runner-personalflow}"
RUNNER_NAME="${RUNNER_NAME:-pf-macos-$(scutil --get LocalHostName 2>/dev/null || hostname -s)}"
RUNNER_LABELS="${RUNNER_LABELS:-pf-macos}"
RUNNER_VERSION="${RUNNER_VERSION:-}" # empty = latest actions/runner release

die() { echo "error: $*" >&2; exit 1; }

preflight() {
  [[ "$(uname -s)" == "Darwin" ]] || die "macOS only"
  [[ "$(uname -m)" == "arm64" ]] || die "Apple Silicon (arm64) only"
  [[ "$(id -u)" -ne 0 ]] || die "do not run as root — run as the user the runner should run as"
  xcode-select -p >/dev/null 2>&1 || die "Xcode command line tools missing (needed for node-gyp and 'swift build'): xcode-select --install"
  command -v curl >/dev/null || die "curl missing"
  command -v shasum >/dev/null || die "shasum missing"
}

latest_version() {
  curl --proto '=https' --tlsv1.2 -fsSL https://api.github.com/repos/actions/runner/releases/latest \
    | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p' | head -1
}

expected_sha() {
  local version="$1"
  # actions/runner release notes embed each asset's SHA-256 between
  # <!-- BEGIN SHA osx-arm64 --> ... <!-- END SHA osx-arm64 --> markers.
  curl --proto '=https' --tlsv1.2 -fsSL "https://api.github.com/repos/actions/runner/releases/tags/v${version}" \
    | grep -o 'BEGIN SHA osx-arm64 -->[0-9a-f]\{64\}' | grep -o '[0-9a-f]\{64\}' | head -1
}

install() {
  preflight
  if [[ -f "$RUNNER_DIR/.runner" ]]; then
    die "$RUNNER_DIR is already configured — run '$0 uninstall' first"
  fi

  local version="${RUNNER_VERSION:-$(latest_version)}"
  [[ -n "$version" ]] || die "could not determine actions/runner version (set RUNNER_VERSION)"
  local tarball="actions-runner-osx-arm64-${version}.tar.gz"
  local sha
  sha="$(expected_sha "$version")"
  [[ -n "$sha" ]] || die "could not read the published SHA-256 for $tarball"

  mkdir -p "$RUNNER_DIR"
  cd "$RUNNER_DIR"
  echo "Downloading actions/runner v$version into $RUNNER_DIR"
  curl --proto '=https' --tlsv1.2 -fsSL -o "$tarball" "https://github.com/actions/runner/releases/download/v${version}/${tarball}"
  echo "$sha  $tarball" | shasum -a 256 -c - || die "checksum mismatch for $tarball — not installing"
  tar xzf "$tarball"
  rm -f "$tarball"

  local token="${RUNNER_TOKEN:-}"
  if [[ -z "$token" ]]; then
    echo
    echo "Paste a registration token from"
    echo "  https://github.com/$REPO/settings/actions/runners/new"
    read -r -s -p "Registration token (input hidden): " token
    echo
  fi
  [[ -n "$token" ]] || die "no registration token given"

  ./config.sh --unattended \
    --url "https://github.com/$REPO" \
    --token "$token" \
    --name "$RUNNER_NAME" \
    --labels "$RUNNER_LABELS" \
    --work _work
  unset token

  # LaunchAgent (not LaunchDaemon): E2E launches Electron windows, which need
  # the logged-in GUI session of this user.
  ./svc.sh install
  ./svc.sh start
  echo
  echo "Runner '$RUNNER_NAME' installed. Check it shows Idle at:"
  echo "  https://github.com/$REPO/settings/actions/runners"
}

uninstall() {
  [[ -d "$RUNNER_DIR" ]] || die "$RUNNER_DIR does not exist"
  cd "$RUNNER_DIR"
  ./svc.sh stop || true
  ./svc.sh uninstall || true
  if [[ -f .runner ]]; then
    local token="${RUNNER_TOKEN:-}"
    if [[ -z "$token" ]]; then
      echo "Paste a REMOVE token (Settings → Actions → Runners → this runner → Remove)."
      read -r -s -p "Remove token (input hidden): " token
      echo
    fi
    ./config.sh remove --token "$token"
  fi
  echo "Deregistered. Files left in $RUNNER_DIR — delete the directory to finish."
}

status() {
  [[ -d "$RUNNER_DIR" ]] || die "$RUNNER_DIR does not exist"
  cd "$RUNNER_DIR" && ./svc.sh status
}

case "${1:-}" in
  install) install ;;
  uninstall) uninstall ;;
  status) status ;;
  *) echo "usage: $0 {install|uninstall|status}" >&2; exit 2 ;;
esac
