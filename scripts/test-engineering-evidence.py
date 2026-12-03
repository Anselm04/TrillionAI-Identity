#!/usr/bin/env python3
"""Exercise the pinned index and review guardrails using disposable Git commits."""

import os
import runpy
import subprocess
import tempfile
import unittest
from pathlib import Path

tool = runpy.run_path(str(Path(__file__).with_name("engineering-evidence.py")))
COMMIT_ENV = {
    **os.environ,
    "GIT_AUTHOR_NAME": "Fixture",
    "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
    "GIT_COMMITTER_NAME": "Fixture",
    "GIT_COMMITTER_EMAIL": "fixture@example.invalid",
}


class EngineeringEvidence(unittest.TestCase):
    def setUp(self):
        self.previous = Path.cwd()
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.addCleanup(os.chdir, self.previous)
        os.chdir(temporary.name)
        subprocess.run(["git", "init", "-q"], check=True)
        Path("src").mkdir()
        Path("src/a.ts").write_text("export const a = 1;\n" * 161)
        Path("src/b.ts").write_text("export const b = 2;\n")
        Path("package-lock.json").write_text("{}\n")
        Path("opaque").write_bytes(b"\0")
        self.old = self.commit()
        self.ids = {"ID-001", "ID-002"}
        self.review = {
            "revision": self.old["revision"],
            "reviewer": "fixture",
            "reviewed_at": "2026-12-03",
            "rationale": "Located the definition.",
            "scope": ["src/a.ts"],
            "source": [{"path": "src/a.ts", "start": 1, "end": 1, "symbol": "a"}],
            "inspected": [["src/a.ts", 1, 160]],
            "implementation": "implemented",
        }
        self.old.update(reviews={"ID-001": self.review}, invalidated=[])

    def commit(self):
        subprocess.run(["git", "add", "."], check=True)
        subprocess.run(["git", "commit", "-qm", "fixture"], env=COMMIT_ENV, check=True)
        return tool["index"](tool["revision"]("HEAD"))

    def test_resume_and_lockfile_invalidation(self):
        tool["write"]("checkpoint.json", self.old)
        persisted = tool["read"]("checkpoint.json")
        tool["validate"](persisted, self.ids)
        self.assertEqual(persisted["files"]["src/a.ts"]["chunks"], [[1, 160], [161, 161]])
        self.assertIn("excluded", persisted["files"]["opaque"])

        Path("src/b.ts").write_text("export const b = 3;\n")
        resumed = tool["refresh"](persisted, self.commit(), self.ids)
        self.assertEqual(resumed["reviews"], persisted["reviews"])
        tool["validate"](resumed, self.ids)

        Path("package-lock.json").write_text('{"changed":true}\n')
        refreshed = tool["refresh"](resumed, self.commit(), self.ids)
        self.assertEqual(refreshed["reviews"], {})
        self.assertEqual(refreshed["invalidated"][0]["changed"], ["package-lock.json"])
        self.assertIn("ID-001", tool["summary"](refreshed, self.ids)["implementation"]["uninspected"])

    def test_absence_requires_every_scoped_chunk(self):
        self.review.update(
            implementation="confirmed missing",
            searches=["git grep -n missingFeature"],
            aliases=["missingFeature"],
            provider_search=["provider package searched"],
            prior_pr_search=["git log --all --grep missingFeature"],
        )
        with self.assertRaisesRegex(ValueError, "Uninspected or excluded scope"):
            tool["validate"](self.old, self.ids)

    def test_citation_must_cover_both_chunks(self):
        self.review["source"][0].update(start=160, end=161)
        with self.assertRaisesRegex(ValueError, "needs every intersecting chunk"):
            tool["validate"](self.old, self.ids)
        self.review["inspected"].append(["src/a.ts", 161, 161])
        tool["validate"](self.old, self.ids)

    def test_engineering_gate_is_independent_of_external_qualification(self):
        gate = tool["engineering_blockers"]
        self.review["qualification"] = [
            {"status": "targeted pass", "command": "specific check"},
            {"status": "external pending"},
        ]
        self.assertEqual(gate(self.ids, self.old["reviews"]), {"ID-002": "uninspected"})
        self.review["qualification"].append({"status": "targeted fail", "command": "specific check"})
        self.assertEqual(
            gate(self.ids, self.old["reviews"]),
            {"ID-001": "targeted fail", "ID-002": "uninspected"},
        )

    def test_current_gate_reopens_only_reviews_affected_by_git_drift(self):
        self.review["tests"] = self.review["source"]
        self.review["qualification"] = [{"status": "targeted pass", "command": "fixture check"}]
        ids = {"ID-001"}
        Path("src/b.ts").write_text("export const b = 3;\n")
        self.commit()
        result = tool["summary"](self.old, ids)
        self.assertEqual(result["engineering_gate"]["status"], "complete")

        Path("src/a.ts").write_text("export const a = 4;\n")
        affected = self.commit()["revision"]
        result = tool["summary"](self.old, ids)
        self.assertEqual(result["engineering_gate"]["status"], "open")
        self.assertEqual(result["head_revision"], affected)
        self.assertEqual(result["engineering_gate"]["blockers"], {"ID-001": "checkpoint refresh required"})
        self.assertEqual(result["reviews_needing_refresh"], {"ID-001": ["src/a.ts"]})
        self.assertEqual(result["implementation"]["implemented"], ["ID-001"])

    def test_current_gate_flags_new_source_paths_matching_the_review_scope(self):
        self.review["scope"] = ["src/a*.ts"]
        Path("src/added.ts").write_text("export const added = 1;\n")
        self.commit()
        result = tool["summary"](self.old, self.ids)
        self.assertEqual(result["reviews_needing_refresh"], {"ID-001": ["src/added.ts"]})
        self.assertEqual(result["engineering_gate"]["blockers"]["ID-002"], "uninspected")

    def test_trace_queue_resolves_historical_path_and_line(self):
        register = {"requirements": [
            {"id": "ID-001", "title": "Reviewed"},
            {"id": "ID-002", "title": "Queued",
             "historical_lead": {"paths": ["src/b.ts:2-3", "src/removed.ts:1"]}},
        ]}
        queue = tool["trace_queue"](self.old, register)
        self.assertEqual(set(queue), {"ID-002"})
        self.assertEqual(queue["ID-002"]["pinned_paths"], {"src/b.ts": self.old["files"]["src/b.ts"]["oid"]})
        self.assertEqual(queue["ID-002"]["historical_locations"]["src/b.ts:2-3"], "src/b.ts")
        self.assertEqual(queue["ID-002"]["unresolved_historical_paths"], ["src/removed.ts:1"])

    def test_manifest_and_qualification_validation(self):
        self.review["qualification"] = [{"status": "targeted pass"}]
        with self.assertRaisesRegex(ValueError, "Unsubstantiated qualification"):
            tool["validate"](self.old, self.ids)
        del self.review["qualification"]
        del self.old["files"]["src/b.ts"]
        with self.assertRaisesRegex(ValueError, "Checkpoint index differs"):
            tool["validate"](self.old, self.ids)


if __name__ == "__main__":
    unittest.main()
