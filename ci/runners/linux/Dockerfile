# Self-hosted GitHub Actions runner for PersonalFLOW's Linux jobs.
#
# Base: myoung34/github-runner (Ubuntu 24.04, actions/runner, git, gh, jq,
# curl). It registers itself from env vars on start and, with EPHEMERAL=true,
# takes exactly one job and exits — compose restarts it as a fresh runner.
#
# Added here: a node-gyp toolchain (fallback source build for a native
# package that has no prebuild for this host), plus ripgrep for Preflight's legacy-markers scan
# (scripts/check-legacy-markers.cjs shells out to `rg`). No Linux job runs
# Electron/Playwright — all E2E runs on the macOS runner — so no xvfb or
# browser deps are installed.
#
# Node itself is NOT baked in: every job calls actions/setup-node with
# NODE_VERSION, exactly as on GitHub-hosted runners.
FROM myoung34/github-runner:ubuntu-noble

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
