"""The stamp names the newest commit that changed something a reader reads - not itself.

anveshana is served from the branch, so the stamp is committed, and a committed stamp is a change
to a published file. Without the rule below the derivation would always name the stamp commit, the
stamp would name nothing but itself, and every test written against it would pass.

Two cases are the whole rule, and the first is the one that fails silently if it is missing:
a stamp-only commit must not move the name, and a real published change must.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

import published  # noqa: E402


def run(repo, *args):
    subprocess.run(["git", "-C", repo] + list(args), check=True, capture_output=True)
    return subprocess.run(["git", "-C", repo, "rev-parse", "HEAD"],
                          capture_output=True, text=True).stdout.strip()


class StampNamesTheRealChange(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        run(self.repo, "init", "-q")
        run(self.repo, "config", "user.name", "t")
        run(self.repo, "config", "user.email", "t@example.com")
        self.write("index.html", "<html><head></head><body>one</body></html>\n")
        self.write("system.js", "// one\n")
        self.first = run(self.repo, "add", "-A") or run(self.repo, "commit", "-q", "-m", "first")
        self.first = subprocess.run(["git", "-C", self.repo, "rev-parse", "HEAD"],
                                    capture_output=True, text=True).stdout.strip()
        self.here = os.getcwd()
        os.chdir(self.repo)

    def tearDown(self):
        os.chdir(self.here)
        self.tmp.cleanup()

    def write(self, name, text):
        with open(os.path.join(self.repo, name), "w", encoding="utf-8") as handle:
            handle.write(text)

    def commit(self, message):
        subprocess.run(["git", "-C", self.repo, "add", "-A"], check=True, capture_output=True)
        subprocess.run(["git", "-C", self.repo, "commit", "-q", "-m", message], check=True,
                       capture_output=True)
        return subprocess.run(["git", "-C", self.repo, "rev-parse", "HEAD"],
                              capture_output=True, text=True).stdout.strip()

    def test_a_stamp_only_commit_does_not_move_the_name(self):
        real = self.commit("a real change to a published file")  # via system.js below
        self.write("system.js", "// two\n")
        real = self.commit("a real change")
        self.assertEqual(published.newest_published_commit(root=self.repo), real)
        # Now the stamp commit: the tag in the page and build.json, nothing else.
        published.write(real, root=self.repo)
        stamp_commit = self.commit("stamp")
        self.assertNotEqual(stamp_commit, real)
        self.assertEqual(published.newest_published_commit(root=self.repo), real,
                         "the stamp commit named itself instead of the change it describes")

    def test_a_real_published_change_moves_the_name(self):
        self.write("system.js", "// two\n")
        real = self.commit("a real change")
        self.assertEqual(published.newest_published_commit(root=self.repo), real)
        self.write("system.js", "// three\n")
        newer = self.commit("another real change")
        self.assertEqual(published.newest_published_commit(root=self.repo), newer)


if __name__ == "__main__":
    unittest.main()
