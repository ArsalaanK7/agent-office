#!/bin/zsh
# A quick build for checking the window: dev.sh <folder> makes "<folder>/Agent Office Dev.app" with DEV on (see App/Dev.swift).
# It uses this folder's engine and themes in place, and its own name, so the installed app is not touched.
set -e
cd "${0:A:h}/.."
app="${1:?Say where to put it}/Agent Office Dev.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
ln -sfn "$PWD/server" "$app/Resources/server"; ln -sfn "$PWD/web" "$app/Resources/web"; ln -sfn "${NODE:-$(node -p process.execPath)}" "$app/MacOS/node"
[[ -x "$app/MacOS/pty" ]] || clang -O2 mac/pty.c -o "$app/MacOS/pty"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleName</key><string>Agent Office Dev</string><key>CFBundleIdentifier</key><string>local.agent-office.dev</string><key>CFBundleExecutable</key><string>Agent Office Dev</string><key>CFBundlePackageType</key><string>APPL</string><key>NSHighResolutionCapable</key><true/><key>NSMicrophoneUsageDescription</key><string>Agent Office listens only while you speak a task to the front desk.</string><key>NSSpeechRecognitionUsageDescription</key><string>Agent Office turns what you say to the front desk into the task of a new agent.</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>
PLIST
swiftc -swift-version 5 -Onone -DDEV -target arm64-apple-macos14.0 mac/App/*.swift -o "$app/MacOS/Agent Office Dev"
