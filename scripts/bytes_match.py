#!/usr/bin/env python3
"""Compare content, not bytes, when the difference is the checkout's line endings.

A file in the working tree on Windows holds CRLF; the same file's blob in a commit holds
LF; the file Pages serves holds LF. A guard that hashes both sides and compares hex digests
therefore reports a difference that is not one, and it does so only on the leg nobody runs
locally. ioctrace fixed this in its build stamp and wrote the same fault again four hours
later in a new guard, which is why this is a module with tests rather than a line in each
place that needed it.

    from bytes_match import same_content
    if not same_content(served, mine): ...

Text is compared with CRLF normalised to LF on both sides. A file with a NUL in its first
8 KB is treated as binary and compared byte for byte, so a PNG is never normalised into
something a reader does not download.
"""

from __future__ import annotations

NUL_SCAN = 8192


def is_text(data: bytes) -> bool:
    return b"\0" not in data[:NUL_SCAN]


def content_hash(data: bytes) -> str:
    """The sha256 of a file's content, with line endings normalised for text.

    A hash recorded in a committed file is compared against a tree in someone else's
    checkout. Hashing raw bytes makes that comparison depend on whether their git wrote
    CRLF, which is how a Windows clone reads every recorded hash as stale.
    """
    import hashlib
    if is_text(data):
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()


def same_content(a: bytes, b: bytes) -> bool:
    """True when two byte strings are the same file up to line endings."""
    if a == b:
        return True
    if not is_text(a) or not is_text(b):
        return False
    return a.replace(b"\r\n", b"\n") == b.replace(b"\r\n", b"\n")
