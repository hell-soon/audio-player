#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=2.11.0
sha=34940e60a4f8a0b1c3bcbb8a6ecc15a0708b55d0b667e9a3bfc732df354bb89e
mkdir -p .build
archive=.build/Sparkle-$version.tar.xz
if [[ ! -f "$archive" ]]; then
  tmp=$(mktemp .build/sparkle.XXXXXX)
  curl -qfsSL --proto '=https' --max-time 120 -o "$tmp" "https://github.com/sparkle-project/Sparkle/releases/download/$version/Sparkle-$version.tar.xz"
  echo "$sha  $tmp" | shasum -a 256 -c - >&2
  mv "$tmp" "$archive"
fi
echo "$sha  $archive" | shasum -a 256 -c - >&2
dir=$(mktemp -d .build/sdk.XXXXXX)
tar -xf "$archive" -C "$dir" Sparkle.framework bin LICENSE
codesign --verify --deep --strict "$dir/Sparkle.framework"
echo "$dir"
