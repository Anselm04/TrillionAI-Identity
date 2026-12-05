#!/usr/bin/env python3
"""Copy only pinned regular Git blobs into an empty qualification directory."""

import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys


def snapshot(repository: Path, revision: str, component: str, destination: Path) -> int:
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("An exact Git revision is required.")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", component):
        raise ValueError("A single tracked component directory is required.")
    if destination.exists():
        raise ValueError("Qualification destination must not already exist.")

    def git(*args: str) -> bytes:
        return subprocess.check_output(["git", "-C", str(repository), *args])

    if git("rev-parse", "--verify", revision + "^{commit}").decode().strip() != revision:
        raise ValueError("Qualification revision is not the exact commit.")
    prefix = PurePosixPath(component)
    entries = []
    for raw in git("ls-tree", "-r", "-z", "--full-tree", revision, "--", component).split(b"\0"):
        if not raw:
            continue
        attrs, source = raw.split(b"\t", 1)
        mode, kind, oid = attrs.decode("ascii").split()
        path = PurePosixPath(os.fsdecode(source))
        if (kind != "blob" or mode not in {"100644", "100755"} or
            path.is_absolute() or ".." in path.parts or len(path.parts) < 2 or path.parts[0] != component):
            raise ValueError("Qualification accepts only tracked regular component files.")
        entries.append((path.relative_to(prefix), mode, oid))
    if not entries:
        raise ValueError("No tracked files found for the qualification component.")
    destination.mkdir(parents=True)
    for path, mode, oid in entries:
        data = git("cat-file", "blob", oid)
        if hashlib.sha1(f"blob {len(data)}\0".encode("ascii") + data).hexdigest() != oid:
            raise ValueError("Qualification blob does not match its Git object ID.")
        target = destination.joinpath(*path.parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        target.chmod(0o755 if mode == "100755" else 0o644)
    return len(entries)


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit("Usage: materialize-qualification-tree.py repo exact-commit component destination")
    try:
        count = snapshot(Path(sys.argv[1]), sys.argv[2], sys.argv[3], Path(sys.argv[4]))
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error)) from None
    print(f"Materialized {count} tracked files at {sys.argv[2]} ({sys.argv[3]}).")
