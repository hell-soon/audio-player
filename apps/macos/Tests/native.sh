#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
swiftc -swift-version 5 -target arm64-apple-macos14.0 -module-cache-path .build/module-cache \
  -D AUDIO_FIXTURE Sources/{NavigationPolicy,MediaBridge,MiniPlayer,ReleasePolicy}.swift Tests/Native.swift \
  -framework AppKit -framework WebKit -framework MediaPlayer -o .build/native-tests
.build/native-tests
