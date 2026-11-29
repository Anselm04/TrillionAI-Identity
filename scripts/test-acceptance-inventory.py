import csv
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("validator", Path(__file__).with_name("validate-acceptance-inventory.py"))
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)

class AcceptanceInventoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.register = Path(self.tmp.name) / "register.md"
        self.ledger = Path(self.tmp.name) / "ledger.csv"
        self.register.write_text("".join(f"{i}. [ ] Requirement {i}\n" for i in range(1, 136)), encoding="utf-8")
        self.rows = [[str(i), f"Requirement {i}", "a"*40, "partial", "file", "evidence", "pending", "not_run"] for i in range(1, 136)]

    def write(self):
        with self.ledger.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(validator.COLUMNS)
            writer.writerows(self.rows)

    def test_complete(self):
        self.write()
        self.assertEqual(validator.validate(self.register, self.ledger), 135)

    def test_missing(self):
        self.rows.pop()
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

    def test_duplicate(self):
        self.rows.append(self.rows[0])
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

    def test_mismatched_title(self):
        self.rows[0][1] = "Wrong"
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

    def test_truncated_row(self):
        self.rows[0].pop()
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

    def test_invalid_revision(self):
        self.rows[0][2] = "main"
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

    def test_duplicate_register(self):
        with self.register.open("a", encoding="utf-8") as f:
            f.write("1. [ ] Duplicate\n")
        self.write()
        with self.assertRaises(ValueError):
            validator.validate(self.register, self.ledger)

if __name__ == "__main__":
    unittest.main()
