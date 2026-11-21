"""Render a recorded evidence walkthrough from the synthetic rehearsal manifest."""

import argparse
import subprocess
import tempfile
import textwrap
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]


def render(output):
    import json

    scenarios = json.loads(
        (
            ROOT / "backend/tests/integration/scenarios/demo-rehearsal-1.0.0.json"
        ).read_text()
    )["scenarios"]
    font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    heading = ImageFont.truetype(font_path, 38)
    text = ImageFont.truetype(font_path, 26)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        for index, scenario in enumerate(scenarios):
            frame = Image.new("RGB", (1280, 720), "#f4f7f5")
            draw = ImageDraw.Draw(frame)
            draw.text(
                (70, 50),
                "accesslyn. · Exam evidence walkthrough",
                font=heading,
                fill="#087c71",
            )
            draw.text(
                (70, 125),
                scenario["id"] + " · " + scenario["title"],
                font=heading,
                fill="#173438",
            )
            y = 220
            for label, value in (
                ("Expected", scenario["expected"]),
                ("Recorded automated result", scenario["actual"]),
            ):
                draw.text((70, y), label, font=text, fill="#087c71")
                y += 44
                for line in textwrap.wrap(value, width=72):
                    draw.text((70, y), line, font=text, fill="#173438")
                    y += 40
                y += 28
            draw.text(
                (70, 610),
                "Isolated fixtures · Owner walkthrough pending",
                font=text,
                fill="#795b05",
            )
            draw.text(
                (70, 660),
                f"{index + 1} / 18 · demo-rehearsal-1.0.0",
                font=text,
                fill="#173438",
            )
            frame.save(Path(folder) / f"{index:02d}.png")
        subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-y",
                "-framerate",
                "1/6",
                "-i",
                str(Path(folder) / "%02d.png"),
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-r",
                "12",
                "-movflags",
                "+faststart",
                str(output),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    render(args.output)
