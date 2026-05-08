import os
import sys
import glob
import subprocess
import tempfile
import platform
import webbrowser
import zipfile
import threading
import urllib.request
from flask import Flask, render_template, jsonify, request, send_file
from PIL import Image, ImageDraw, ImageFont


def is_frozen():
    return getattr(sys, "frozen", False)


def get_app_dir():
    """Directory where the exe lives (or project root in dev)."""
    if is_frozen():
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def get_bundle_dir():
    """Directory where bundled resources (templates, static) are extracted."""
    if is_frozen():
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


APP_DIR = get_app_dir()
BUNDLE_DIR = get_bundle_dir()
LOCAL_FONT_DIR = os.path.join(APP_DIR, "fonts")
LIB_DIR = os.path.join(APP_DIR, "lib")
FFMPEG_PATH = None

app = Flask(
    __name__,
    template_folder=os.path.join(BUNDLE_DIR, "templates"),
    static_folder=os.path.join(BUNDLE_DIR, "static"),
)

FONT_DIRS = {
    "Windows": [
        os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "Windows", "Fonts"),
    ],
    "Darwin": [
        "/System/Library/Fonts",
        "/Library/Fonts",
        os.path.expanduser("~/Library/Fonts"),
    ],
    "Linux": [
        "/usr/share/fonts",
        "/usr/local/share/fonts",
        os.path.expanduser("~/.fonts"),
        os.path.expanduser("~/.local/share/fonts"),
    ],
}

FFMPEG_DOWNLOAD_URL = (
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/"
    "latest/ffmpeg-master-latest-win64-gpl.zip"
)


def find_ffmpeg():
    """Locate ffmpeg: check lib/ folder first, then system PATH."""
    local = os.path.join(LIB_DIR, "ffmpeg.exe")
    if os.path.isfile(local):
        return local
    try:
        subprocess.run(
            ["ffmpeg", "-version"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if platform.system() == "Windows" else 0,
        )
        return "ffmpeg"
    except FileNotFoundError:
        return None


def download_ffmpeg():
    """Download ffmpeg to lib/ folder."""
    os.makedirs(LIB_DIR, exist_ok=True)
    dest = os.path.join(LIB_DIR, "ffmpeg.exe")
    if os.path.isfile(dest):
        return dest

    print(f"Downloading FFmpeg from {FFMPEG_DOWNLOAD_URL}...")
    zip_path = os.path.join(LIB_DIR, "ffmpeg.zip")
    try:
        urllib.request.urlretrieve(FFMPEG_DOWNLOAD_URL, zip_path)

        with zipfile.ZipFile(zip_path, "r") as zf:
            for name in zf.namelist():
                if name.endswith("bin/ffmpeg.exe"):
                    with zf.open(name) as src, open(dest, "wb") as dst:
                        dst.write(src.read())
                    break

        if not os.path.isfile(dest):
            raise FileNotFoundError("ffmpeg.exe not found inside downloaded zip")

        print("FFmpeg downloaded successfully.")
        return dest
    finally:
        if os.path.exists(zip_path):
            os.unlink(zip_path)


def ensure_ffmpeg():
    """Make sure ffmpeg is available, downloading if needed."""
    global FFMPEG_PATH
    FFMPEG_PATH = find_ffmpeg()
    if FFMPEG_PATH:
        return
    if platform.system() == "Windows":
        try:
            FFMPEG_PATH = download_ffmpeg()
        except Exception as e:
            print(f"Failed to download FFmpeg: {e}")
            print("Please install FFmpeg manually and add it to PATH, "
                  "or place ffmpeg.exe in the lib/ folder.")


def get_ffmpeg_cmd():
    return FFMPEG_PATH or "ffmpeg"


def discover_fonts():
    system = platform.system()
    dirs = FONT_DIRS.get(system, FONT_DIRS["Linux"])

    local_fonts = {}
    if os.path.isdir(LOCAL_FONT_DIR):
        for ext in ("*.ttf", "*.otf", "*.TTF", "*.OTF"):
            for path in glob.glob(os.path.join(LOCAL_FONT_DIR, "**", ext), recursive=True):
                name = os.path.splitext(os.path.basename(path))[0]
                if name not in local_fonts:
                    local_fonts[name] = path

    system_fonts = {}
    for font_dir in dirs:
        if not os.path.isdir(font_dir):
            continue
        for ext in ("*.ttf", "*.otf", "*.TTF", "*.OTF"):
            for path in glob.glob(os.path.join(font_dir, "**", ext), recursive=True):
                name = os.path.splitext(os.path.basename(path))[0]
                if name not in system_fonts and name not in local_fonts:
                    system_fonts[name] = path

    sorted_local = sorted(local_fonts.items(), key=lambda x: x[0].lower())
    sorted_system = sorted(system_fonts.items(), key=lambda x: x[0].lower())
    return dict(sorted_local + sorted_system)


_font_cache = None


def get_fonts():
    global _font_cache
    if _font_cache is None:
        _font_cache = discover_fonts()
    return _font_cache


def format_time_value(time_ms, fmt):
    """Format a millisecond value using the user's format template."""
    negative = time_ms < 0
    total_ms = round(abs(time_ms))

    ms = total_ms % 1000
    total_seconds = total_ms // 1000
    s = total_seconds % 60
    total_minutes = total_seconds // 60
    m = total_minutes % 60
    h = total_minutes // 60

    result = fmt
    result = result.replace("{value}", str(total_ms))
    result = result.replace("{hh}", f"{h:02d}")
    result = result.replace("{h}", str(h))
    result = result.replace("{mm}", f"{m:02d}")
    result = result.replace("{m}", str(m))
    result = result.replace("{ss}", f"{s:02d}")
    result = result.replace("{s}", str(s))
    result = result.replace("{fff}", f"{ms:03d}")
    result = result.replace("{ff}", f"{ms // 10:02d}")
    result = result.replace("{f}", str(ms // 100))

    if negative:
        result = "-" + result
    return result


def compute_display_value(frame_index, fps, mode, start_ms, end_ms, interval_ms):
    """Compute the displayed time value for a given frame."""
    frame_time_ms = frame_index * (1000.0 / fps)

    if mode == "countup":
        current_ms = start_ms + frame_time_ms
        if end_ms is not None:
            current_ms = min(current_ms, end_ms)
    elif mode == "countdown":
        current_ms = end_ms - frame_time_ms
        if start_ms is not None:
            current_ms = max(current_ms, start_ms)
    else:
        current_ms = frame_time_ms

    if interval_ms and interval_ms > 0:
        if mode == "countdown":
            offset = end_ms - current_ms
            snapped_offset = (offset // interval_ms) * interval_ms
            current_ms = end_ms - snapped_offset
        else:
            offset = current_ms - start_ms
            snapped_offset = (offset // interval_ms) * interval_ms
            current_ms = start_ms + snapped_offset

    return current_ms


def generate_video(config):
    """Generate a ProRes 4444 MOV video with alpha from the given config."""
    width = config["width"]
    height = config["height"]
    fps = config["fps"]
    mode = config["mode"]
    start_ms = config["startMs"]
    end_ms = config.get("endMs")
    interval_ms = config.get("intervalMs", 0)
    fmt = config.get("format", "{value}ms")
    font_name = config.get("fontFamily", "Arial")
    font_size = config.get("fontSize", 48)
    font_color = config.get("fontColor", "#FFFFFF")
    font_bold = config.get("fontBold", False)
    font_italic = config.get("fontItalic", False)
    text_x = config.get("textX", width // 2)
    text_y = config.get("textY", height // 2)
    text_align = config.get("textAlign", "center")
    stroke_width = config.get("strokeWidth", 0)
    stroke_color = config.get("strokeColor", "#000000")

    duration_ms = config.get("durationMs")
    if duration_ms is None:
        if end_ms is not None:
            duration_ms = abs(end_ms - start_ms)
        else:
            duration_ms = 10000

    total_frames = max(1, int(duration_ms * fps / 1000))

    fonts = get_fonts()
    font_path = fonts.get(font_name)
    if not font_path:
        for name, path in fonts.items():
            if font_name.lower() in name.lower():
                font_path = path
                break
    if not font_path:
        font_path = fonts.get("Arial") or fonts.get("arial") or next(iter(fonts.values()), None)

    try:
        font = ImageFont.truetype(font_path, font_size) if font_path else ImageFont.load_default()
    except Exception:
        font = ImageFont.load_default()

    def parse_color(color_str):
        color_str = color_str.strip()
        if color_str.startswith("rgba("):
            parts = color_str[5:-1].split(",")
            return (int(parts[0]), int(parts[1]), int(parts[2]), int(float(parts[3]) * 255))
        if color_str.startswith("rgb("):
            parts = color_str[4:-1].split(",")
            return (int(parts[0]), int(parts[1]), int(parts[2]), 255)
        if color_str.startswith("#"):
            h = color_str[1:]
            if len(h) == 8:
                return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16))
            elif len(h) == 6:
                return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
            elif len(h) == 3:
                return (int(h[0]*2, 16), int(h[1]*2, 16), int(h[2]*2, 16), 255)
        return (255, 255, 255, 255)

    fill_color = parse_color(font_color)
    stroke_c = parse_color(stroke_color) if stroke_width > 0 else None

    output_file = tempfile.NamedTemporaryFile(suffix=".mov", delete=False)
    output_path = output_file.name
    output_file.close()

    popen_kwargs = {}
    if platform.system() == "Windows":
        popen_kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW

    ffmpeg_cmd = [
        get_ffmpeg_cmd(), "-y",
        "-f", "rawvideo",
        "-pix_fmt", "rgba",
        "-s", f"{width}x{height}",
        "-r", str(fps),
        "-i", "pipe:0",
        "-c:v", "prores_ks",
        "-profile:v", "4444",
        "-pix_fmt", "yuva444p10le",
        "-metadata", "title=Timer Video",
        output_path,
    ]

    stderr_file = tempfile.TemporaryFile()
    proc = subprocess.Popen(
        ffmpeg_cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=stderr_file,
        **popen_kwargs,
    )

    try:
        anchor_map = {"left": "la", "center": "ma", "right": "ra"}
        anchor = anchor_map.get(text_align, "ma")

        for frame_idx in range(total_frames):
            current_ms = compute_display_value(frame_idx, fps, mode, start_ms, end_ms, interval_ms)
            text = format_time_value(current_ms, fmt)

            img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            draw = ImageDraw.Draw(img)

            draw_kwargs = {
                "xy": (text_x, text_y),
                "text": text,
                "fill": fill_color,
                "font": font,
                "anchor": anchor,
            }
            if stroke_width > 0 and stroke_c:
                draw_kwargs["stroke_width"] = stroke_width
                draw_kwargs["stroke_fill"] = stroke_c

            draw.text(**draw_kwargs)
            proc.stdin.write(img.tobytes())

        proc.stdin.close()
        proc.wait(timeout=300)
    except Exception as e:
        proc.kill()
        stderr_file.close()
        if os.path.exists(output_path):
            os.unlink(output_path)
        raise e

    if proc.returncode != 0:
        stderr_file.seek(0)
        stderr_text = stderr_file.read().decode("utf-8", errors="replace")
        stderr_file.close()
        if os.path.exists(output_path):
            os.unlink(output_path)
        raise RuntimeError(f"FFmpeg failed (code {proc.returncode}): {stderr_text[-500:]}")

    stderr_file.close()

    return output_path


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/fonts")
def api_fonts():
    fonts = get_fonts()
    font_list = [{"name": name, "path": path} for name, path in fonts.items()]
    return jsonify(font_list)


@app.route("/api/font-file")
def api_font_file():
    font_name = request.args.get("name", "")
    fonts = get_fonts()
    font_path = fonts.get(font_name)
    if not font_path or not os.path.isfile(font_path):
        return "Font not found", 404
    mime = "font/ttf" if font_path.lower().endswith(".ttf") else "font/otf"
    return send_file(font_path, mimetype=mime)


@app.route("/api/generate", methods=["POST"])
def api_generate():
    config = request.get_json()
    if not config:
        return jsonify({"error": "No config provided"}), 400

    required = ["width", "height", "fps", "mode", "startMs"]
    for field in required:
        if field not in config:
            return jsonify({"error": f"Missing field: {field}"}), 400

    try:
        output_path = generate_video(config)
        response = send_file(
            output_path,
            mimetype="video/quicktime",
            as_attachment=True,
            download_name="timer_video.mov",
        )

        @response.call_on_close
        def cleanup():
            try:
                os.unlink(output_path)
            except OSError:
                pass

        return response
    except Exception as e:
        return jsonify({"error": str(e)}), 500


def open_browser(port):
    webbrowser.open(f"http://127.0.0.1:{port}")


if __name__ == "__main__":
    os.makedirs(LOCAL_FONT_DIR, exist_ok=True)
    ensure_ffmpeg()

    port = 5000
    is_dev = not is_frozen()

    if not is_dev:
        threading.Timer(1.5, open_browser, args=[port]).start()

    app.run(host="127.0.0.1", port=port, debug=is_dev)
