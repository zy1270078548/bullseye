#!/bin/bash
# Run on macOS with Xcode command line tools. No game or npm dependencies.
set -euo pipefail
cd "$(dirname "$0")"
out="$PWD/../../public/bgm"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
swiftc -O -target "$(uname -m)-apple-macosx13.0" main.swift menu.swift normal.swift boss.swift -o "$work/render"
if [ "$#" -eq 0 ]; then set -- menu normal boss; fi
mkdir -p "$out"
cd "$work"
./render "$@"
for track in "$@"; do
  afconvert -f m4af -d aac -b 96000 -s 0 -q 127 "$track.wav" "$track.m4a"
  mv "$track.m4a" "$out/$track.m4a"
done
