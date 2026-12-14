#!/usr/bin/env bash
# Install the video editing toolkit on macOS.
# Usage: bash scripts/video-tools/install-mac.sh
# Safe to re-run: every step skips what is already installed.
set -uo pipefail

TOOLS_DIR="$HOME/video-tools"
VENV="$TOOLS_DIR/.venv"
FAILED=()

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$1"; }
fail() { printf '\033[1;31m  ! %s\033[0m\n' "$1"; FAILED+=("$1"); }

# --- Homebrew ---------------------------------------------------------------
step "Homebrew"
if ! command -v brew >/dev/null 2>&1; then
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  # Apple Silicon installs to /opt/homebrew, Intel to /usr/local
  [ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
  [ -x /usr/local/bin/brew ] && eval "$(/usr/local/bin/brew shellenv)"
fi
command -v brew >/dev/null 2>&1 || { echo "Homebrew install failed; stopping."; exit 1; }

# --- CLI tools: FFmpeg, yt-dlp, Python, Node (22+ for HyperFrames), uv ------
step "FFmpeg, yt-dlp, Python 3.12, Node.js, uv"
for f in ffmpeg yt-dlp python@3.12 node uv; do
  brew list "$f" >/dev/null 2>&1 || brew install "$f" || fail "brew install $f"
done

# --- Desktop apps: Blender, Vrew ---------------------------------------------
step "Blender"
brew list --cask blender >/dev/null 2>&1 || brew install --cask blender || fail "Blender (download: https://www.blender.org/download/)"

step "Vrew"
if [ -d "/Applications/Vrew.app" ]; then
  echo "  Vrew already installed"
elif ! brew install --cask vrew 2>/dev/null; then
  fail "Vrew is not on Homebrew: download it from https://vrew.ai/ko/"
fi

# --- Python tools in one virtualenv: Whisper, silero VAD, PIL, OpenCV, Playwright
step "Python venv at $VENV"
mkdir -p "$TOOLS_DIR"
PY="$(brew --prefix python@3.12)/bin/python3.12"
[ -x "$VENV/bin/python" ] || "$PY" -m venv "$VENV"
"$VENV/bin/python" -m pip install --upgrade pip

step "Whisper, silero VAD, Pillow, OpenCV, Playwright"
"$VENV/bin/pip" install --upgrade openai-whisper silero-vad pillow opencv-python playwright \
  || fail "pip install (whisper / silero-vad / pillow / opencv / playwright)"
"$VENV/bin/python" -m playwright install chromium || fail "playwright install chromium"

# --- earshot (from GitHub; the PyPI name 'earshot' is a different project) ---
step "earshot"
uv tool install --force "earshot[mcp] @ git+https://github.com/Leonxlnx/earshot" || fail "earshot"
uv tool update-shell >/dev/null 2>&1 || true

# --- HyperFrames CLI ---------------------------------------------------------
step "HyperFrames"
npm install -g hyperframes || fail "npm install -g hyperframes"

# --- Remotion: installed per project, nothing global to install --------------
step "Remotion"
echo "  Remotion is added per project: run 'npx create-video@latest' in a new folder."

# --- Summary -----------------------------------------------------------------
step "Check"
check() { if eval "$2" >/dev/null 2>&1; then echo "  OK   $1"; else echo "  FAIL $1"; fi; }
check "FFmpeg"      "ffmpeg -version"
check "yt-dlp"      "yt-dlp --version"
check "Whisper"     "$VENV/bin/whisper --help"
check "silero VAD"  "$VENV/bin/python -c 'import silero_vad'"
check "Python PIL"  "$VENV/bin/python -c 'import PIL'"
check "OpenCV"      "$VENV/bin/python -c 'import cv2'"
check "Playwright"  "$VENV/bin/python -m playwright --version"
check "earshot"     "$HOME/.local/bin/earshot --help || earshot --help"
check "HyperFrames" "hyperframes --help"
check "Node.js"     "node --version"
check "Blender"     "test -d /Applications/Blender.app"
check "Vrew"        "test -d /Applications/Vrew.app"

cat <<EOF

Python tools live in $VENV. To use them in a terminal:
  source $VENV/bin/activate
Open a new terminal so the PATH for earshot is picked up.
EOF

if [ ${#FAILED[@]} -gt 0 ]; then
  printf '\nNeeds attention:\n'; printf '  - %s\n' "${FAILED[@]}"
  exit 1
fi
