"""The comparison that must not depend on which checkout it runs in.

Three cases, each one a leg of the same fault: a CRLF tree against an LF blob is the same
content, a real difference is still a difference, and a binary is compared as it is.
"""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from bytes_match import same_content, is_text  # noqa: E402


class BytesMatchTests(unittest.TestCase):
    def test_crlf_tree_matches_lf_blob(self):
        self.assertTrue(same_content(b"line one\r\nline two\r\n", b"line one\nline two\n"))

    def test_a_real_difference_is_still_a_difference(self):
        self.assertFalse(same_content(b"144 checks\r\n", b"145 checks\n"))

    def test_a_binary_is_compared_as_it_is(self):
        png = bytes.fromhex("89504e470d0a1a0a") + b"\x00\r\n\x00"
        self.assertFalse(is_text(png))
        self.assertTrue(same_content(png, png))
        self.assertFalse(same_content(png, png.replace(b"\r\n", b"\n")))


if __name__ == "__main__":
    unittest.main()
