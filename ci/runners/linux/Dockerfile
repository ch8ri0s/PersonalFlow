# Self-hosted GitHub Actions runner for PersonalFLOW's Linux jobs.
#
# Base: myoung34/github-runner (Ubuntu 24.04, actions/runner, git, gh, jq,
# curl). It registers itself from env vars on start and, with EPHEMERAL=true,
# takes exactly one job and exits — compose restarts it as a fresh runner.
#
# Added here: a node-gyp toolchain (fallback source build for a native
# package that has no prebuild for this host), plus ripgrep for Preflight's legacy-markers scan
# (scripts/check-legacy-markers.cjs shells out to `rg`).
#
# E2E (Electron + Chrome-extension Playwright suites) can also run here for
# non-PR jobs (pull requests always use GitHub-hosted runners). Jobs cannot apt-install
# anything at run time (no-new-privileges disables sudo), so Chromium's shared
# libraries, its fonts and xvfb are baked in below from Playwright's own
# `install-deps chromium` list, plus the extra libraries Electron loads.
# Workflows therefore call `playwright install chromium` WITHOUT --with-deps
# on self-hosted runners.
#
# Node itself is NOT baked in: every job calls actions/setup-node with
# NODE_VERSION, exactly as on GitHub-hosted runners. The Node used below only
# runs playwright-core's `install-deps` at build time and is deleted afterwards.
FROM myoung34/github-runner:ubuntu-noble

# Keep PLAYWRIGHT_VERSION in step with `playwright` in package-lock.json.
ARG PLAYWRIGHT_VERSION=1.64.0
ARG BUILD_NODE_VERSION=22.12.0
ARG TARGETARCH

# One layer: base toolchain, then Chromium's system dependencies + fonts +
# xvfb exactly as Playwright lists them (playwright-core's `install-deps`,
# installed with --ignore-scripts from a checksum-verified Node tarball that is
# deleted afterwards), then the libraries Electron loads beyond Chromium's set
# (GTK window, keychain via libsecret, notifications, xss/xtest extensions).
RUN set -eux; \
  apt-get update; \
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    curl \
    git \
    jq \
    pkg-config \
    python3 \
    python3-setuptools \
    ripgrep \
    unzip \
    xz-utils \
    zip; \
  case "${TARGETARCH:-$(dpkg --print-architecture)}" in \
    amd64) node_arch=x64 ;; \
    arm64) node_arch=arm64 ;; \
    *) echo "unsupported arch" >&2; exit 1 ;; \
  esac; \
  node_tar="node-v${BUILD_NODE_VERSION}-linux-${node_arch}.tar.xz"; \
  work=/tmp/pw-deps; \
  mkdir -p "${work}"; \
  cd "${work}"; \
  curl --proto '=https' --tlsv1.2 -fsSLO "https://nodejs.org/dist/v${BUILD_NODE_VERSION}/${node_tar}"; \
  curl --proto '=https' --tlsv1.2 -fsSLO "https://nodejs.org/dist/v${BUILD_NODE_VERSION}/SHASUMS256.txt"; \
  grep " ${node_tar}\$" SHASUMS256.txt > node.sha256; \
  sha256sum -c node.sha256; \
  tar -xJf "${node_tar}"; \
  export PATH="${work}/node-v${BUILD_NODE_VERSION}-linux-${node_arch}/bin:${PATH}"; \
  npm install --no-save --ignore-scripts --no-audit --no-fund "playwright-core@${PLAYWRIGHT_VERSION}"; \
  DEBIAN_FRONTEND=noninteractive node node_modules/playwright-core/cli.js install-deps chromium; \
  cd /; \
  rm -rf "${work}" /root/.npm; \
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    libgtk-3-0t64 \
    libnotify4 \
    libsecret-1-0 \
    libxss1 \
    libxtst6; \
  rm -rf /var/lib/apt/lists/*
