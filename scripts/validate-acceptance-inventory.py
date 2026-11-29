#!/usr/bin/env python3
"""Validate the historical 135-item acceptance inventory, not feature completion.

Reference: Supabase-Source-Code-Reference/docker/tests/test-upgrades-manifest.sh
(blob 4fa6a3e2e67b87048d5b82057afa84a96c3e81ea; Apache-2.0).
Adapt its fail-closed manifest validation pattern; no upstream code copied.
"""
import argparse
import csv
import re
from pathlib import Path

COLUMNS = (
    "requirement_number", "requirement", "revision",
    "implementation_classification", "evidence_paths", "evidence_statement",
    "outstanding_verification", "qualification_status",
)

def validate(register, ledger):
    expected = {}
    for line in register.read_text(encoding="utf-8").splitlines():
        match = re.fullmatch(r"(\d+)\. \[[ xX]\] (.+)", line)
        if match:
            number, title = match.groups()
            if number in expected:
                raise ValueError(f"Duplicate register ID: {number}")
            expected[number] = title
    if set(expected) != {str(i) for i in range(1, 136)}:
        raise ValueError("Register must contain exactly the original IDs 1–135")
    seen = set()
    with ledger.open(encoding="utf-8", newline="") as handle:
        rows = csv.DictReader(handle, strict=True)
        if tuple(rows.fieldnames or ()) != COLUMNS:
            raise ValueError("Unexpected historical ledger columns")
        for row in rows:
            if None in row or any(not (row.get(key) or "").strip() for key in COLUMNS):
                raise ValueError(f"Missing or extra ledger fields at line {rows.line_num}")
            number = row["requirement_number"]
            if number in seen:
                raise ValueError(f"Duplicate ledger ID: {number}")
            if expected.get(number) != row["requirement"]:
                raise ValueError(f"Unknown or mismatched requirement: {number}")
            if not re.fullmatch(r"[0-9a-f]{40}", row["revision"]):
                raise ValueError(f"Invalid evidence revision: {number}")
            seen.add(number)
    if seen != set(expected):
        raise ValueError(f"Missing requirements: {sorted(set(expected) - seen, key=int)}")
    return len(seen)

def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--register", type=Path, default=root / "docs/authentication-capability-register.md")
    parser.add_argument("--ledger", type=Path, default=root / "docs/engineering/requirements-135-evidence-ledger.csv")
    args = parser.parse_args()
    try:
        count = validate(args.register, args.ledger)
    except (OSError, ValueError, csv.Error) as exc:
        parser.exit(1, f"Acceptance inventory validation failed: {exc}\n")
    print(f"{count}/135 requirements accounted for; implementation and qualification NOT certified.")

if __name__ == "__main__":
    main()
