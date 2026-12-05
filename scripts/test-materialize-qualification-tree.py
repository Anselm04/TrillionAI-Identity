#!/usr/bin/env python3
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest

snapshot = runpy.run_path(str(Path(__file__).with_name("materialize-qualification-tree.py")))["snapshot"]


class QualificationTree(unittest.TestCase):
    def test_only_exact_tracked_blob_bytes_reach_the_scratch_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repository = root / "repo"
            repository.mkdir()
            subprocess.run(["git", "init", "-q", str(repository)], check=True)
            source = repository / "frontend"
            source.mkdir()
            file = source / "source.dart"
            file.write_text("pinned content\n")
            subprocess.run(["git", "-C", str(repository), "add", "."], check=True)
            subprocess.run(["git", "-C", str(repository), "-c", "user.name=Fixture",
                            "-c", "user.email=fixture@example.invalid", "commit", "-qm", "pinned"], check=True)
            revision = subprocess.check_output(["git", "-C", str(repository), "rev-parse", "HEAD"],
                                               text=True).strip()
            file.write_text("modified working copy\n")
            (source / "untracked.dart").write_text("untracked source\n")
            target = root / "artifact"
            self.assertEqual(snapshot(repository, revision, "frontend", target), 1)
            self.assertEqual((target / "source.dart").read_text(), "pinned content\n")
            self.assertFalse((target / "untracked.dart").exists())
            with self.assertRaises(ValueError):
                snapshot(repository, "HEAD", "frontend", root / "unknown")
            with self.assertRaises(ValueError):
                snapshot(repository, revision, "frontend", target)

            (source / "link.dart").symlink_to("source.dart")
            subprocess.run(["git", "-C", str(repository), "add", "frontend/link.dart"], check=True)
            subprocess.run(["git", "-C", str(repository), "-c", "user.name=Fixture",
                            "-c", "user.email=fixture@example.invalid", "commit", "-qm", "symlink"], check=True)
            linked = subprocess.check_output(["git", "-C", str(repository), "rev-parse", "HEAD"],
                                              text=True).strip()
            with self.assertRaises(ValueError):
                snapshot(repository, linked, "frontend", root / "reject-symlink")
            self.assertFalse((root / "reject-symlink").exists())


if __name__ == "__main__":
    unittest.main()
