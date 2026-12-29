#!/bin/zsh
# Double-click this to start Agent Office. Close its window to stop it.
cd "${0:A:h}" || exit 1

good() { [[ -x "$1" ]] && [[ "$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null)" -ge 24 ]] }

for node in "$("${SHELL:-/bin/zsh}" -ilc 'command -v node' 2>/dev/null | tail -1)" \
  ~/.nvm/versions/node/v*/bin/node(NnOn) /opt/homebrew/bin/node /usr/local/bin/node ~/.volta/bin/node; do
  good "$node" && exec "$node" server/index.js
done

echo "Agent Office needs Node 24 or newer, and this Mac does not have it yet."
echo "Get it from https://nodejs.org, install it, then double-click this file again."
read -k 1 "?Press any key to close."
