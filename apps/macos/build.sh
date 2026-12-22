#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .build dist
stage=$(mktemp -d .build/app.XXXXXX)
out="$stage/Audio.app"
mkdir -p "$out/Contents/MacOS" "$out/Contents/Resources"
cp Resources/Info.plist "$out/Contents/Info.plist"
cp ../../LICENSE "$out/Contents/Resources/LICENSE"
cp Resources/MediaBridge.js "$out/Contents/Resources/MediaBridge.js"
if [[ -n "${AUDIO_VERSION:-}" && -n "${AUDIO_BUILD:-}" ]]; then
  [[ "$AUDIO_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$AUDIO_BUILD" =~ ^[1-9][0-9]*$ ]]
  plutil -replace CFBundleShortVersionString -string "$AUDIO_VERSION" "$out/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$AUDIO_BUILD" "$out/Contents/Info.plist"
fi
plist="$out/Contents/Info.plist"
flags=(-framework AppKit -framework WebKit -framework MediaPlayer)
if [[ -e Resources/Sparkle.pub ]]; then
  public=$(cat Resources/Sparkle.pub)
  [[ "$public" =~ ^[A-Za-z0-9+/]{43}=$ ]] || { echo "Invalid Sparkle.pub" >&2; exit 1; }
  sdk=$(scripts/sparkle.sh)
  echo "$sdk" > .build/sparkle-path
  mkdir -p "$out/Contents/Frameworks"
  ditto "$sdk/Sparkle.framework" "$out/Contents/Frameworks/Sparkle.framework"
  cp "$sdk/LICENSE" "$out/Contents/Resources/Sparkle-LICENSE"
  flags+=(-D AUDIO_SPARKLE -F "$sdk" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks)
  plutil -insert SUPublicEDKey -string "$public" "$plist"
  for field in SUVerifyUpdateBeforeExtraction SURequireSignedFeed SURequireFeedBundleIdentifier; do
    plutil -insert "$field" -bool YES "$plist"
  done
  for field in SUEnableAutomaticChecks SUAllowsAutomaticUpdates SUAllowsPackageUpdates SUAllowsKeyRotationBeforeExtraction; do
    plutil -insert "$field" -bool NO "$plist"
  done
  plutil -insert SUSignedFeedFailureExpirationInterval -integer 0 "$plist"
fi
plutil -lint "$plist"
swiftc -swift-version 5 -O -target "$(uname -m)-apple-macos14.0" -module-cache-path .build/module-cache Sources/*.swift "${flags[@]}" -o "$out/Contents/MacOS/Audio"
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
codesign --verify --deep --strict "$out"
if [[ -e dist/Audio.app ]]; then mv dist/Audio.app "$stage/previous.app"; fi
mv "$out" dist/Audio.app
echo "Built $PWD/dist/Audio.app"
