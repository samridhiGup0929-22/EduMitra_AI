#!/usr/bin/env bash
# Runs at Render BUILD time. Downloads Piper + voices into this server folder
# (files inside the project folder survive into runtime; files outside do not).
set -euo pipefail
cd "$(dirname "$0")"

HF=https://huggingface.co/rhasspy/piper-voices/resolve/main

if [ ! -x piper-bin/piper/piper ]; then
  mkdir -p piper-bin
  curl -fsSL --retry 3 https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz \
    | tar -xz -C piper-bin
fi

mkdir -p voices
get() {
  [ -f "voices/$1.onnx" ] && [ -f "voices/$1.onnx.json" ] && return 0
  curl -fL --retry 3 -o "voices/$1.onnx"      "$HF/$2.onnx"
  curl -fL --retry 3 -o "voices/$1.onnx.json" "$HF/$2.onnx.json"
}
get hindi-default     hi/hi_IN/pratham/medium/hi_IN-pratham-medium
get hindi-alternate   hi/hi_IN/rohan/medium/hi_IN-rohan-medium
get english-default   en/en_US/lessac/medium/en_US-lessac-medium
get english-alternate en/en_US/amy/medium/en_US-amy-medium

echo "Piper ready:"; ls -la piper-bin/piper/piper voices