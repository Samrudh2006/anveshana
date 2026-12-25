(async () => {
  const text = "name: page-numbers\n\n# The page's figures are checked against the records that state them, not\n# against themselves: every number on the page must be a value ACCURACY.md or\n# FACTS.md states, every \"N/M\" a pair they produce, and a precision, recall or\n# scored-count claim is checked beside its own words.\n#\n# python3 scripts/check_page.py            the guard, 159 checks\n# python3 -m unittest tests.test_page_numbers   the seven break tests\n\non:\n  push:\n    branches: [main]\n  pull_request:\n  workflow_dispatch:\n\njobs:\n  page-numbers:\n    name: the page's numbers are the ones the records state\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Every figure on the page is one the records state\n        run: python3 scripts/check_page.py\n      - name: The guard catches a wrong figure, seven ways\n        run: python3 -m unittest tests.test_page_numbers\n";
  const el = document.querySelector('.cm-content') || document.querySelector('textarea');
  if (!el) return 'no editor';
  el.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 1200));
  const body = document.querySelector('.cm-content');
  return body ? body.innerText.slice(0, 100) : 'no content';
})()
