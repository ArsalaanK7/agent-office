#!/bin/zsh
# Holds the Swift seating and layout against web/logic.js and web/layout.js on made-up crews. Takes about a minute.
set -e
cd "${0:A:h}/../.."
dir=$(mktemp -d); trap 'rm -rf $dir' EXIT
node mac/test/layout.mjs $dir/cases.json & js=$!
swiftc -swift-version 5 -O -wmo -parse-as-library -target arm64-apple-macos14.0 mac/App/{Models,Logic,Theme,Seats,Layout}.swift mac/test/check.swift -o $dir/check
wait $js
$dir/check $dir/cases.json web
