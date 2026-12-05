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

    def test_component_lock_drift_only_reopens_owned_and_unknown_reviews(self):
        for root, lock in (("backend", "package-lock.json"), ("web", "package-lock.json"),
                           ("flutter", "pubspec.lock")):
            Path(root).mkdir()
            Path(root, lock).write_text("old lock\n")
            Path(root, "source").write_text("component source\n")
        checkpoint = self.commit()
        scopes = {
            "ID-001": ["backend/source", "web/source", "scripts/qualify-email-change-loopback.sh"],
            "ID-002": ["flutter/source"],
            "ID-003": ["backend/source", "flutter/source"],
            "ID-004": ["backend/source", "scripts/unclassified.sh"],
            "ID-005": ["*/source"],
            "ID-006": ["backend/source", "flutter/pubspec.lock"],
        }
        checkpoint.update(reviews={
            k: {"scope": v, "revision": checkpoint["revision"]}
            for k, v in scopes.items()
        }, invalidated=[])
        Path("flutter/pubspec.lock").write_text("new lock\n")
        next_revision = self.commit()
        expected = {k: ["flutter/pubspec.lock"] for k in scopes if k != "ID-001"}
        self.assertEqual(tool["review_drift"](checkpoint, next_revision["revision"]), expected)
        refreshed = tool["refresh"](checkpoint, next_revision, set(scopes))
        self.assertEqual(set(refreshed["reviews"]), {"ID-001"})
        self.assertEqual({r["id"] for r in refreshed["invalidated"]}, set(expected))
        self.assertEqual(
            tool["impacted"](checkpoint["files"], next_revision["files"], scopes["ID-001"]),
            [],
        )

    def test_reference_vite_config_only_reopens_known_dependents(self):
        Path("web").mkdir()
        Path("web/vite.config.ts").write_text("old build config\n")
        checkpoint = self.commit()
        scopes = {
            "ID-001": ["backend/src/server.ts"],
            "ID-002": ["flutter/lib/main.dart"],
            "ID-003": ["web/src/App.tsx"],
            "ID-004": ["sdk/typescript/oauth.ts", "web/src/App.tsx"],
            "ID-005": ["backend/src/server.ts", "web/vite.config.ts"],
            "ID-006": ["backend/src/server.ts", "scripts/unknown.sh"],
            "ID-007": ["*/src/*"],
            "ID-008": ["scripts/qualify-testlab-web.sh"],
        }
        checkpoint.update(reviews={
            k: {"scope": v, "revision": checkpoint["revision"]}
            for k, v in scopes.items()
        }, invalidated=[])
        Path("web/vite.config.ts").write_text("new build config\n")
        next_revision = self.commit()
        expected = {k: ["web/vite.config.ts"] for k in scopes if k not in {"ID-001", "ID-002"}}
        self.assertEqual(tool["review_drift"](checkpoint, next_revision["revision"]), expected)
        after = tool["refresh"](checkpoint, next_revision, set(scopes))
        self.assertEqual(set(after["reviews"]), {"ID-001", "ID-002"})
        self.assertEqual({x["id"] for x in after["invalidated"]}, set(expected))
        self.assertTrue(tool["in_scope"]("vite.config.ts", scopes["ID-001"]))
        self.assertTrue(tool["in_scope"]("web/example/vite.config.ts", scopes["ID-001"]))

    def test_shared_inputs_and_unclassified_component_configs_still_reopen(self):
        for path in ("AGENTS.md", ".github/workflows/identity-validation.yml",
                     "supabase/migrations/fixture.sql", "package-lock.json",
                     "flutter/example/pubspec.lock", "flutter/analysis_options.yaml"):
            self.assertTrue(tool["in_scope"](path, ["backend/src/a.ts"]), path)
        self.assertTrue(tool["in_scope"]("flutter/pubspec.yaml", ["scripts/only-helper.sh"]))
        self.assertTrue(tool["in_scope"]("flutter/pubspec.yaml", ["supabase/migrations/fixture.sql"]))
        self.assertFalse(tool["in_scope"]("backend/package-lock.json", ["flutter/lib/main.dart"]))
        self.assertTrue(tool["in_scope"]("backend/package-lock.json", ["web/src/a.ts", "backend/*"]))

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

    def test_current_qualification_does_not_present_a_stale_pass_as_current(self):
        targeted = {"status": "targeted pass", "command": "fixture check"}
        external = {"status": "external pending"}
        self.review["qualification"] = [targeted, external]
        self.old["reviews"]["ID-002"] = {
            **self.review, "scope": ["src/b.ts"], "qualification": [targeted, external],
        }
        Path("src/a.ts").write_text("export const a = 15;\n")
        self.commit()
        result = tool["summary"](self.old, self.ids)
        self.assertEqual(result["qualification"]["ID-001"], [targeted, external])
        self.assertEqual(result["current_qualification"]["ID-001"], [
            {"status": "refresh required", "changed_paths": ["src/a.ts"]},
        ])
        self.assertEqual(result["current_qualification"]["ID-002"], [targeted, external])
        self.assertEqual(self.old["reviews"]["ID-001"]["qualification"], [targeted, external])

    def test_current_gate_flags_new_source_paths_matching_the_review_scope(self):
        self.review["scope"] = ["src/a*.ts"]
        Path("src/added.ts").write_text("export const added = 1;\n")
        self.commit()
        result = tool["summary"](self.old, self.ids)
        self.assertEqual(result["reviews_needing_refresh"], {"ID-001": ["src/added.ts"]})
        self.assertEqual(result["engineering_gate"]["blockers"]["ID-002"], "uninspected")

    def test_stale_gap_is_refresh_work_not_a_current_build_task(self):
        self.review.update(implementation="confirmed missing", gap="Prior source gap.")
        self.old["reviews"]["ID-002"] = {
            **self.review, "scope": ["src/b.ts"], "implementation": "partial",
            "gap": "Unchanged useful evidence.",
        }
        Path("src/a.ts").write_text("export const a = 9;\n")
        self.commit()
        result = tool["summary"](self.old, self.ids)
        self.assertEqual(result["implementation"]["confirmed missing"], ["ID-001"])
        self.assertEqual(result["current_implementation"]["confirmed missing"], [])
        self.assertEqual(result["current_implementation"]["refresh required"], ["ID-001"])
        self.assertEqual(set(result["engineering_backlog"]), {"ID-002"})
        self.assertEqual(result["engineering_gate"]["blockers"]["ID-001"], "checkpoint refresh required")
        register = {"requirements": [{"id": key, "title": key} for key in sorted(self.ids)]}
        queue = tool["trace_queue"](self.old, register)
        self.assertEqual(set(queue), {"ID-001"})
        self.assertEqual(queue["ID-001"]["queue_reason"], "refresh required")
        self.assertEqual(queue["ID-001"]["changed_since_checkpoint"], ["src/a.ts"])

    def test_scope_one_refresh_and_search_head_without_touching_pinned_evidence(self):
        Path("src/a.ts").write_text("export const newer = 9;\n")
        latest = self.commit()
        register = {"requirements": [{"id": key, "title": key} for key in sorted(self.ids)]}
        queue = tool["trace_queue"](self.old, register, "ID-001")
        self.assertEqual(list(queue), ["ID-001"])
        self.assertEqual(queue["ID-001"]["changed_since_checkpoint"], ["src/a.ts"])
        with self.assertRaises(ValueError):
            tool["trace_queue"](self.old, register, "ID-999")

        pinned = tool["search_arguments"](self.old, "newer", ["src/a.ts"])
        current = tool["search_arguments"](self.old, "newer", ["src/a.ts"], "HEAD")
        self.assertIn(self.old["revision"], pinned)
        self.assertIn(latest["revision"], current)
        self.assertEqual(subprocess.run(pinned, capture_output=True).returncode, 1)
        self.assertIn(b"src/a.ts:1:export const newer", subprocess.check_output(current))
        self.assertEqual(self.old["reviews"], {"ID-001": self.review})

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

    def test_queue_includes_committed_working_checklist_without_inventing_qualification(self):
        path = Path(tool["CHECKLIST"])
        path.parent.mkdir(parents=True)
        path.write_text("# Closeout\n\n| 1 | Example | Partial | Targeted path passed; installed acceptance open. |\n")
        tracked = self.commit()
        path.write_text("| 1 | Example | Qualified | This edit is not committed. |\n")
        register = {"requirements": [
            {"id": "ID-001", "title": "Example", "historical_ids": [1],
             "historical_lead": {"action": "Trace initial source."}},
        ]}
        queue = tool["trace_queue"](
            self.old, register, "ID-001", head=tracked["revision"],
            closeout=tool["tracked_closeout_at"](tracked["revision"]),
        )
        self.assertEqual(queue["ID-001"]["queue_reason"], "current review")
        self.assertEqual(queue["ID-001"]["committed_checklist"], {
            "revision": tracked["revision"], "path": tool["CHECKLIST"],
            "rows": [{"historical_id": 1, "line": 3, "status": "Partial",
                      "action": "Targeted path passed; installed acceptance open."}],
            "qualification_inferred": False,
        })
        self.assertEqual(self.old["reviews"]["ID-001"], self.review)
        self.assertEqual(tool["summary"](self.old, self.ids)["current_qualification"]["ID-001"], [{"status": "not run"}])

    def write_focused_review(self, requirement, review):
        folder = Path(tool["FOCUSED_REVIEWS"])
        folder.mkdir(parents=True, exist_ok=True)
        tool["write"](folder / (requirement + ".json"), review)

    def test_committed_focused_review_updates_only_its_requirement_and_can_go_stale(self):
        Path("src/a.ts").write_text("export const a = 3;\n")
        current = self.commit()["revision"]
        record = {
            **self.review, "revision": current, "inspected": [["src/a.ts", 1, 1]],
            "tests": [{"path": "src/a.ts", "start": 1, "end": 1, "symbol": "fixture value"}],
            "qualification": [{
                "status": "targeted pass", "command": "git show fixture:src/a.ts",
                "evidence": "Synthetic Git fixture, not a product result.",
                "date": "2026-12-05", "revision": current, "exit_code": 0,
            }],
        }
        self.write_focused_review("ID-001",record)
        # A worktree edit is not evidence and a past selection cannot see it.
        self.assertEqual(tool["focused_reviews"](current,self.ids,self.old["reviews"]),{})
        with_record = self.commit()["revision"]
        records = tool["focused_reviews"](with_record,self.ids,self.old["reviews"])
        report = tool["summary"](self.old,self.ids,focused=records)
        self.assertEqual(report["focused_review_revisions"],{"ID-001":current})
        self.assertIn("ID-001",report["current_implementation"]["implemented"])
        self.assertEqual(report["qualification"]["ID-001"],[{"status":"not run"}])
        self.assertEqual(report["current_qualification"]["ID-001"][0]["status"],"targeted pass")
        self.assertEqual(report["engineering_gate"]["blockers"],{"ID-002":"uninspected"})

        Path("src/b.ts").write_text("export const b = 4;\n")
        changed_other = self.commit()["revision"]
        self.assertEqual(tool["review_drift"](self.old,changed_other,records),{})
        Path("src/a.ts").write_text("export const a = 5;\n")
        changed_own = self.commit()["revision"]
        self.assertEqual(tool["review_drift"](self.old,changed_own,records),{"ID-001":["src/a.ts"]})
        report = tool["summary"](self.old,self.ids,focused=records)
        self.assertEqual(report["current_qualification"]["ID-001"][0]["status"],"refresh required")
        self.assertEqual(report["engineering_gate"]["blockers"]["ID-001"],"checkpoint refresh required")

    def test_focused_review_rejects_invalid_citation_and_nonancestor_revision(self):
        broken = {**self.review,"source":[{"path":"src/a.ts","start":333,"end":333,"symbol":"missing"}]}
        self.write_focused_review("ID-001",broken)
        bad_head = self.commit()["revision"]
        with self.assertRaisesRegex(ValueError,"Invalid citation"):
            tool["focused_reviews"](bad_head,self.ids,self.old["reviews"])
        subprocess.run(["git","checkout","--detach",self.old["revision"]],check=True,capture_output=True)
        Path("src/b.ts").write_text("export const b = 9;\n")
        unrelated = self.commit()["revision"]
        subprocess.run(["git","checkout","--detach",bad_head],check=True,capture_output=True)
        self.write_focused_review("ID-001",{**self.review,"revision":unrelated})
        other_head = self.commit()["revision"]
        with self.assertRaisesRegex(ValueError,"must pin an ancestor"):
            tool["focused_reviews"](other_head,self.ids,self.old["reviews"])

    def test_focused_inventory_reads_only_literal_exact_cited_files(self):
        unusual = "src/a[1].ts"
        Path(unusual).write_text("export const scoped = true;\n")
        Path("src/a1.ts").write_text("export const separate = true;\n")
        base = self.commit()
        selected = tool["index"](base["revision"], {unusual})
        self.assertEqual(selected["files"], {unusual: base["files"][unusual]})
        self.assertEqual(tool["index"](base["revision"], set())["files"], {})

    def test_focused_absence_still_requires_uncited_files_in_its_scope(self):
        missing = {
            **self.review, "implementation": "confirmed missing", "scope": ["src/*.ts"],
            "inspected": [["src/a.ts",1,160], ["src/a.ts",161,161]],
            "searches": ["synthetic scoped search"],
            "aliases": ["syntheticAlias"], "provider_search": ["synthetic provider"],
            "prior_pr_search": ["synthetic history"],
        }
        self.write_focused_review("ID-001", missing)
        head = self.commit()["revision"]
        with self.assertRaisesRegex(ValueError, "Uninspected or excluded scope"):
            tool["focused_reviews"](head, self.ids, self.old["reviews"])

    def test_focused_review_never_reads_a_symbolic_link(self):
        path = Path(tool["FOCUSED_REVIEWS"]) / "ID-001.json"
        path.parent.mkdir(parents=True)
        path.symlink_to("../../auth-unrelated.json")
        at = self.commit()["revision"]
        with self.assertRaisesRegex(ValueError,"non-regular focused review"):
            tool["focused_reviews"](at,self.ids,self.old["reviews"])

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
