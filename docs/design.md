GATE: PASS

# Tzu Contracts public page review

The local software page passed the second review with two manual waivers and zero open failures. This review covers the public sample page. Live installation and permission checks are tracked in the [development site checklist](../tests/live/roundtrip.md).

## Manual review

- **one-section** on `#requests`. The desktop view has a single two-pane request inspector. The section title and explanation sit above it. The headings and controls inside the panel belong to the selected request.
- **no-visual** on the mobile hero. At 390 × 844 the scenario panel measures 342 × 331 and occupies 34% of the screen. The checker counted only the chart SVG. The controls, rate, chart and key work together as one visual.

## Design and copy

The split opening pairs a renewal question with a working comparison. The Soot and lime palette makes the action easy to find on a dark background. Green and coral distinguish outcomes with counts and labels beside them. Epilogue carries the headlines and JetBrains Mono aligns the numbers. Fonts, mark and diagrams are local.

The page uses a sand texture, a light counteroffer section, rounded buttons and a column footer. The pointer effect on the counteroffer heading respects reduced motion. The request inspector provides the second interaction. No separate 3D scene is needed.

**Voice** — A support lead walks a colleague through a renewal using short sentences, named services and visible fractions.

The copy check flagged Northwind as a common example name. It stays because the project brief supplies that fictional renewal and the same data drives the tests. Both product and sample names came from the brief. The checker listed no assumed facts. No testimonials, photos, stock frames or new company names were added.

## Results

| Check | Local result |
| --- | --- |
| Consistency | 22 non-blocking warnings, including section spacing, navigation labels, visual size and FAQ headings. Both flagged panels were inspected at their actual sizes. |
| Layout | No findings at 1440 × 900, 1024 × 768, 820 × 1180, 768 × 1024 or 390 × 844. Narrow screens use a request picker. |
| Performance | No failures or broken requests. Roughly 304 KiB transferred on each layout. Two warnings about host CPU load limit the reliability of timings. |
| Isolation | The public build rejects imports from Forge and protected application modules. The demo uses fictional requests in memory. |

## Publication dependencies

- `site/index.html` and `site/src/main.tsx` direct installation actions to setup instructions until `VITE_TZU_INSTALL_URL` has a verified Forge distribution link.
- `site/demo.html` and `site/src/demo.tsx` present a guided scenario. A recorded demonstration is still pending.
- `site/public/share.jpg` is the local preview image. Set the canonical URL and absolute sharing metadata when a production domain exists. Social previews, production network performance and a second-site installation remain unverified.

There is no contact form, placeholder recipient or outstanding photography request.
