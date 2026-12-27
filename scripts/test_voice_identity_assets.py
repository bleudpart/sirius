import hashlib
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import onnx

from prepare_voice_identity_assets import FFMPEG_PREFIX, extract_ffmpeg_archive, prepare_model_cache


class VoiceIdentityAssetTests(unittest.TestCase):
    def test_restores_exact_approved_model_from_upstream_metadata(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "upstream.onnx"
            destination = root / "approved.onnx"
            model = onnx.helper.make_model(onnx.helper.make_graph([], "test", [], []))
            approved = model.SerializeToString()
            metadata = model.metadata_props.add()
            metadata.key = "feature_normalize_type"
            metadata.value = "global-mean"
            source.write_bytes(model.SerializeToString())
            expected = hashlib.sha256(approved).hexdigest()

            with patch("prepare_voice_identity_assets.MODEL_SHA256", expected), \
                 patch("prepare_voice_identity_assets._download_verified", return_value=source) as download:
                self.assertEqual(prepare_model_cache(destination), destination)
                self.assertEqual(destination.read_bytes(), approved)
                self.assertEqual(prepare_model_cache(destination), destination)
                download.assert_called_once()

    def test_rejects_reconstruction_that_does_not_match_approved_model(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "upstream.onnx"
            destination = root / "approved.onnx"
            model = onnx.helper.make_model(onnx.helper.make_graph([], "test", [], []))
            metadata = model.metadata_props.add()
            metadata.key = "feature_normalize_type"
            metadata.value = "global-mean"
            source.write_bytes(model.SerializeToString())
            destination.write_bytes(b"existing")

            with patch("prepare_voice_identity_assets._download_verified", return_value=source), \
                 patch("prepare_voice_identity_assets.MODEL_SHA256", "0" * 64):
                with self.assertRaisesRegex(RuntimeError, "ne correspond pas"):
                    prepare_model_cache(destination)
            self.assertEqual(destination.read_bytes(), b"existing")

    def test_extracts_only_ffmpeg_runtime_and_its_license(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            archive = root / "ffmpeg.zip"
            destination = root / "runtime"
            with zipfile.ZipFile(archive, "w") as bundle:
                bundle.writestr(FFMPEG_PREFIX + "bin/ffmpeg.exe", b"exe")
                bundle.writestr(FFMPEG_PREFIX + "bin/avcodec.dll", b"dll")
                bundle.writestr(FFMPEG_PREFIX + "LICENSE.txt", b"LGPL")
                bundle.writestr(FFMPEG_PREFIX + "doc/readme.html", b"unused")

            extracted = extract_ffmpeg_archive(archive, destination)

            self.assertEqual(
                {path.relative_to(destination).as_posix() for path in extracted},
                {"ffmpeg/ffmpeg.exe", "ffmpeg/avcodec.dll", "ffmpeg/LICENSE.txt"},
            )
            self.assertFalse((destination / "doc" / "readme.html").exists())

    def test_rejects_archive_path_traversal(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            archive = root / "ffmpeg.zip"
            with zipfile.ZipFile(archive, "w") as bundle:
                bundle.writestr(FFMPEG_PREFIX + "bin/ffmpeg.exe", b"exe")
                bundle.writestr(FFMPEG_PREFIX + "../outside.dll", b"escape")

            with self.assertRaisesRegex(RuntimeError, "Chemin inattendu"):
                extract_ffmpeg_archive(archive, root / "runtime")


if __name__ == "__main__":
    unittest.main()
