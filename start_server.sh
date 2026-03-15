#!/bin/bash
# start_server.sh - YouTube Finder 다운로드 서버 시작 스크립트

DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="$DIR/server_venv"

if [ ! -d "$VENV" ]; then
  echo "❌ 가상환경이 없습니다. 아래 명령어로 먼저 설치하세요:"
  echo "   python3 -m venv server_venv"
  echo "   source server_venv/bin/activate"
  echo "   pip install flask flask-cors yt-dlp"
  exit 1
fi

echo "🚀 YouTube Finder 다운로드 서버 시작 중..."
source "$VENV/bin/activate"
python3 "$DIR/server.py"
