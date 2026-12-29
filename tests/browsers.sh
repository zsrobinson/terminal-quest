#!/bin/bash
# Runs the tests in Firefox and WebKit (Safari's engine) too, using Playwright's own image. Needs Docker.
cd "$(dirname "$0")/.."
docker run --rm --ipc=host --network "${NET:-none}" -v "$PWD:/app" -v "${DRIVER:?folder holding node_modules/playwright}:/tq" -w /app mcr.microsoft.com/playwright:v1.63.0-noble \
  bash -c 'export NODE_PATH=$(npm root -g):/tq/node_modules; node tests/run.mjs "$@"' _ "${@:-chromium firefox webkit}"
