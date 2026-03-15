#!/usr/bin/env python3
"""
server.py - Local video download server for YouTube Finder
Supports: YouTube, Instagram, TikTok, Xiaohongshu (Red), and more via yt-dlp
Run: source server_venv/bin/activate && python3 server.py
Access: http://localhost:8765
"""

import os
import re
import threading
import tempfile
import json
from pathlib import Path
from flask import Flask, request, jsonify, send_file, after_this_request
from flask_cors import CORS
import yt_dlp

app = Flask(__name__)
CORS(app, origins=["*"])

DOWNLOAD_DIR = str(Path.home() / "Downloads" / "YouTubeFinder")
os.makedirs(DOWNLOAD_DIR, exist_ok=True)


# ── Platform detection ──────────────────────────────────────────────────────

PLATFORM_PATTERNS = {
    "youtube":      r"(?:youtube\.com|youtu\.be)",
    "instagram":    r"instagram\.com",
    "tiktok":       r"(?:tiktok\.com|vm\.tiktok\.com)",
    "xiaohongshu":  r"(?:xiaohongshu\.com|xhslink\.com|xhs\.link)",
    "twitter":      r"(?:twitter\.com|x\.com)",
    "facebook":     r"facebook\.com",
}

def detect_platform(url: str) -> str:
    for platform, pattern in PLATFORM_PATTERNS.items():
        if re.search(pattern, url, re.I):
            return platform
    return "unknown"


# ── yt-dlp helpers ──────────────────────────────────────────────────────────

def make_ydl_opts(extra: dict = None) -> dict:
    opts = {
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": False,
        "cookiefile": None,
    }
    if extra:
        opts.update(extra)
    return opts


def get_video_info(url: str) -> dict:
    """Fetch video metadata without downloading."""
    opts = make_ydl_opts({
        "skip_download": True,
        "extract_flat": False,
    })
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
        return {
            "title":     info.get("title", "Unknown"),
            "uploader":  info.get("uploader", info.get("channel", "Unknown")),
            "duration":  info.get("duration"),
            "thumbnail": info.get("thumbnail"),
            "platform":  detect_platform(url),
            "formats":   _extract_formats(info),
        }


def _extract_formats(info: dict) -> list:
    """Return simplified list of available formats."""
    formats = info.get("formats", [])
    result = []
    seen = set()

    for f in formats:
        ext = f.get("ext", "")
        height = f.get("height")
        if not height:
            continue
        label = f"{height}p"
        if label not in seen and ext in ("mp4", "webm"):
            seen.add(label)
            result.append({
                "format_id": f.get("format_id"),
                "label": label,
                "ext": ext,
                "filesize": f.get("filesize"),
            })

    result.sort(key=lambda x: int(x["label"].replace("p", "")), reverse=True)

    # Always include audio-only
    result.append({"format_id": "bestaudio/best", "label": "오디오만 (MP3)", "ext": "mp3"})
    return result if result else [
        {"format_id": "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best", "label": "최고 화질", "ext": "mp4"},
        {"format_id": "bestaudio/best", "label": "오디오만 (MP3)", "ext": "mp3"},
    ]


def download_video(url: str, format_id: str = None) -> tuple[str, str]:
    """Download video to DOWNLOAD_DIR, return (filepath, filename)."""
    is_audio = format_id and "audio" in format_id.lower()

    outtmpl = os.path.join(DOWNLOAD_DIR, "%(title).80s.%(ext)s")

    if is_audio:
        opts = make_ydl_opts({
            "format": "bestaudio/best",
            "outtmpl": outtmpl,
            "postprocessors": [{
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "192",
            }],
        })
    else:
        fmt = format_id or "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best[ext=webm]/best"
        opts = make_ydl_opts({
            "format": fmt,
            "outtmpl": outtmpl,
            "merge_output_format": "mp4",
        })

    downloaded = []

    class FilenameHook:
        def __init__(self):
            self.path = None
        def hook(self, d):
            if d["status"] == "finished":
                self.path = d["filename"]

    hook = FilenameHook()
    opts["progress_hooks"] = [hook.hook]

    with yt_dlp.YoutubeDL(opts) as ydl:
        ydl.download([url])

    # Find the most recently modified file in DOWNLOAD_DIR (fallback)
    if hook.path and os.path.exists(hook.path):
        filepath = hook.path
    else:
        files = sorted(
            Path(DOWNLOAD_DIR).iterdir(),
            key=lambda f: f.stat().st_mtime, reverse=True
        )
        filepath = str(files[0]) if files else None

    if not filepath or not os.path.exists(filepath):
        raise FileNotFoundError("다운로드된 파일을 찾을 수 없습니다.")

    return filepath, os.path.basename(filepath)


# ── API Routes ───────────────────────────────────────────────────────────────

@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "message": "YouTube Finder 다운로드 서버 실행 중 ✓"})


@app.route("/api/info", methods=["POST"])
def info():
    data = request.get_json()
    url = (data or {}).get("url", "").strip()
    if not url:
        return jsonify({"error": "URL을 입력해주세요."}), 400

    platform = detect_platform(url)
    if platform == "unknown":
        return jsonify({"error": "지원하지 않는 링크입니다. YouTube, 인스타, 틱톡, 샤오홍슈 링크를 입력하세요."}), 400

    try:
        info = get_video_info(url)
        return jsonify(info)
    except Exception as e:
        return jsonify({"error": f"영상 정보를 가져오지 못했습니다: {str(e)}"}), 500


@app.route("/api/download", methods=["POST"])
def download():
    data = request.get_json()
    url       = (data or {}).get("url", "").strip()
    format_id = (data or {}).get("format_id", None)

    if not url:
        return jsonify({"error": "URL을 입력해주세요."}), 400

    try:
        filepath, filename = download_video(url, format_id)
        return send_file(
            filepath,
            as_attachment=True,
            download_name=filename,
        )
    except Exception as e:
        return jsonify({"error": f"다운로드 실패: {str(e)}"}), 500


# ── Main ─────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    print("=" * 55)
    print(" YouTube Finder - 영상 다운로드 서버")
    print(" 주소: http://localhost:8765")
    print(f" 저장 위치: {DOWNLOAD_DIR}")
    print(" 종료: Ctrl+C")
    print("=" * 55)
    app.run(host="0.0.0.0", port=8765, debug=False)
