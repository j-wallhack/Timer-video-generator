"""
Build script for Timer Video Generator.
Creates a standalone .exe using PyInstaller.

Usage:
    pip install pyinstaller
    python build.py
"""

import PyInstaller.__main__
import os
import shutil

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_DIR = os.path.join(PROJECT_DIR, "dist")
OUTPUT_DIR = os.path.join(DIST_DIR, "TimerVideoGenerator")


def build():
    PyInstaller.__main__.run([
        os.path.join(PROJECT_DIR, "app.py"),
        "--onefile",
        "--name", "TimerVideoGenerator",
        "--add-data", f"{os.path.join(PROJECT_DIR, 'templates')};templates",
        "--add-data", f"{os.path.join(PROJECT_DIR, 'static')};static",
        "--hidden-import", "PIL._tkinter_finder",
        "--noconfirm",
        "--clean",
        "--distpath", DIST_DIR,
    ])

    exe_src = os.path.join(DIST_DIR, "TimerVideoGenerator.exe")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    exe_dst = os.path.join(OUTPUT_DIR, "TimerVideoGenerator.exe")
    if os.path.exists(exe_dst):
        os.remove(exe_dst)
    shutil.move(exe_src, exe_dst)

    fonts_dir = os.path.join(OUTPUT_DIR, "fonts")
    os.makedirs(fonts_dir, exist_ok=True)

    src_fonts = os.path.join(PROJECT_DIR, "fonts")
    if os.path.isdir(src_fonts):
        for f in os.listdir(src_fonts):
            src = os.path.join(src_fonts, f)
            dst = os.path.join(fonts_dir, f)
            if os.path.isfile(src) and not os.path.exists(dst):
                shutil.copy2(src, dst)

    lib_dir = os.path.join(OUTPUT_DIR, "lib")
    os.makedirs(lib_dir, exist_ok=True)

    print()
    print(f"Build complete! Output: {OUTPUT_DIR}")
    print(f"  TimerVideoGenerator.exe")
    print(f"  fonts/   <- place your .ttf/.otf files here")
    print(f"  lib/     <- ffmpeg.exe will be auto-downloaded on first run")


if __name__ == "__main__":
    build()
