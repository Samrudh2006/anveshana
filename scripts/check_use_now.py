#!/usr/bin/env python3
"""Use now has to land on a real run.

The landing page has one call to action: a subject box and a Use now button. It
posted ?subject= and nothing else, so pressing it with an empty box opened the
console with no subject and the console - correctly - ran nothing. The front door
looked alive and did nothing, which is worse than a missing button.

This guard is about the join between the two pages, which is why it reads both:
the landing form has to be able to reach the console, the console has to read a
parameter the form actually posts, and that parameter has to end in a real lookup
of a subject the tool itself advertises. A button that lands on an empty subject
fails here.

    python3 scripts/check_use_now.py            # check the repository
    python3 scripts/check_use_now.py --self-test # prove the guard fails when the join breaks
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import sys
import tempfile
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "index.html")
SCRIPT = os.path.join(ROOT, "assets", "app.js")
LABEL = "use now"


class Form(HTMLParser):
    """The forms on a page, with their action and the controls inside them."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.forms: list[dict] = []
        self._open: dict | None = None
        self._label: str = ""

    def handle_starttag(self, tag: str, attrs) -> None:
        a = {k: (v or "") for k, v in attrs}
        if tag == "form":
            self._open = {"action": a.get("action", ""), "method": a.get("method", "get"),
                          "controls": [], "text": "", "line": self.getpos()[0]}
            self.forms.append(self._open)
            return
        if self._open is None:
            return
        if tag == "input":
            self._open["controls"].append({"tag": "input", "type": a.get("type", "text").lower(),
                                           "name": a.get("name", ""), "value": a.get("value", ""),
                                           "placeholder": a.get("placeholder", "")})
        elif tag == "button":
            self._open["controls"].append({"tag": "button", "type": a.get("type", "submit").lower(),
                                           "name": a.get("name", ""), "value": a.get("value", ""),
                                           "text": ""})
            self._label = "button"

    def handle_data(self, data: str) -> None:
        if self._open is None:
            return
        self._open["text"] += data
        if self._label == "button" and self._open["controls"]:
            self._open["controls"][-1]["text"] += data

    def handle_endtag(self, tag: str) -> None:
        if tag == "form":
            self._open = None
        if tag == "button":
            self._label = ""


def _submit_label(form: dict) -> str:
    for c in form["controls"]:
        if c["tag"] == "button" and c["type"] == "submit":
            return c.get("text", "").strip().lower()
    return ""


def _function_body(source: str, name: str) -> str:
    """The body of `function name(...) {...}`, brace-matched."""
    at = source.find("function %s(" % name)
    if at == -1:
        return ""
    start = source.find("{", at)
    if start == -1:
        return ""
    depth = 0
    for i in range(start, len(source)):
        if source[i] == "{":
            depth += 1
        elif source[i] == "}":
            depth -= 1
            if depth == 0:
                return source[start:i + 1]
    return ""


def _params_read(source: str) -> set:
    """Query parameters the console reads: params.get('x') / params.has('x')."""
    return set(re.findall(r"params\.(?:get|has)\(\s*['\"]([^'\"]+)['\"]", source))


def check(page: str = PAGE, script: str = SCRIPT) -> list[str]:
    problems: list[str] = []
    with open(page, encoding="utf-8") as fh:
        markup = fh.read()
    with open(script, encoding="utf-8") as fh:
        source = fh.read()

    parser = Form()
    parser.feed(markup)
    labelled = [f for f in parser.forms if _submit_label(f) == LABEL]
    if len(labelled) != 1:
        problems.append("%s has %d forms whose submit control says %r; expected exactly one"
                        % (os.path.relpath(page, ROOT), len(labelled), LABEL.title()))
        return problems
    form = labelled[0]
    at = "line %d" % form["line"]

    # 1. the form reaches a page that exists
    action = form["action"].strip()
    target = action.split("?")[0].split("#")[0]
    if not target or target.startswith(("#", "javascript:", "http://", "https://", "//")):
        problems.append("%s: Use now posts to %r, which is not the console page" % (at, action))
    else:
        resolved = os.path.normpath(os.path.join(os.path.dirname(page), target))
        if not os.path.exists(resolved):
            problems.append("%s: Use now posts to %s, which does not exist" % (at, target))

    # 2. the console reads the parameters this form posts
    posted = {c["name"] for c in form["controls"] if c["name"]}
    read = _params_read(source)
    if posted and not (posted & read):
        problems.append("%s: Use now posts %s and the console reads %s; they share no parameter"
                        % (at, sorted(posted), sorted(read)))

    # 3. the form cannot land on an empty subject: either the box is pre-filled, or
    #    a posted parameter the console honours carries a non-empty value.
    subject = next((c for c in form["controls"] if c["name"] in ("subject", "q")), None)
    if subject is None:
        problems.append("%s: Use now has no subject field" % at)
    prefilled = bool(subject and subject["value"].strip())
    fallback = [c for c in form["controls"]
                if c["type"] == "hidden" and c["name"] in read and c["value"].strip()]
    if not prefilled and not fallback:
        problems.append("%s: Use now can post an empty subject - the box has no default and "
                        "no hidden parameter the console honours carries one" % at)

    # 4. the console has a default subject and autoRun uses it
    default = re.search(r"DEFAULT_SUBJECT\s*=\s*['\"]([^'\"]*)['\"]", source)
    if not default or not default.group(1).strip():
        problems.append("the console defines no non-empty DEFAULT_SUBJECT, so ?run=1 has nothing to run")
    else:
        value = default.group(1).strip()
        body = _function_body(source, "autoRun")
        if not body:
            problems.append("the console has no autoRun(), so a link with a subject runs nothing")
        else:
            if "DEFAULT_SUBJECT" not in body:
                problems.append("autoRun() never falls back to DEFAULT_SUBJECT; an empty subject still runs nothing")
            if not re.search(r"runLookup\(", body):
                problems.append("autoRun() resolves a subject but never calls runLookup()")
            if "params.has('run')" not in body and 'params.has("run")' not in body:
                problems.append("autoRun() does not read the run flag, so a hidden run=1 is ignored")
        # 5. the default is a subject the tool advertises as runnable
        if 'data-example="%s"' % value not in source:
            problems.append("DEFAULT_SUBJECT %r is not one of the tool's own one-click examples" % value)

    # 6. the console's own submit does not return in silence on an empty box
    submit = re.search(r"form\.addEventListener\(\s*['\"]submit['\"].*?\n  \}", source, re.S)
    if submit:
        body = submit.group(0)
        if re.search(r"if\s*\(\s*!\s*(?:value|typed|\$\(['\"]#q['\"]\)\.value\.trim\(\))\s*\)\s*return", body):
            problems.append("the console's Investigate returns in silence when the box is empty")
        if "DEFAULT_SUBJECT" not in body:
            problems.append("the console's Investigate does not fall back to DEFAULT_SUBJECT on an empty box")
    else:
        problems.append("the console has no submit handler on the lookup form")

    return problems


def self_test() -> int:
    """Break the join five ways and require the guard to reject each one."""
    with open(PAGE, encoding="utf-8") as fh:
        page = fh.read()
    with open(SCRIPT, encoding="utf-8") as fh:
        script = fh.read()

    hidden = re.search(r'[ \t]*<input type="hidden" name="run" value="1">\n', page)
    mutations = []
    if hidden:
        mutations.append(("no hidden run=1 on the form", page[:hidden.start()] + page[hidden.end():], script))
    mutations.append(("Use now posts to #",
                      page.replace('action="./app.html"', 'action="#"'), script))
    mutations.append(("the console has no default subject",
                      page, script.replace("const DEFAULT_SUBJECT = 'example.com';", "const DEFAULT_SUBJECT = '';")))
    mutations.append(("autoRun ignores the run flag",
                      page, script.replace("asked || (params.has('run') ? DEFAULT_SUBJECT : '')", "asked")))
    mutations.append(("Investigate returns in silence on an empty box", page,
                      script.replace("      const typed = box.value.trim();\n      const value = typed || DEFAULT_SUBJECT;\n      if (!typed) box.value = value;",
                                     "      const value = box.value.trim();\n      if (!value) return;")))

    failures = 0
    work = tempfile.mkdtemp()
    try:
        os.makedirs(os.path.join(work, "assets"), exist_ok=True)
        for label, broken_page, broken_script in mutations:
            with open(os.path.join(work, "index.html"), "w", encoding="utf-8") as fh:
                fh.write(broken_page)
            with open(os.path.join(work, "app.html"), "w", encoding="utf-8") as fh:
                fh.write("<html></html>")
            with open(os.path.join(work, "assets", "app.js"), "w", encoding="utf-8") as fh:
                fh.write(broken_script)
            found = check(os.path.join(work, "index.html"), os.path.join(work, "assets", "app.js"))
            if found:
                print("ok   rejected: %s" % label)
            else:
                failures += 1
                print("FAIL not rejected: %s" % label, file=sys.stderr)
        # and the repository as it stands has to pass, or the guard rejects everything
        if check():
            failures += 1
            print("FAIL the guard rejects the repository as it stands", file=sys.stderr)
        else:
            print("ok   accepted: the repository as it stands")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    if failures:
        print("\n%d of the self-test's cases are wrong" % failures, file=sys.stderr)
        return 1
    print("\nall %d self-test cases behave" % (len(mutations) + 1))
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    problems = check()
    for problem in problems:
        print("FAIL %s" % problem)
    if problems:
        print("\n%d problem(s) in the Use now path" % len(problems))
        return 1
    print("ok   Use now reaches the console, and an empty box still runs %s"
          % re.search(r"DEFAULT_SUBJECT\s*=\s*['\"]([^'\"]+)['\"]",
                      open(SCRIPT, encoding="utf-8").read()).group(1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
