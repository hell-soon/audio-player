#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .build dist
out=dist/Audio.app
mkdir -p "$out/Contents/MacOS" "$out/Contents/Resources"
cp Resources/Info.plist "$out/Contents/Info.plist"
cp ../../LICENSE "$out/Contents/Resources/LICENSE"
cp Resources/MediaBridge.js "$out/Contents/Resources/MediaBridge.js"
if [[ -n "${AUDIO_VERSION:-}" && -n "${AUDIO_BUILD:-}" ]]; then
  [[ "$AUDIO_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$AUDIO_BUILD" =~ ^[1-9][0-9]*$ ]]
  plutil -replace CFBundleShortVersionString -string "$AUDIO_VERSION" "$out/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$AUDIO_BUILD" "$out/Contents/Info.plist"
fi
plutil -lint "$out/Contents/Info.plist"
swiftc -swift-version 5 -O -target "$(uname -m)-apple-macos14.0" -module-cache-path .build/module-cache Sources/*.swift -framework AppKit -framework WebKit -framework MediaPlayer -o "$out/Contents/MacOS/Audio"
iconset=.build/AppIcon.iconset
mkdir -p "$iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" Resources/AppIcon.png --out "$iconset/icon_${size}x${size}.png" >/dev/null
  double=$(( size * 2 ))
  sips -z "$double" "$double" Resources/AppIcon.png --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$out/Contents/Resources/AppIcon.icns"
codesign --force --sign - "$out"
codesign --verify --strict --verbose=2 "$out"
echo "Built $PWD/$out"
