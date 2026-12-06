#!/usr/bin/env python3
"""Index pinned Git trees and validate resumable engineering evidence."""

import argparse
import csv
import fnmatch
import json
import os
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

REGISTER = "docs/engineering/current-requirements.json"
CHECKPOINT = "docs/engineering/engineering-checkpoint.json"
FOCUSED_REVIEWS = "docs/engineering/focused-reviews"
HISTORY = "docs/engineering/requirements-135-evidence-ledger.csv"
CHECKLIST = "docs/engineering/identity-closeout-checklist.md"
BASELINE_IDS = set(range(1, 136))
CHUNK_LINES = 160
SHARED_LOCKS_AND_CONFIG = {
    "package.json", "package-lock.json", "pubspec.yaml", "pubspec.lock", "AGENTS.md",
}
# These inputs belong to independently built components in
# identity-validation.yml. Never infer ownership from a new nested filename.
COMPONENT_INPUTS = {
    "backend/package.json": "backend",
    "backend/package-lock.json": "backend",
    "web/package.json": "web",
    "web/package-lock.json": "web",
    "web/vite.config.ts": "web",
    "flutter/pubspec.yaml": "flutter",
    "flutter/pubspec.lock": "flutter",
}
COMPONENT_ROOTS = {"backend", "web", "flutter", "sdk"}
# These reviewed local runners/tests use only the declared component
# sources plus disposable SQL/Auth. Multi-component or unknown scripts
# (including qualify-local and qualify-testlab-web) remain conservative.
COMPONENT_NEUTRAL_FIXTURES = {
    "scripts/qualify-email-change-loopback.sh",
    "scripts/qualify-recovery-postgres.sh",
    "scripts/test-password-storage.sql",
    "scripts/test-session-inventory.sql",
}

IMPLEMENTATION = {
    "uninspected", "implemented", "partial", "confirmed missing",
    "provider-delegated", "not applicable",
}
QUALIFICATION = {
    "targeted pass", "targeted fail", "full offline pending",
    "full offline pass", "external pending", "external pass",
}


def git(*args):
    return subprocess.check_output(["git", *args])


def revision(ref):
    return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").decode().strip()


def index(commit, selected=None):
    files = {}
    blobs = {}
    if selected is None:
        tree = git("ls-tree", "-rz", "-t", "--full-tree", commit)
    elif selected:
        # Exact paths from citations, not Git pattern expressions.
        tree = git("--literal-pathspecs", "ls-tree", "-rz", "--full-tree",
                   commit, "--", *sorted(set(selected)))
    else:
        tree = b""
    for entry in tree.split(b"\0"):
        if not entry:
            continue
        header, path = entry.split(b"\t", 1)
        mode, kind, oid = header.decode().split()
        path = os.fsdecode(path)
        item = {"mode": mode, "kind": kind, "oid": oid}
        files[path] = item
        if kind != "blob" or mode == "120000":
            item["excluded"] = {
                "tree": "directory; descendants indexed separately",
                "commit": "submodule pointer; contents require a separate pinned index",
                "blob": "symlink; target is not traversed",
            }[kind]
            continue
        if oid not in blobs:
            data = git("cat-file", "blob", oid)
            try:
                content = data.decode("utf-8")
            except UnicodeDecodeError:
                content = None
            if content is None or "\0" in content:
                blobs[oid] = {"excluded": "binary or non-UTF-8 blob"}
            else:
                size = content.count("\n") + int(bool(content) and not content.endswith("\n"))
                blobs[oid] = {
                    "lines": size,
                    "chunks": [
                        [start, min(start + CHUNK_LINES - 1, size)]
                        for start in range(1, size + 1, CHUNK_LINES)
                    ],
                }
        item.update(blobs[oid])
    return {"version": 1, "revision": commit, "files": files}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write(path, data):
    path = Path(path)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False
    ) as handle:
        temporary = Path(handle.name)
    try:
        temporary.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        os.chmod(temporary, path.stat().st_mode & 0o777 if path.exists() else 0o644)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def historical_rows():
    with open(HISTORY, encoding="utf-8", newline="") as handle:
        rows = {int(row["requirement_number"]): row for row in csv.DictReader(handle)}
    require(set(rows) == BASELINE_IDS, "Historical baseline IDs differ")
    return rows


def parse_closeout_checklist(content):
    leads = {}
    for line_number, line in enumerate(content.splitlines(), 1):
        match = re.fullmatch(r"\| (\d+) \| (.*?) \| (.*?) \| (.*) \|", line)
        if match:
            number, _, status, action = match.groups()
            key = int(number)
            require(key not in leads, f"Duplicate closeout checklist row {key}")
            leads[key] = {"status": status, "action": action, "line": line_number}
    return leads


def tracked_closeout_at(commit):
    # Read the committed checklist, not an editor buffer or untracked edits.
    return parse_closeout_checklist(git("show", commit + ":" + CHECKLIST).decode("utf-8"))


def seed():
    leads = parse_closeout_checklist(Path(CHECKLIST).read_text(encoding="utf-8"))
    rows = []
    for number, history in historical_rows().items():
        lead = leads[number]
        row = {
            "id": f"ID-{number:03}",
            "title": history["requirement"],
            "historical_ids": [number],
            "acceptance": history["requirement"],
            "historical_lead": {
                "status": lead["status"],
                "action": lead["action"],
                "revision": history["revision"],
                "paths": history["evidence_paths"].split("; "),
                "qualification": history["outstanding_verification"],
            },
        }
        if lead["status"] == "Scope hold":
            row["owner_decision"] = {
                "issue": 124,
                "decision": "Reassess existing support. Keep optional capabilities disabled by default. Paid or live activation requires approval.",
            }
        rows.append(row)
    return {"version": 1, "requirements": rows}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def register_ids(register):
    require(register["version"] == 1, "Unsupported register version")
    rows = register["requirements"]
    ids = [row["id"] for row in rows]
    require(len(set(ids)) == len(ids), "Duplicate current IDs")
    history = historical_rows()
    mapping = []
    for row in rows:
        require(re.fullmatch(r"[A-Z][A-Z0-9]*-[0-9]{3,}", row["id"]), f"Invalid ID {row['id']}")
        require(row["title"].strip() and row["acceptance"].strip(), f"Empty requirement {row['id']}")
        historical = row["historical_ids"]
        mapping.extend(historical)
        require(all(number in history for number in historical), f"Unknown historical ID: {row['id']}")
        if len(historical) == 1:
            require(row["title"] == history[historical[0]]["requirement"], f"Baseline title changed: {row['id']}")
        elif historical:
            require(row.get("consolidation_rationale", "").strip(), f"Explain consolidation: {row['id']}")
    require(Counter(mapping) == Counter(BASELINE_IDS), "Every historical ID must map exactly once")
    return set(ids)


def dependencies(path):
    name = path.rsplit("/", 1)[-1]
    return (
        path.startswith((".github/", "supabase/", "vendor/"))
        or name.startswith(("tsconfig", "vite.config", "analysis_options"))
        or name in SHARED_LOCKS_AND_CONFIG
    )


def depends_on_component(owner, scope):
    roots = set()
    for pattern in scope:
        root, separator, rest = pattern.partition("/")
        if separator and rest and root in COMPONENT_ROOTS:
            roots.add(root)
        elif (pattern in COMPONENT_NEUTRAL_FIXTURES
              or re.fullmatch(r"supabase/(?:migrations|templates)/[A-Za-z0-9_.-]+", pattern)):
            continue
        else:
            # Unknown, aggregate, cross-root glob, or repository-wide input.
            return True
    return not roots or owner in roots


def in_scope(path, scope):
    if any(fnmatch.fnmatchcase(path, pattern) for pattern in scope):
        return True
    if path in COMPONENT_INPUTS:
        return depends_on_component(COMPONENT_INPUTS[path], scope)
    return dependencies(path)


def scope_files(files, scope):
    return {
        path for path, item in files.items()
        if item["kind"] != "tree" and in_scope(path, scope)
    }


def citations(items, files):
    for item in items:
        path, start, end = item["path"], item["start"], item["end"]
        require(path in files and 1 <= start <= end <= files[path].get("lines", 0),
                f"Invalid citation: {path}:{start}-{end}")
        require(item["symbol"].strip(), f"Missing symbol or search term: {path}:{start}")


def validate_records(checkpoint, ids):
    files = checkpoint["files"]
    require(checkpoint["version"] == 1, "Unsupported checkpoint version")
    require(set(checkpoint["reviews"]) <= ids, "Unknown reviewed requirement ID")
    for requirement, review in checkpoint["reviews"].items():
        for key in ("reviewed_at", "reviewer", "rationale"):
            require(review[key].strip(), f"Missing {key}: {requirement}")
        require(revision(review["revision"]) == review["revision"], f"Unpinned review: {requirement}")
        require(review["scope"] and all(review["scope"]), f"Empty review scope: {requirement}")
        scope = scope_files(files, review["scope"])
        require(review["implementation"] in IMPLEMENTATION, f"Invalid implementation status: {requirement}")
        source = review.get("source", [])
        tests = review.get("tests", [])
        integration = review.get("integration", [])
        for key in ("source", "tests", "integration", "dependencies"):
            entries = review.get(key, [])
            citations(entries, files)
            require(all(entry["path"] in scope for entry in entries), f"Citation outside scope: {requirement}")
        covered = set()
        for chunk in review.get("inspected", []):
            path, start, end = chunk
            require(path in scope and [start, end] in files[path].get("chunks", []),
                    f"Invalid inspected chunk: {requirement}: {chunk}")
            require(tuple(chunk) not in covered, f"Duplicate inspected chunk: {requirement}: {chunk}")
            covered.add(tuple(chunk))
        for entry in source + tests + integration + review.get("dependencies", []):
            path = entry["path"]
            intersecting = {
                (path, start, end) for start, end in files[path]["chunks"]
                if start <= entry["end"] and end >= entry["start"]
            }
            require(intersecting <= covered, f"Citation needs every intersecting chunk: {requirement}")
        status = review["implementation"]
        if status == "partial":
            require(review.get("gap", "").strip(), f"Need a concrete implementation gap: {requirement}")
        if status in {"implemented", "partial", "provider-delegated"}:
            require(source and all(not entry["path"].endswith((".md", ".rst"))
                                   for entry in source), f"Need implementation source: {requirement}")
        if status == "provider-delegated":
            require(integration and review.get("provider", "").strip()
                    and all(not entry["path"].endswith((".md", ".rst")) for entry in integration),
                    f"Need provider and integration/configuration evidence: {requirement}")
        if status == "confirmed missing":
            searched_scope = {
                path for path, item in files.items() if item["kind"] != "tree"
                and any(fnmatch.fnmatchcase(path, pattern) for pattern in review["scope"])
            }
            require(searched_scope and covered and review.get("searches")
                    and all(review.get(key) for key in ("aliases", "provider_search", "prior_pr_search")),
                    f"Need scoped search, aliases, provider and prior PR evidence: {requirement}")
            exclusions = review.get("exclusions", {})
            expected = {(path, *chunk) for path in scope for chunk in files[path].get("chunks", [])}
            require(expected == covered and all(
                exclusions.get(path, "").strip() for path in scope if "excluded" in files[path]
            ), f"Uninspected or excluded scope cannot establish absence: {requirement}")
        contradictions = review.get("contradictions", [])
        for contradiction in contradictions:
            require(contradiction["description"].strip(), f"Empty contradiction: {requirement}")
        if status not in {"uninspected", "partial"}:
            require(all(item.get("resolution", "").strip() for item in contradictions),
                    f"Unresolved contradiction: {requirement}")
        for result in review.get("qualification", []):
            require(result["status"] in QUALIFICATION, f"Invalid qualification: {requirement}")
            if result["status"].endswith((" pass", " fail")):
                require(tests and result["command"].strip() and result["evidence"].strip()
                        and result["date"].strip() and result["revision"] == review["revision"]
                        and type(result["exit_code"]) is int
                        and (result["exit_code"] == 0) == result["status"].endswith(" pass"),
                        f"Unsubstantiated qualification: {requirement}")


def validate(checkpoint, ids):
    current = index(revision(checkpoint["revision"]))
    require(all(checkpoint[key] == current[key] for key in current), "Checkpoint index differs from pinned Git tree")
    validate_records(checkpoint, ids)
    by_revision = {}
    for requirement, review in checkpoint["reviews"].items():
        pinned = review["revision"]
        if pinned == current["revision"]:
            continue
        if pinned not in by_revision:
            by_revision[pinned] = index(pinned)["files"]
        require(not impacted(by_revision[pinned], current["files"], review["scope"]),
                f"Stale evidence requires refresh: {requirement}")


def impacted(old, new, scope):
    paths = scope_files(old, scope) | scope_files(new, scope)
    return sorted(path for path in paths if old.get(path) != new.get(path))


def refresh(previous, current, ids):
    current.update(reviews={}, invalidated=list(previous.get("invalidated", [])))
    for requirement, review in previous.get("reviews", {}).items():
        changed = impacted(previous["files"], current["files"], review["scope"])
        if changed or requirement not in ids:
            current["invalidated"].append({
                "id": requirement, "review": review, "changed": changed,
                "revision": current["revision"],
            })
        else:
            current["reviews"][requirement] = review
    return current


def engineering_blockers(ids, reviews):
    blockers = {}
    for requirement in sorted(ids):
        review = reviews.get(requirement, {})
        implementation = review.get("implementation", "uninspected")
        if implementation == "not applicable":
            continue
        if implementation not in {"implemented", "provider-delegated"}:
            blockers[requirement] = implementation
            continue
        targeted = {}
        for item in review.get("qualification", []):
            if item["status"] in {"targeted pass", "targeted fail"}:
                targeted[item.get("check_id") or item["command"]] = item["status"]
        if not targeted:
            blockers[requirement] = "targeted check pending"
        elif "targeted fail" in targeted.values():
            blockers[requirement] = "targeted fail"
    return blockers


def ancestor(base, head):
    result = subprocess.run(["git", "merge-base", "--is-ancestor", base, head],
                            stdout=subprocess.DEVNULL, check=False)
    if result.returncode not in (0, 1):
        raise subprocess.CalledProcessError(result.returncode, result.args)
    return result.returncode == 0


def focused_reviews(head, ids, prior):
    """Read committed per-ID reviews without rewriting the historical index."""
    reviews = {}
    by_revision = {}
    prefix = FOCUSED_REVIEWS + "/"
    raw = git("ls-tree", "-r", "-z", "--full-tree", head, "--", FOCUSED_REVIEWS)
    for entry in raw.split(b"\0"):
        if not entry:
            continue
        header, raw_path = entry.split(b"\t", 1)
        mode, kind, oid = header.decode().split()
        path = os.fsdecode(raw_path)
        require(path.startswith(prefix) and path.endswith(".json"), f"Invalid focused review path: {path}")
        requirement = path[len(prefix):-5]
        require(requirement in ids and kind == "blob" and mode == "100644",
                f"Unknown or non-regular focused review: {path}")
        review = json.loads(git("cat-file", "blob", oid))
        base = review["revision"]
        require(revision(base) == base and ancestor(base, head),
                f"Focused review must pin an ancestor of the selected commit: {requirement}")
        if requirement in prior:
            require(ancestor(prior[requirement]["revision"], base),
                    f"Focused review predates the existing review: {requirement}")
        by_revision.setdefault(base, {})[requirement] = review
        reviews[requirement] = review

    for base, batch in by_revision.items():
        # Absence must still inspect the entire scoped tree, not just the
        # paths a review happens to cite. Positive reviews keep all of
        # their existing structural checks using exact cited/inspected blobs.
        needs_full_inventory = any(row["implementation"] == "confirmed missing"
                                   for row in batch.values())
        selected = None if needs_full_inventory else {
            entry["path"] for row in batch.values()
            for key in ("source", "tests", "integration", "dependencies")
            for entry in row.get(key, [])
        } | {chunk[0] for row in batch.values() for chunk in row.get("inspected", [])}
        validate_records({**index(base, selected), "reviews": batch}, ids)
    return reviews


def review_drift(checkpoint, head, focused=None):
    # Compare tracked path changes, including both sides of a rename. Legacy
    # reviews keep the historical index baseline; focused reviews use their
    # own exact inspected revision, even when it differs from the index.
    focused = focused or {}
    legacy = checkpoint["revision"]
    changed_by_base = {head: set()}
    effective = {**checkpoint["reviews"], **focused}
    drift = {}
    for requirement, review in sorted(effective.items()):
        base = review["revision"] if requirement in focused else legacy
        if base not in changed_by_base:
            changed_by_base[base] = {
                os.fsdecode(path) for path in git(
                    "diff", "--no-ext-diff", "--no-renames", "--ignore-submodules=none",
                    "--name-only", "-z", base, head, "--"
                ).split(b"\0") if path
            }
        changed = sorted(path for path in changed_by_base[base] if in_scope(path, review["scope"]))
        if changed:
            drift[requirement] = changed
    return drift


def summary(checkpoint, ids, *, focused=None):
    focused = focused or {}
    reviews = {**checkpoint["reviews"], **focused}
    head = revision("HEAD")
    unrefreshed = review_drift(checkpoint, head, focused)
    def by_state(records):
        return {
            status: sorted(requirement for requirement in ids
                           if records.get(requirement, {}).get("implementation", "uninspected") == status)
            for status in sorted(IMPLEMENTATION)
        }

    by_status = by_state(reviews)
    covered = {tuple(chunk) for review in reviews.values() for chunk in review.get("inspected", [])}
    blockers = engineering_blockers(ids, reviews)
    blockers.update({requirement: "checkpoint refresh required" for requirement in unrefreshed})
    qualification = {
        requirement: reviews.get(requirement, {}).get("qualification") or [{"status": "not run"}]
        for requirement in sorted(ids)
    }
    return {
        "revision": checkpoint["revision"],
        "head_revision": head,
        "reviews_needing_refresh": unrefreshed,
        "focused_review_revisions": {key: row["revision"] for key, row in sorted(focused.items())},
        "engineering_gate": {
            "status": "open" if blockers else "complete",
            "blockers": blockers,
        },
        "objects_by_kind": dict(Counter(item["kind"] for item in checkpoint["files"].values())),
        "exclusions": {path: item["excluded"] for path, item in checkpoint["files"].items()
                       if "excluded" in item and item["kind"] != "tree"},
        "unresolved_paths": sorted(
            path for path, item in checkpoint["files"].items() if item["kind"] == "commit"
        ),
        "chunks": sum(len(item.get("chunks", [])) for item in checkpoint["files"].values()),
        "inspected_chunks": len(covered),
        # Retain the pinned historical view for existing callers. Today's
        # work queue must not promote an affected old finding into a build task.
        "implementation": by_state(checkpoint["reviews"]),
        "current_implementation": {
            **{status: [item for item in rows if item not in unrefreshed]
               for status, rows in by_status.items()},
            "refresh required": sorted(unrefreshed),
        },
        "engineering_backlog": {
            requirement: {
                "gap": reviews[requirement].get("gap", reviews[requirement]["rationale"]),
                "blockers": reviews[requirement].get("blockers", []),
            }
            for requirement in by_status["confirmed missing"] + by_status["partial"]
            if requirement not in unrefreshed
        },
        # Keep historical qualification for existing consumers and expose a
        # separate HEAD-aware view. A stale pass is not a new failed test.
        "qualification": {
            requirement: checkpoint["reviews"].get(requirement, {}).get("qualification") or [{"status": "not run"}]
            for requirement in sorted(ids)
        },
        "current_qualification": {
            requirement: ([{"status": "refresh required", "changed_paths": unrefreshed[requirement]}]
                          if requirement in unrefreshed else evidence)
            for requirement, evidence in qualification.items()
        },
    }


def trace_queue(checkpoint, register, selected=None, *, head=None, closeout=None, focused=None):
    if selected is not None:
        require(any(row["id"] == selected for row in register["requirements"]),
                "Unknown requirement ID: " + selected)
    files = checkpoint["files"]
    focused = focused or {}
    reviews = {**checkpoint["reviews"], **focused}
    queue = {}
    head = head or revision("HEAD")
    drift = review_drift(checkpoint, head, focused)
    for row in register["requirements"]:
        requirement = row["id"]
        if selected is not None and requirement != selected:
            continue
        saved = reviews.get(requirement, {})
        changed = drift.get(requirement)
        has_review = saved.get("implementation", "uninspected") != "uninspected"
        if selected is None and not changed and has_review:
            continue
        lead = row.get("historical_lead", {})
        paths = {}
        for reference in lead.get("paths", []):
            path = reference if reference in files else re.sub(r":\d+(?:-\d+)?$", "", reference)
            paths[reference] = path
        queue[requirement] = {
            "title": row["title"],
            "historical_status": lead.get("status"),
            "queue_reason": "refresh required" if changed else ("current review" if has_review else "uninspected"),
            "next_action": (
                "Review the changed paths at the selected revision before treating this finding as a build task."
                if changed else (None if has_review else lead.get("action"))
            ),
            "changed_since_checkpoint": changed or [],
            "pinned_paths": {path: files[path]["oid"] for path in sorted(set(paths.values())) if path in files},
            "historical_locations": {
                reference: path for reference, path in paths.items() if reference != path
            },
            "unresolved_historical_paths": [reference for reference, path in paths.items() if path not in files],
            "saved_searches": reviews.get(requirement, {}).get("searches", []),
        }
        if requirement in focused:
            queue[requirement]["focused_review"] = {
                "path": f"{FOCUSED_REVIEWS}/{requirement}.json",
                "revision": focused[requirement]["revision"],
            }
        if closeout is not None:
            queue[requirement]["committed_checklist"] = {
                "revision": head,
                "path": CHECKLIST,
                "rows": [{"historical_id": number, **closeout[number]}
                         for number in row.get("historical_ids", []) if number in closeout],
                "qualification_inferred": False,
            }
    return queue


def search_arguments(checkpoint, pattern, paths, at=None):
    # Resolve a requested ref up front so selection is pinned and a ref is
    # never interpolated as an option. Existing searches default to the index.
    commit = revision(at) if at is not None else checkpoint["revision"]
    return ["git", "grep", "-nI", "-E", "-e", pattern, commit, "--", *paths]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("seed", "refresh", "validate", "status", "search", "queue"))
    parser.add_argument("value", nargs="?", help="Revision for refresh; regex for search; optional ID for queue")
    parser.add_argument("--at", help="Search or inspect the queue at a Git revision without changing the checkpoint")
    parser.add_argument("paths", nargs="*", help="Git pathspecs for search")
    args = parser.parse_args()
    require(args.at is None or args.command in {"search", "queue"}, "--at is only supported by search and queue")
    require(args.command == "search" or not args.paths, "Git pathspecs are only supported by search")
    os.chdir(os.fsdecode(git("rev-parse", "--show-toplevel").rstrip(b"\n")))
    if args.command == "seed":
        require(not Path(REGISTER).exists(), "Current register already exists")
        write(REGISTER, seed())
        return
    register = read(REGISTER)
    ids = register_ids(register)
    checkpoint = read(CHECKPOINT) if Path(CHECKPOINT).exists() else None
    if checkpoint is not None:
        prior_ids = ids | set(checkpoint["reviews"]) if args.command == "refresh" else ids
        validate(checkpoint, prior_ids)
    if args.command == "refresh":
        current = index(revision(args.value or "HEAD"))
        updated = refresh(checkpoint or {"files": {}}, current, ids)
        validate_records(updated, ids)
        write(CHECKPOINT, updated)
    else:
        require(checkpoint is not None, "Run refresh to initialize the checkpoint")
        if args.command == "status":
            head = revision("HEAD")
            focused = focused_reviews(head, ids, checkpoint["reviews"])
            print(json.dumps(summary(checkpoint, ids, focused=focused), indent=2))
        elif args.command == "queue":
            head = revision(args.at or "HEAD")
            focused = focused_reviews(head, ids, checkpoint["reviews"])
            print(json.dumps(trace_queue(
                checkpoint, register, args.value, head=head, closeout=tracked_closeout_at(head), focused=focused,
            ), indent=2))
        elif args.command == "search":
            require(args.value, "Supply a search expression")
            raise SystemExit(subprocess.call(search_arguments(
                checkpoint, args.value, args.paths, args.at,
            )))
        else:
            focused = focused_reviews(revision("HEAD"), ids, checkpoint["reviews"])
            print(f"Validated {len(ids)} requirement IDs at {checkpoint['revision']}"
                  f" ({len(focused)} committed focused reviews)")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, KeyError, TypeError) as error:
        raise SystemExit(f"Engineering evidence: {error}")
