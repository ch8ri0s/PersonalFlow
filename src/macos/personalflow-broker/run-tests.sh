#!/usr/bin/env bash
# SPDX-License-Identifier: EUPL-1.2
#
# Runs the personalFlowBroker test suite.
#
# The suites use swift-testing (`import Testing`), not XCTest, because XCTest
# ships only with full Xcode while `Testing.framework` ships with the Command
# Line Tools — so this runs on a machine that has never installed Xcode.
# The catch is that SwiftPM does not add the CLT framework search paths on its
# own, so we pass them explicitly when the toolchain is the CLT one.
#
#   ./run-tests.sh                 # run every suite
#   ./run-tests.sh --filter Socket # run one suite
set -euo pipefail

PACKAGE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PACKAGE_DIR"

DEVELOPER_DIR_PATH="$(xcode-select -p 2>/dev/null || echo /Library/Developer/CommandLineTools)"
EXTRA_FLAGS=()

if [[ "$DEVELOPER_DIR_PATH" == *CommandLineTools* ]]; then
  FRAMEWORKS="$DEVELOPER_DIR_PATH/Library/Developer/Frameworks"
  INTEROP_LIB="$DEVELOPER_DIR_PATH/Library/Developer/usr/lib"
  if [[ ! -d "$FRAMEWORKS/Testing.framework" ]]; then
    echo "error: Testing.framework not found under $FRAMEWORKS." >&2
    echo "       Update the Command Line Tools, or install Xcode." >&2
    exit 1
  fi
  EXTRA_FLAGS=(
    -Xswiftc -F -Xswiftc "$FRAMEWORKS"
    -Xlinker -F -Xlinker "$FRAMEWORKS"
    -Xlinker -rpath -Xlinker "$FRAMEWORKS"
    -Xlinker -rpath -Xlinker "$INTEROP_LIB"
  )
fi

exec swift test "${EXTRA_FLAGS[@]}" "$@"
