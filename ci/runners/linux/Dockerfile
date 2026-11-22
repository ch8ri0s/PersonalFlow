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
# E2E (Electron + Chrome-extension Playwright suites) also runs here when the
# PF_E2E_RUNS_ON repo variable routes it to pf-linux. Jobs cannot apt-install
# anything at run time (no-new-privileges disables sudo), so Chromium's shared
# libraries, its fonts and xvfb are baked in below from Playwright's own
# `install-deps chromium` list, plus the extra libraries Electron loads.
# Workflows therefore call `playwright install chromium` WITHOUT --with-deps
# on self-hosted runners.
#
# Node itself is NOT baked in: every job calls actions/setup-node with
# NODE_VERSION, exactly as on GitHub-hosted runners. The Node used below only
# runs `playwright install-deps` at build time and is deleted afterwards.
FROM myoung34/github-runner:ubuntu-noble

# Keep PLAYWRIGHT_VERSION in step with `playwright` in package-lock.json.
ARG PLAYWRIGHT_VERSION=1.64.0
ARG BUILD_NODE_VERSION=22.12.0
ARG TARGETARCH

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    git \
    jq \
    pkg-config \
    python3 \
    python3-setuptools \
    ripgrep \
    unzip \
    xz-utils \
    zip \
  && rm -rf /var/lib/apt/lists/*

# Chromium system dependencies + xvfb + fonts, exactly as Playwright lists them.
RUN set -eux; \
  case "${TARGETARCH:-$(dpkg --print-architecture)}" in \
    amd64) node_arch=x64 ;; \
    arm64) node_arch=arm64 ;; \
    *) echo "unsupported arch" >&2; exit 1 ;; \
  esac; \
  node_dir="/tmp/node-v${BUILD_NODE_VERSION}-linux-${node_arch}"; \
  curl -fsSL "https://nodejs.org/dist/v${BUILD_NODE_VERSION}/node-v${BUILD_NODE_VERSION}-linux-${node_arch}.tar.xz" \
    | tar -xJ -C /tmp; \
  PATH="${node_dir}/bin:${PATH}" DEBIAN_FRONTEND=noninteractive \
    npx -y "playwright@${PLAYWRIGHT_VERSION}" install-deps chromium; \
  rm -rf "${node_dir}" /root/.npm /var/lib/apt/lists/*

# Libraries Electron loads beyond Chromium's set (GTK window, keychain via
# libsecret, notifications, screen-saver/xtest extensions).
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    libgtk-3-0t64 \
    libnotify4 \
    libsecret-1-0 \
    libxss1 \
    libxtst6 \
  && rm -rf /var/lib/apt/lists/*
