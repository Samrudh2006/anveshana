"""The page's numbers are the ones ACCURACY.md and FACTS.md record.

Run: python3 -m unittest tests.test_page_numbers (or python3 scripts/check_page.py).
CI needs a step for it: anveshana's workflows run node tests only, so this file is
inert until `python3 scripts/check_page.py` is added to a job.
"""
import os
import subprocess
import sys
import tempfile
import unittest


class PageNumberTests(unittest.TestCase):
    def setUp(self):
        self.root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.page_path = os.path.join(self.root, "index.html")
        self.page = open(self.page_path, encoding="utf-8").read()

    def guard(self, page=None):
        cmd = [sys.executable, os.path.join(self.root, "scripts", "check_page.py")]
        if page:
            cmd += ["--page", page]
        return subprocess.run(cmd, cwd=self.root, capture_output=True, text=True)

    def broken_page(self, broken):
        """Run the guard against a copy of the page, so a real page is never edited."""
        self.assertNotEqual(broken, self.page, "the break changed nothing: the check is untested")
        handle = tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8")
        with handle:
            handle.write(broken)
        try:
            return self.guard(handle.name)
        finally:
            os.unlink(handle.name)

    def assert_fails(self, broken, expected):
        result = self.broken_page(broken)
        self.assertNotEqual(result.returncode, 0, "a broken page passed: " + expected)
        self.assertIn(expected, result.stdout + result.stderr)

    def test_the_page_numbers_match_the_records(self):
        result = self.guard()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_the_guard_fails_when_a_scored_count_moves(self):
        # The first "59 scored" in the file is inside the script-rendered accuracy
        # block, which visible_text strips, so breaking that copy proved nothing:
        # on 27 Dec 2026 this test passed a page that said 97 scored. Break the
        # sentence in the limits list instead, which a reader actually sees, and
        # use a number no recorded figure rounds to (97 is 96.6% rounded).
        self.assertIn("59 scored checks.", self.page)
        self.assert_fails(self.page.replace("59 scored checks.", "98 scored checks.", 1), "98")

    def test_the_guard_fails_when_a_precision_claim_moves(self):
        self.assertIn("Precision is 100%", self.page)
        self.assert_fails(self.page.replace("Precision is 100%", "Precision is 99%", 1), "precision")

    def test_the_guard_fails_when_the_shared_precision_and_recall_figure_moves(self):
        self.assertIn("100% precision and recall", self.page)
        self.assert_fails(self.page.replace("100% precision and recall", "99% precision and recall", 1),
                          "precision")

    def test_the_guard_fails_when_a_recorded_pair_moves(self):
        self.assertIn("12/12", self.page)
        self.assert_fails(self.page.replace("12/12", "12/13", 1), "12/13")

    def test_the_guard_fails_when_a_run_time_moves(self):
        self.assertIn("2.8 s", self.page)
        self.assert_fails(self.page.replace("2.8 s", "2.9 s", 1), "2.9")

    def test_the_guard_fails_on_a_number_no_record_states(self):
        self.assert_fails(self.page.replace("One command, no key", "One command, no key 412", 1), "412")


if __name__ == "__main__":
    unittest.main()
