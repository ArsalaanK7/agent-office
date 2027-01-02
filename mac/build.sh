#!/bin/zsh
# Makes "dist/Agent Office.app" and "dist/Agent Office.zip". Needs Apple's command line tools and Node 24.
set -e
cd "${0:A:h}/.."
version="$(sed -n 's/.*"version": "\(.*\)".*/\1/p' package.json)"
node="${NODE:-$(node -p process.execPath)}"
[[ "$("$node" -p 'process.versions.node.split(".")[0]')" == 24 && "$(lipo -archs "$node")" == arm64 ]] || { echo "Node 24 for Apple silicon is needed to build. Set NODE to its path."; exit 1; }
# A Node that borrows libraries from this Mac would not start on another one.
if otool -L "$node" | tail -n +2 | grep -vqE '^\s+(/usr/lib|/System)/'; then echo "This Node depends on other files on this Mac. Use the one from nodejs.org."; exit 1; fi

app="dist/Agent Office.app"
rm -rf dist
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Agent Office</string>
<key>CFBundleDisplayName</key><string>Agent Office</string>
<key>CFBundleIdentifier</key><string>local.agent-office</string>
<key>CFBundleExecutable</key><string>Agent Office</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
<key>NSAppleEventsUsageDescription</key><string>Agent Office opens an agent's chat in iTerm or Terminal when you ask it to. If you choose so in Settings, Tools, it also has Amphetamine keep this Mac awake.</string>
<key>NSMicrophoneUsageDescription</key><string>Agent Office listens only while you speak a task to the front desk.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Agent Office turns what you say to the front desk into the task of a new agent.</string>
<key>NSDesktopFolderUsageDescription</key><string>Agents you start in a folder on your Desktop need to work there.</string>
<key>NSDocumentsFolderUsageDescription</key><string>Agents you start in a folder in Documents need to work there.</string>
<key>NSDownloadsFolderUsageDescription</key><string>Agents you start in a folder in Downloads need to work there.</string>
<key>NSRemovableVolumesUsageDescription</key><string>Agents you start in a folder on this disk need to work there.</string>
<key>NSNetworkVolumesUsageDescription</key><string>Agents you start in a folder on this server need to work there.</string>
</dict></plist>
PLIST

swiftc -swift-version 5 -O -wmo -gnone -target arm64-apple-macos14.0 -file-prefix-map "$PWD=." mac/App/*.swift -o "$app/Contents/MacOS/Agent Office"
strip -x "$app/Contents/MacOS/Agent Office"
cp "$node" "$app/Contents/MacOS/node"
clang -O2 -target arm64-apple-macos14.0 mac/pty.c -o "$app/Contents/MacOS/pty" # the terminal's helper
strip -x "$app/Contents/MacOS/pty"
cp package.json "$app/Contents/Resources/"
rsync -a --exclude test --exclude pretend server "$app/Contents/Resources/"
rsync -a web "$app/Contents/Resources/"

if [[ -f mac/icon.png ]]; then
  icons="$(mktemp -d)/icon.iconset"
  mkdir "$icons"
  for s in 16 32 128 256 512; do
    sips -z $s $s mac/icon.png --out "$icons/icon_${s}x$s.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) mac/icon.png --out "$icons/icon_${s}x$s@2x.png" >/dev/null
  done
  iconutil -c icns "$icons" -o "$app/Contents/Resources/icon.icns"
  rm -rf "${icons:h}"
else
  echo "mac/icon.png is missing, so the app gets the plain system icon."
fi

xattr -cr "$app"
# Node keeps the signature of the people who made it. The rest has no paid Apple signature, so it is signed "ad hoc".
codesign --verify "$app/Contents/MacOS/node"
codesign --force --sign - "$app/Contents/MacOS/pty"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"

# Nothing about this Mac or its user may travel along.
if grep -rlaF -e "$HOME" -e "/Users/$USER" "$app"; then echo "The files above mention this Mac. Not packing them."; exit 1; fi
ditto -c -k --norsrc --noextattr --keepParent "$app" "dist/Agent Office.zip"
du -sh "$app" "dist/Agent Office.zip"
