# Design notes

One entry per rule this repository learned by getting it wrong. Each names the case
that taught it and the number that makes it concrete. This is not a changelog: if a
rule is not attached to a specific failure, it does not belong here.

## A safety net must not take the feature with it

`html.mo-done` carried `transition:none !important`, and the net that adds `mo-done`
fires 450ms after load. The stagger was fully written: `system.js` set a per-element
`transition-delay` on the hero rows, the table rows, the steps and the source list,
and 27 elements on the page carried one.

All 27 computed to `0s`. The reveal had never been visible to anyone, on any page
load, because a rule added so that a capture could never catch a half-faded block
also removed the transitions that made the block appear. Nothing was missing;
something else was doing its job too well.

The net still forces the finished state. It does not touch `transition`. If you add
another net, ask what it switches off on the way past.

## A chart prints its numbers; it does not animate them into place

The check matrix and the cost chain draw committed values and are static. The only
motion in either drawing is a slow opacity pulse on the connector arrows, which
carry no number. An animated chart is a chart whose numbers are unreadable for as
long as the animation runs, and unreadable forever if the animation never starts.

## A blank band is only blank if nothing is painted in it

A gap measure that counted text nodes and `img`/`svg` tags reported a 140px blank
band between the chart legend and the note under it. The space holds the per-service
bar chart, drawn as `span.trk` tracks with `i` fills: no text, no media tag, twelve
painted bars.

Count painted elements: a non-transparent background, a border, or an
`i`/`img`/`svg`/`canvas`/`hr`/`input`/`button`. The reverse matters too. A stretched
grid item with a transparent background paints nothing, so the 68px its box adds
below the shortest column is not a band a reader sees.

## Rendered width over natural width is the readability number

The modules screenshot is a 1440px capture. It rendered 260px wide at a phone
viewport, a scale of 0.18, so its 12px text arrived at about 2px. The file loaded,
the box was non-zero, the alt text was there, contrast passed and nothing
overflowed: every check this repository runs said the image was fine.

Compute rendered width divided by natural width per viewport, because `<picture>`
can serve a different file at each. Under about 0.6 a capture of text is not
evidence. The fix is a real capture at that width, never a smaller box.

## Hiding an element at a breakpoint is a page a phone reader does not get

The register band was `display:none` under 640px, called a responsive choice. It is
artwork with no text to read, so hiding it bought nothing, and it made the band the
one image on the page that rendered 0x0 at a phone viewport, which is also what a
broken image looks like to a checker. It keeps its place at every width now and
crops taller instead.

## An exclusion list is hand-written; an enumeration is derived

`scripts/check_all.py` discovers guards by glob, because its job is to be complete
and a derived list cannot be incomplete. The profiles that exclude guards carry
their allow-lists written out by hand, because their job is to be deliberate: a
derived allow-list can never disagree with the table it is derived from, so it can
never fail, so it is not a guard.

Adding a second exclusion fails the run and names the constant to edit.

## Four wrapped cells in the evidence table is the decision, not a defect

The table's three columns were sized 30 / 34 / 36 per cent regardless of what they held, so
the measure column carried 317 px of width for text that never exceeded 202 and six of nine
rows wrapped for no reason. It is 22 / 40 / 38 now and four rows still wrap.

Those four are the four longest strings in the table: the ten-item DNS record list, the
app-size figure with its byte count and "both vendored libraries included", and two source
citations. Their natural widths are roughly 430, 400, 380 and 350 px against a 1056 px table
with 42 px of cell padding, so 216 px for the measure labels plus all four does not fit - one
or two must wrap at any split.

Measured on the served page at 1440: 26 / 28 / 46 wraps five, 21 / 42 / 37 wraps five,
20 / 40 / 40 wraps four, 22 / 40 / 38 wraps four. Only the last two leave every measure label
on one line, which was the fault worth fixing.

The alternative was to shorten the two long citations ("plus the two oracles of 30 December"
dropped) and reach two wraps. Rejected: a wrap in a source cell costs a reader one line, and a
shortened citation costs them the ability to check the number. If a future pass wants two
wraps, this is the trade it has to argue with.
