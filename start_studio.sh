#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "Starting HybridCut Studio on http://127.0.0.1:3777 ..."
node server.mjs
