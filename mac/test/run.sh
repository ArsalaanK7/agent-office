#!/bin/zsh
# Holds the seating and layout against recorded pictures of made-up crews. Takes about a minute.
# After a change that is meant to move things, look at the app and record them anew: run.sh --record
set -e
cd "${0:A:h}/../.."
dir=$(mktemp -d); trap 'rm -rf $dir' EXIT
gunzip -c mac/test/cases.json.gz > $dir/cases.json
swiftc -swift-version 5 -O -wmo -parse-as-library -target arm64-apple-macos14.0 mac/App/{Models,Logic,Theme,Seats,Layout}.swift mac/test/check.swift -o $dir/check
if [[ "$1" == --record ]]; then
  $dir/check $dir/cases.json web $dir/new.json
  gzip -9nc $dir/new.json > mac/test/cases.json.gz
else
  $dir/check $dir/cases.json web
fi
