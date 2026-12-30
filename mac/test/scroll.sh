#!/bin/zsh
# Checks that the chat can be scrolled away from its end in small steps.
set -e
cd "${0:A:h}/.."
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
cp test/scroll.swift "$dir/main.swift"
swiftc -swift-version 5 App/LongList.swift "$dir/main.swift" -o "$dir/scroll"
"$dir/scroll"
