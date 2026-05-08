# Timer Video Generator

A desktop app for creating transparent-background timer/countdown videos with frame-accurate timing. Output is ProRes 4444 MOV with alpha channel, suitable for overlaying in video editors.

![Screenshot](screenshot.png)

## Download

Grab the latest Windows `.exe` from [Releases](https://github.com/j-wallhack/Timer-video-generator/releases). No installation required — just run it. FFmpeg is auto-downloaded on first use.

## Features

- **Count Up / Count Down** modes
- Configurable time range (min/max) and interval values in milliseconds
- Format templates: `{value}ms`, `{hh}:{mm}:{ss}.{fff}`, `{mm}:{ss}`, etc.
- 24 / 30 / 60 / 120 FPS
- Resolution presets (1080p, 720p, 4K, portrait, square) or custom
- System font selection with size, color, alpha, bold, italic
- Text stroke/outline
- Drag-to-position on canvas preview
- Frame-by-frame preview with playback
- Transparent background (ProRes 4444 with alpha)

## Development

### Requirements

- Python 3.8+
- FFmpeg (auto-downloaded on Windows, or install manually and add to PATH)

### Setup

```bash
pip install -r requirements.txt
python app.py
```

Open http://localhost:5000 in your browser.

### Build Standalone Executable

```bash
pip install pyinstaller
python build.py
```

Output goes to `dist/TimerVideoGenerator/`. Place custom fonts in the `fonts/` subfolder next to the exe.
