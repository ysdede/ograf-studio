import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from output_quality import InputError, probe_video, raster_report, validate_video_probe

def probe(*, width=1920, height=1080, fps="25/1", frames="2000", duration="80.0"):
    return {
        "streams": [{
            "width": width,
            "height": height,
            "r_frame_rate": fps,
            "avg_frame_rate": fps,
            "nb_read_frames": frames,
            "duration": duration,
        }],
        "format": {"duration": duration},
    }

class RasterDensityTests(unittest.TestCase):
    def test_density_uses_used_crop_and_reports_anisotropy(self):
        result = raster_report(4000, 2000, 1800, 900, 1000, 500, 2)
        self.assertEqual(result["status"], "insufficient")
        self.assertEqual(result["final_display_pixels"]["width"], 2000)
        self.assertEqual(result["final_display_pixels"]["height"], 1000)
        self.assertAlmostEqual(result["density"]["x"], 0.9)
        self.assertAlmostEqual(result["density"]["y"], 0.9)
        self.assertFalse(result["visual_proof"])

    def test_nonuniform_density_is_reported_per_axis(self):
        result = raster_report(3000, 2000, 3000, 400, 1000, 500, 1)
        self.assertEqual(result["status"], "insufficient")
        self.assertEqual(result["density"]["x"], 3)
        self.assertEqual(result["density"]["y"], 0.8)

    def test_exact_dpr2_density_is_adequate(self):
        result = raster_report(3840, 2160, 3840, 2160, 1920, 1080, 2)
        self.assertEqual(result["status"], "adequate")
        self.assertEqual(result["density"]["minimum"], 1)

    def test_used_crop_cannot_exceed_source(self):
        with self.assertRaisesRegex(InputError, "cannot exceed"):
            raster_report(100, 100, 101, 80, 100, 100, 1)

    def test_zero_density_inputs_are_rejected(self):
        with self.assertRaises(InputError):
            raster_report(100, 100, 100, 100, 0, 100, 1)

class VideoValidationTests(unittest.TestCase):
    def test_rational_fps_and_one_frame_duration_tolerance_pass(self):
        result = validate_video_probe(
            probe(fps="30000/1001", frames="1800", duration="60.06"),
            1920, 1080, "30000/1001", 1800, 60.06,
        )
        self.assertEqual(result["status"], "pass")
        self.assertEqual(result["actual"]["fps"], "30000/1001")

    def test_requested_duration_within_one_frame_of_frames_over_fps_passes(self):
        result = validate_video_probe(
            probe(fps="25/1", frames="2000", duration="79.96"),
            1920, 1080, "25/1", 2000, 79.96,
        )
        self.assertEqual(result["status"], "pass")

    def test_impossible_requested_frames_fps_seconds_is_rejected(self):
        with self.assertRaisesRegex(InputError, "frames/fps imply"):
            validate_video_probe(
                probe(), 1920, 1080, "25/1", 2000, 79.95,
            )

    def test_fps_mismatch_fails(self):
        result = validate_video_probe(probe(fps="24/1"), 1920, 1080, "25/1", 2000, 80)
        self.assertEqual(result["status"], "failed")
        self.assertTrue(any("fps expected" in error for error in result["errors"]))

    def test_decoded_frame_count_mismatch_fails(self):
        result = validate_video_probe(probe(frames="1999"), 1920, 1080, "25/1", 2000, 80)
        self.assertEqual(result["status"], "failed")
        self.assertTrue(any("decoded frames expected" in error for error in result["errors"]))

    def test_duration_beyond_one_frame_fails(self):
        result = validate_video_probe(probe(duration="80.041"), 1920, 1080, "25/1", 2000, 80)
        self.assertEqual(result["status"], "failed")
        self.assertTrue(any("duration expected" in error for error in result["errors"]))

    def test_invalid_rational_rate_is_rejected(self):
        with self.assertRaisesRegex(InputError, "invalid r_frame_rate"):
            validate_video_probe(probe(fps="0/0"), 1920, 1080, "25/1", 2000, 80)

    def test_missing_decoded_count_is_rejected(self):
        payload = probe()
        del payload["streams"][0]["nb_read_frames"]
        with self.assertRaisesRegex(InputError, "nb_read_frames"):
            validate_video_probe(payload, 1920, 1080, "25/1", 2000, 80)

    def test_probe_report_includes_streamed_hash_size_exact_command_and_timeout(self):
        payload = json.dumps(probe()).encode("utf-8")
        with tempfile.TemporaryDirectory() as tmp:
            video = Path(tmp) / "sample.mp4"
            executable = Path(tmp) / "ffprobe.exe"
            content = b"video bytes for hash evidence"
            video.write_bytes(content)
            executable.write_bytes(b"mock executable")
            with patch(
                "output_quality.subprocess.run",
                return_value=subprocess.CompletedProcess(
                    args=[], returncode=0, stdout=payload.decode("utf-8"), stderr=""
                ),
            ) as run:
                result = probe_video(str(video), str(executable), 1920, 1080, "25/1", 2000, 80)

        self.assertEqual(result["status"], "pass")
        self.assertEqual(result["file_size_bytes"], len(content))
        import hashlib
        self.assertEqual(result["sha256"], hashlib.sha256(content).hexdigest())
        self.assertIn("-threads", result["ffprobe_command"])
        self.assertEqual(result["ffprobe_command"][result["ffprobe_command"].index("-threads") + 1], "2")
        self.assertEqual(result["ffprobe_command"][-1], str(video))
        self.assertEqual(result["ffprobe_timeout_seconds"], 300)
        self.assertEqual(run.call_args.kwargs["timeout"], 300)

    def test_probe_timeout_is_reported_as_input_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            video = Path(tmp) / "sample.mp4"
            executable = Path(tmp) / "ffprobe.exe"
            video.write_bytes(b"x")
            executable.write_bytes(b"mock")
            with patch(
                "output_quality.subprocess.run",
                side_effect=subprocess.TimeoutExpired(cmd="ffprobe", timeout=300),
            ):
                with self.assertRaisesRegex(InputError, "300-second timeout"):
                    probe_video(str(video), str(executable), 1920, 1080, "25/1", 2000, 80)

if __name__ == "__main__":
    unittest.main()
