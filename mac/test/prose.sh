#!/bin/zsh
# Checks how the window reads the text of agents. Leaves with an error when something is read wrongly.
set -e
cd "${0:A:h}/.."
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
swiftc -swift-version 5 App/Reading.swift test/prose.swift -parse-as-library -o "$dir/prose"
"$dir/prose"
