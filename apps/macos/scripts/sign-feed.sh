#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${AUDIO_SPARKLE_PRIVATE_KEY:?Missing AUDIO_SPARKLE_PRIVATE_KEY}"
key=$AUDIO_SPARKLE_PRIVATE_KEY
unset AUDIO_SPARKLE_PRIVATE_KEY
tool="$(cat .build/sparkle-path)/bin/sign_update"
plist=dist/Audio.app/Contents/Info.plist
dmg=dist/Audio-arm64.dmg
version=$(plutil -extract CFBundleShortVersionString raw "$plist")
build=$(plutil -extract CFBundleVersion raw "$plist")
minimum=$(plutil -extract LSMinimumSystemVersion raw "$plist")
public=$(plutil -extract SUPublicEDKey raw "$plist")
[[ "$public" == "$(cat Resources/Sparkle.pub)" ]]
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$build" =~ ^[1-9][0-9]*$ ]]
[[ "$minimum" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]
[[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == ru.hellsoon.audio.mac ]]
sign() { printf '%s\n' "$key" | "$tool" --ed-key-file - "$@"; }
signature=$(sign -p "$dmg")
# Check the actual DMG against the pinned public key, independently of the supplied signing key.
node scripts/verify-dmg.mjs "$dmg" "$public" "$signature"
feed=dist/appcast.xml
cat > "$feed" <<XML
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Audio macOS</title>
    <sparkle:bundleIdentifier>ru.hellsoon.audio.mac</sparkle:bundleIdentifier>
    <item>
      <title>Audio $version</title>
      <sparkle:version>$build</sparkle:version>
      <sparkle:shortVersionString>$version</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>$minimum</sparkle:minimumSystemVersion>
      <enclosure url="https://github.com/hell-soon/audio-player/releases/download/macos-v$version/Audio-arm64.dmg" length="$(stat -f%z "$dmg")" type="application/octet-stream" sparkle:edSignature="$signature"/>
    </item>
  </channel>
</rss>
XML
sign "$feed"
sign --verify "$feed"
