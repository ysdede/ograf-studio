#!/usr/bin/env python3
"""Small, dependency-free output-quality evidence checks for OGraf authoring.

This reports measurable raster pixel density and decoded-video properties. It
does not inspect visual fidelity, alpha edges, color, or artistic quality.
"""

from __future__ import annotations

import argparse
from fractions import Fraction
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
from typing import Any

class InputError(ValueError):
    """An invalid request or media probe result."""

def _positive_int(name: str, value: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise InputError(f"{name} must be a positive integer")
    return value

def _positive_number(name: str, value: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InputError(f"{name} must be a positive finite number")
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise InputError(f"{name} must be a positive finite number")
    return number

def _clean_number(value: float) -> int | float:
    rounded = round(value)
    return int(rounded) if math.isclose(value, rounded, rel_tol=0, abs_tol=1e-9) else value

def raster_report(
    source_width: int,
    source_height: int,
    used_width: int,
    used_height: int,
    display_width: int,
    display_height: int,
    scale: float,
) -> dict[str, Any]:
    """Report source-pixel density for the used raster crop at final output size."""
    sw = _positive_int("source-width", source_width)
    sh = _positive_int("source-height", source_height)
    uw = _positive_int("used-width", used_width)
    uh = _positive_int("used-height", used_height)
    dw = _positive_int("display-width", display_width)
    dh = _positive_int("display-height", display_height)
    factor = _positive_number("scale", scale)
    if uw > sw or uh > sh:
        raise InputError("used raster dimensions cannot exceed source dimensions")

    final_width = dw * factor
    final_height = dh * factor
    density_x = uw / final_width
    density_y = uh / final_height
    density_min = min(density_x, density_y)
    return {
        "kind": "raster",
        "status": "adequate" if density_min >= 1 else "insufficient",
        "source_pixels": {"width": sw, "height": sh},
        "used_source_pixels": {"width": uw, "height": uh},
        "logical_display_pixels": {"width": dw, "height": dh},
        "final_display_pixels": {
            "width": _clean_number(final_width),
            "height": _clean_number(final_height),
            "scale": factor,
        },
        "density": {
            "x": density_x,
            "y": density_y,
            "minimum": density_min,
            "unit": "source pixels per final display pixel",
        },
        "visual_proof": False,
    }

def parse_fps(value: str) -> Fraction:
    """Parse an exact rational frame rate such as 30000/1001."""
    try:
        fps = Fraction(value)
    except (ValueError, ZeroDivisionError, TypeError) as exc:
        raise InputError("fps must be a positive rational such as 30000/1001") from exc
    if fps <= 0:
        raise InputError("fps must be a positive rational such as 30000/1001")
    return fps

def _probe_fraction(value: Any, field: str) -> Fraction:
    try:
        parsed = Fraction(str(value))
    except (ValueError, ZeroDivisionError, TypeError) as exc:
        raise InputError(f"ffprobe returned an invalid {field}: {value!r}") from exc
    if parsed <= 0:
        raise InputError(f"ffprobe returned a non-positive {field}: {value!r}")
    return parsed

def _probe_number(value: Any, field: str) -> float:
    try:
        parsed = float(value)
    except (ValueError, TypeError) as exc:
        raise InputError(f"ffprobe returned an invalid {field}: {value!r}") from exc
    if not math.isfinite(parsed) or parsed < 0:
        raise InputError(f"ffprobe returned an invalid {field}: {value!r}")
    return parsed

def validate_video_probe(
    probe: dict[str, Any],
    expected_width: int,
    expected_height: int,
    expected_fps: str,
    expected_frames: int,
    expected_seconds: float,
) -> dict[str, Any]:
    """Validate ffprobe JSON, including decoded frame count and duration."""
    width = _positive_int("width", expected_width)
    height = _positive_int("height", expected_height)
    frames = _positive_int("frames", expected_frames)
    seconds = _positive_number("seconds", expected_seconds)
    wanted_fps = parse_fps(expected_fps)
    expected_duration = Fraction(frames, 1) / wanted_fps
    expectation_tolerance = 1.0 / float(wanted_fps)
    if abs(seconds - float(expected_duration)) > expectation_tolerance + 1e-9:
        raise InputError(
            f"requested frames/fps imply {float(expected_duration):g}s; "
            f"--seconds {seconds:g} differs by more than one frame ({expectation_tolerance:.9g}s)"
        )

    streams = probe.get("streams")
    if not isinstance(streams, list) or not streams or not isinstance(streams[0], dict):
        raise InputError("ffprobe returned no video stream")
    stream = streams[0]
    mismatches: list[str] = []

    actual_width = stream.get("width")
    actual_height = stream.get("height")
    try:
        actual_width = int(actual_width)
        actual_height = int(actual_height)
    except (ValueError, TypeError):
        raise InputError("ffprobe returned invalid video dimensions") from None
    if actual_width != width:
        mismatches.append(f"width expected {width}, got {actual_width}")
    if actual_height != height:
        mismatches.append(f"height expected {height}, got {actual_height}")

    fps_field = "avg_frame_rate" if stream.get("avg_frame_rate") not in (None, "", "0/0", "N/A") else "r_frame_rate"
    actual_fps = _probe_fraction(stream.get(fps_field), fps_field)
    if actual_fps != wanted_fps:
        mismatches.append(f"fps expected {wanted_fps}, got {actual_fps} ({fps_field})")

    decoded_raw = stream.get("nb_read_frames")
    if decoded_raw in (None, "", "N/A"):
        raise InputError("ffprobe did not return nb_read_frames; decoded-frame validation is required")
    try:
        decoded_frames = int(decoded_raw)
    except (ValueError, TypeError):
        raise InputError(f"ffprobe returned invalid nb_read_frames: {decoded_raw!r}") from None
    if decoded_frames != frames:
        mismatches.append(f"decoded frames expected {frames}, got {decoded_frames}")

    raw_duration = stream.get("duration")
    duration_source = "stream.duration"
    if raw_duration in (None, "", "N/A"):
        raw_duration = (probe.get("format") or {}).get("duration")
        duration_source = "format.duration"
    actual_seconds = _probe_number(raw_duration, duration_source)
    tolerance = 1.0 / float(wanted_fps)
    duration_delta = abs(actual_seconds - seconds)
    if duration_delta > tolerance + 1e-9:
        mismatches.append(
            f"duration expected {seconds:g}s ± {tolerance:.9g}s, got {actual_seconds:g}s"
        )

    return {
        "kind": "video",
        "status": "failed" if mismatches else "pass",
        "expected": {
            "width": width,
            "height": height,
            "fps": str(wanted_fps),
            "decoded_frames": frames,
            "seconds": seconds,
        },
        "actual": {
            "width": actual_width,
            "height": actual_height,
            "fps": str(actual_fps),
            "fps_field": fps_field,
            "decoded_frames": decoded_frames,
            "seconds": actual_seconds,
            "duration_field": duration_source,
        },
        "duration_tolerance_seconds": tolerance,
        "errors": mismatches,
        "visual_proof": False,
    }

def probe_video(
    file_path: str,
    ffprobe_path: str,
    width: int,
    height: int,
    fps: str,
    frames: int,
    seconds: float,
) -> dict[str, Any]:
    """Run ffprobe with decoded-frame counting and validate its JSON result."""
    media = Path(file_path)
    probe_exe = Path(ffprobe_path)
    if not os.path.isabs(file_path):
        raise InputError("file must be an absolute path")
    if not os.path.isabs(ffprobe_path):
        raise InputError("ffprobe must be an absolute path")
    if not media.is_file():
        raise InputError(f"video file does not exist: {file_path}")
    if not probe_exe.is_file():
        raise InputError(f"ffprobe executable does not exist: {ffprobe_path}")

    command = [
        str(probe_exe),
        "-v", "error",
        "-threads", "2",
        "-count_frames",
        "-select_streams", "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,avg_frame_rate,nb_read_frames,duration:format=duration",
        "-of", "json",
        str(media),
    ]
    file_size, file_sha256 = _hash_file(media)
    try:
        completed = subprocess.run(command, capture_output=True, text=True, check=False, timeout=300)
    except subprocess.TimeoutExpired as exc:
        raise InputError("ffprobe exceeded the 300-second timeout") from exc
    except OSError as exc:
        raise InputError(f"could not run ffprobe: {exc}") from exc
    if completed.returncode != 0:
        detail = completed.stderr.strip() or f"exit code {completed.returncode}"
        raise InputError(f"ffprobe failed: {detail}")
    try:
        payload = json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        raise InputError(f"ffprobe returned invalid JSON: {exc}") from exc
    report = validate_video_probe(payload, width, height, fps, frames, seconds)
    report["file"] = str(media)
    report["file_size_bytes"] = file_size
    report["sha256"] = file_sha256
    report["ffprobe_command"] = command
    report["ffprobe_timeout_seconds"] = 300
    return report

def _hash_file(path: Path) -> tuple[int, str]:
    """Return byte size and SHA256 while reading the file in bounded chunks."""
    digest = hashlib.sha256()
    byte_count = 0
    try:
        with path.open("rb") as source:
            while chunk := source.read(1024 * 1024):
                digest.update(chunk)
                byte_count += len(chunk)
    except OSError as exc:
        raise InputError(f"could not read video for hashing: {exc}") from exc
    return byte_count, digest.hexdigest()

class JsonArgumentParser(argparse.ArgumentParser):
    def error(self, message: str) -> None:
        raise InputError(message)

def build_parser() -> argparse.ArgumentParser:
    parser = JsonArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    raster = commands.add_parser("raster", help="measure used raster density at final output size")
    for flag in ("source-width", "source-height", "used-width", "used-height", "display-width", "display-height"):
        raster.add_argument(f"--{flag}", type=int, required=True)
    raster.add_argument("--scale", type=float, required=True, help="output scale, such as device-pixel ratio 2")

    video = commands.add_parser("video", help="validate dimensions, rational fps, decoded frames and duration")
    video.add_argument("--file", required=True, help="absolute video path")
    video.add_argument("--ffprobe", required=True, help="absolute ffprobe executable path")
    video.add_argument("--width", type=int, required=True)
    video.add_argument("--height", type=int, required=True)
    video.add_argument("--fps", required=True, help="expected rational frame rate, e.g. 30000/1001")
    video.add_argument("--frames", type=int, required=True, help="expected decoded frame count")
    video.add_argument("--seconds", type=float, required=True, help="expected duration")
    return parser

def main(argv: list[str] | None = None) -> int:
    try:
        args = build_parser().parse_args(argv)
        if args.command == "raster":
            report = raster_report(
                args.source_width, args.source_height,
                args.used_width, args.used_height,
                args.display_width, args.display_height, args.scale,
            )
        else:
            report = probe_video(
                args.file, args.ffprobe, args.width, args.height,
                args.fps, args.frames, args.seconds,
            )
        print(json.dumps(report, indent=2, sort_keys=True))
        return 1 if report.get("status") in {"failed", "insufficient"} else 0
    except InputError as exc:
        print(json.dumps({"status": "failed", "errors": [str(exc)]}, indent=2))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
