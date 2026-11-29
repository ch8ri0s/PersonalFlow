# Graph colour proposal — onboarding graph pane

## Decision 2026-11-27

Olivier approved the graph colours on 2026-11-27 after seeing the proposal rendered with two adjustments ("Yes, use adjusted"). These values are now in `DESIGN.md`. Everything below this section is the proposal as it was written, kept as the record. Ratios are against the two ends of the hero gradient, recomputed with the script below.

Light theme

- Contact node fill `#3980BC` (was `#3F88C5`): 3.05 / 4.08.
- Organisation node fill `#328978` (was `#44BBA4`): 3.05 / 4.08.
- Edges, placeholder outlines and dashed edges: `#092C4C` at 55% opacity (was 20% and 30%): 3.14 / 3.49.
- All text on the graph: `#092C4C`: 10.31 / 13.78.
- "You" node: keeps the brand orange fill `#F2994A` with a `#092C4C` label (6.39 on the fill) and gains a 2px `#092C4C` ring. The ring carries the 3:1 requirement (10.31 / 13.78). The orange fill stays under 3:1 (1.61 / 2.16); this is accepted because the ring marks the boundary.
- Helper node (assistant or Ollama): keeps its `card` fill and its orange `#F2994A` stroke and gains a navy ring outside the stroke. The ring carries the contrast; the fill (1.34 / 1.00) and the stroke (1.61 / 2.16) stay under 3:1, which is accepted. The helper's edge is drawn like every other edge, not in orange.

Dark theme

- Node fills unchanged: contact `#6BA3D6` (5.92 / 7.23), organisation `#44BBA4` (6.72 / 8.20).
- Orange unchanged (7.13 / 8.70) and no ring.
- Edges, placeholder outlines and dashed edges: `#E4E9EE` at 40% (was 20% and 30%): 3.24 / 3.33. The helper's edge is drawn like the others.
- Graph text `#E4E9EE`: 12.99 / 15.86.

Both themes: edges are 1px wide, not 1.2px or 1.5px.

What happened to the rows of the proposal table:

- Accepted as proposed: contact node fill, organisation node fill, edge, placeholder outline and dashed edge, label text, helper label on the helper fill, helper node fill (no change), each in light and dark; and every dark row.
- Replaced: the three light orange rows ("You" node fill, helper node stroke, helper dashed edge) and the light "You" label row. The darker orange `#B25B0D` with a light label is superseded and is not a value to use. The "You" fill and the helper stroke stay `#F2994A` with a navy ring, the "You" label stays `#092C4C`, and the helper edge takes the edge value.
- Notes 2 and 4 and the token list under "If accepted" no longer apply where they name `#B25B0D` or the `#FBFBFF` label. In note 6, organisation against "You" fill in light is now 1.89, not 1.13.

Still open (listed in `DESIGN.md`, "Open visual items"): whether the ring is also drawn in dark, density with about 500 contacts at 1px edges, the "You" node on the real graph, and the dark contact node `#6BA3D6` against the app's `--chart-3` `#60A5FA`.

Status: proposal for Olivier, 2026-11-27. Nothing here is in `DESIGN.md` tokens yet.

Decision it answers (2026-11-27): darker marks, same hues. Keep the navy and orange family, and darken nodes, edges and placeholder outlines until each reaches 3:1 in light and dark. Values are computed and shown before they go into `DESIGN.md`.

## How the values were computed

- Ratio: WCAG 2.x relative luminance. Colours with opacity are flattened onto the background first.
- Background: the graph pane sits on the app's `--gradient-hero`. From `origin/dev` `src/renderer/src/styles/globals.css`: light `#C6DFF0` (top left) to `#FBFBFF`; dark `#122338` (top left) to `#060E18`. These match `hero-from`, `hero-to` and their dark twins in `DESIGN.md`. Every stop in between lies between the two ends in luminance, so a mark that passes against both ends passes everywhere on the gradient.
- Each ratio is given against both ends, in the order "top-left end / far end".
- Target: 3:1 for marks (WCAG 1.4.11), 4.5:1 for text (1.4.3).
- Proposed solid colours keep the hue and saturation of the current colour and change lightness only, in steps of 0.5%, until the lower of the two ratios is at least 0.05 above the target. Proposed opacities were raised in 1% steps and then rounded up to the next 5%.

## Proposal

| Mark                                   | Theme | Current                     | Current ratio | Proposed                  | Proposed ratio |
| -------------------------------------- | ----- | --------------------------- | ------------- | ------------------------- | -------------- |
| Contact node fill                      | Light | `#3F88C5`                   | 2.75 / 3.67   | `#3980BC`                 | 3.05 / 4.08    |
| Contact node fill                      | Dark  | `#6BA3D6`                   | 5.92 / 7.23   | no change                 | 5.92 / 7.23    |
| Organisation (company) node fill       | Light | `#44BBA4`                   | 1.71 / 2.29   | `#328978`                 | 3.05 / 4.08    |
| Organisation (company) node fill       | Dark  | `#44BBA4`                   | 6.72 / 8.20   | no change                 | 6.72 / 8.20    |
| "You" node fill                        | Light | `#F2994A`                   | 1.61 / 2.16   | `#B25B0D`                 | 3.46 / 4.63    |
| "You" node fill                        | Dark  | `#F2994A`                   | 7.13 / 8.70   | no change                 | 7.13 / 8.70    |
| "You" label on its fill (text)         | Light | `#092C4C` on `#F2994A`      | 6.39          | `#FBFBFF` on `#B25B0D`    | 4.63           |
| "You" label on its fill (text)         | Dark  | `#092C4C` on `#F2994A`      | 6.39          | no change                 | 6.39           |
| Helper node stroke                     | Light | `#F2994A`                   | 1.61 / 2.16   | `#B25B0D`                 | 3.46 / 4.63    |
| Helper node stroke                     | Dark  | `#F2994A`                   | 7.13 / 8.70   | no change                 | 7.13 / 8.70    |
| Helper node fill                       | Light | `#FBFBFF`                   | 1.34 / 1.00   | no change (see note 3)    | 1.34 / 1.00    |
| Helper node fill                       | Dark  | `#0B1A2B`                   | 1.11 / 1.10   | no change (see note 3)    | 1.11 / 1.10    |
| Helper dashed edge                     | Light | `#F2994A`                   | 1.61 / 2.16   | `#B25B0D`                 | 3.46 / 4.63    |
| Helper dashed edge                     | Dark  | `#F2994A`                   | 7.13 / 8.70   | no change                 | 7.13 / 8.70    |
| Edge                                   | Light | `#092C4C` at 20%            | 1.45 / 1.48   | `#092C4C` at 55%          | 3.14 / 3.49    |
| Edge                                   | Dark  | `#E4E9EE` at 20%            | 1.78 / 1.68   | `#E4E9EE` at 40%          | 3.24 / 3.33    |
| Placeholder outline, dashed edge       | Light | `#092C4C` at 30%            | 1.78 / 1.85   | `#092C4C` at 55%          | 3.14 / 3.49    |
| Placeholder outline, dashed edge       | Dark  | `#E4E9EE` at 30%            | 2.40 / 2.37   | `#E4E9EE` at 40%          | 3.24 / 3.33    |
| Label text (node labels, legend, note) | Light | not set; muted is `#2F6B9D` | 4.10 / 5.48   | `#092C4C` (`nav-fg`)      | 10.31 / 13.78  |
| Label text (node labels, legend, note) | Dark  | not set; muted is `#6BA3D6` | 5.92 / 7.23   | `#E4E9EE` (`nav-fg-dark`) | 12.99 / 15.86  |
| Helper label on the helper fill (text) | Light | `#092C4C` on `#FBFBFF`      | 13.78         | no change                 | 13.78          |
| Helper label on the helper fill (text) | Dark  | `#E4E9EE` on `#0B1A2B`      | 14.36         | no change                 | 14.36          |

Flattened colours of the proposed edge and placeholder values, for reference: light `#5E7D96` at the top-left end and `#76899D` at the far end; dark `#667281` and `#5F666E`.

## What fails today

In light: every mark except the contact node at the far end of the gradient. In dark: edges and placeholder outlines. The dark node fills, the dark "You" node and the dark helper stroke already pass and are left alone.

## Notes for the decision

1. **Dark is made stronger, not darker.** On the dark surface a mark gains contrast by getting lighter. The dark edges and placeholder outlines go from 20% and 30% to 40% opacity of the same colour. This is the one place where "darker" cannot be taken literally.
2. **One orange for three marks.** The "You" fill, the helper stroke and the helper edge all use `#B25B0D` in light. The stroke and edge alone would pass with a slightly lighter `#BE610E` (3.10 / 4.15), but the "You" fill has to be this dark so that its label reaches 4.5:1. One value is simpler than two.
3. **The helper fill is not darkened.** It is the inside of the node and has the same colour as the lightest part of the surface, so it cannot reach 3:1 against it. The 2px stroke is the mark; it reaches 3.46 against the surface and 4.63 against the fill in light, 7.13 and 7.88 in dark.
4. **The "You" label changes colour in light.** Navy on the darker orange is 2.98, under the text floor. The label becomes `#FBFBFF` (4.63). In dark it stays navy on brand orange (6.39).
5. **Edges and placeholder outlines get the same value.** A placeholder is then told apart from a real mark by its dashes and its empty circle, not by being fainter. Where edges cross, opacity adds up and the crossing is darker; ratios above are for a single edge, which is the worst case.
6. **Hue does not separate the node kinds, before or after.** Contact against organisation fill is 1.00 in light after the change (1.60 today) and 1.13 in dark; organisation against "You" is 1.13 in light and 1.06 in dark. Contacts and organisations are told apart by size and by the organisation label; "You" by its label. `DESIGN.md` states this as a rule.
7. **Brand orange stays on the primary button.** `#B25B0D` is for graph marks only. The existing amber `nav-active-bar` (`#C56F13`) is not dark enough for the gradient (2.69 / 3.60).
8. **A mismatch to settle at the same time.** `DESIGN.md` gives the dark contact node as `#6BA3D6` and says it comes from the app's `--chart-3`. On `origin/dev` the dark `--chart-3` is `#60A5FA` (6.24 / 7.62 on the dark gradient). Both pass. The table uses the `DESIGN.md` value.
9. **Non-default palettes are not covered.** Only the default light and dark palette was computed.

## If accepted

`DESIGN.md` would change as follows: `graph-node` to `#3980BC`; `graph-node-company` to `#328978` with a new dark twin `#44BBA4`; new tokens for the graph orange (`#B25B0D`, dark `#F2994A`), the "You" label (`#FBFBFF`, dark `#092C4C`) and the edge and placeholder colours; graph text set in `nav-fg`. "Open visual items" item 1 would close.

## Script output

Run on 2026-11-27 with Python 3. The first block is the search for the smallest passing value; the second block checks the rounded values used in the table above.

```text
Background ends  light: #C6DFF0 (L=0.711) to #FBFBFF (L=0.967)
                 dark:  #122338 (L=0.016) to #060E18 (L=0.004)
Ratios are "against first end / against second end". Target 3.00 for marks, 4.50 for text.

Mark                                     | Theme | Current                                    | Current ratio | Proposed                           | Proposed ratio | Note
Contact node fill                        | light | #3F88C5                                    | 2.75 / 3.67   | #3980BC                            | 3.05 / 4.08    |
Organisation node fill                   | light | #44BBA4                                    | 1.71 / 2.29   | #328978                            | 3.05 / 4.08    |
"You" node fill                          | light | #F2994A                                    | 1.61 / 2.16   | #B25B0D                            | 3.46 / 4.63    |
"You" label on its fill (text)           | light | #092C4C on #F2994A                         | 6.39          | #FBFBFF on #B25B0D                 | 4.63           | text, 4.5
Helper node stroke and helper edge       | light | #F2994A                                    | 1.61 / 2.16   | #BE610E                            | 3.10 / 4.15    |
Helper node fill (card)                  | light | #FBFBFF                                    | 1.34 / 1.00   | keep #FBFBFF                       | 1.34 / 1.00    | interior only; stroke on fill 4.15
Edge                                     | light | #092C4C at 20% (#A0BBCF / #CBD2DB)         | 1.45 / 1.48   | #092C4C at 54% (#607E97 / #788B9E) | 3.09 / 3.40    |
Placeholder outline and dashed edge      | light | #092C4C at 30% (#8DA9BF / #B2BDC9)         | 1.78 / 1.85   | #092C4C at 54% (#607E97 / #788B9E) | 3.09 / 3.40    |
Label text (graph-label, legend, header) | light | not specified (muted #2F6B9D: 4.10 / 5.48) | -             | #092C4C                            | 10.31 / 13.78  | text, 4.5
Helper label on helper fill (text)       | light | #092C4C on #FBFBFF                         | 13.78         | keep                               | 13.78          | text, 4.5
Contact node fill                        | dark  | #6BA3D6                                    | 5.92 / 7.23   | keep #6BA3D6                       | 5.92 / 7.23    |
Organisation node fill                   | dark  | #44BBA4                                    | 6.72 / 8.20   | keep #44BBA4                       | 6.72 / 8.20    |
"You" node fill                          | dark  | #F2994A                                    | 7.13 / 8.70   | keep #F2994A                       | 7.13 / 8.70    |
"You" label on its fill (text)           | dark  | #092C4C on #F2994A                         | 6.39          | #092C4C on #F2994A                 | 6.39           | text, 4.5
Helper node stroke and helper edge       | dark  | #F2994A                                    | 7.13 / 8.70   | keep #F2994A                       | 7.13 / 8.70    |
Helper node fill (card)                  | dark  | #0B1A2B                                    | 1.11 / 1.10   | keep #0B1A2B                       | 1.11 / 1.10    | interior only; stroke on fill 7.88
Edge                                     | dark  | #E4E9EE at 20% (#3C4B5C / #323A43)         | 1.78 / 1.68   | #E4E9EE at 38% (#626E7D / #5A6169) | 3.06 / 3.09    |
Placeholder outline and dashed edge      | dark  | #E4E9EE at 30% (#515E6F / #495058)         | 2.40 / 2.37   | #E4E9EE at 38% (#626E7D / #5A6169) | 3.06 / 3.09    |
Label text (graph-label, legend, header) | dark  | not specified (muted #6BA3D6: 5.92 / 7.23) | -             | #E4E9EE                            | 12.99 / 15.86  | text, 4.5
Helper label on helper fill (text)       | dark  | #E4E9EE on #0B1A2B                         | 14.36         | keep                               | 14.36          | text, 4.5

Extra checks
app --chart-3 dark (#60A5FA) on dark ends: 6.24 / 7.62
light: contact vs organisation fill 1.00; organisation vs "You" fill 1.13
dark: contact vs organisation fill 1.13; organisation vs "You" fill 1.06
nav-active-bar #C56F13 on light ends: 2.69 / 3.60

Rounded values used in the proposal
Edge / placeholder light, #092C4C at 55%: flattened #5E7D96 / #76899D, ratio 3.14 / 3.49
Edge / placeholder dark,  #E4E9EE at 40%: flattened #667281 / #5F666E, ratio 3.24 / 3.33
Single orange #B25B0D as helper stroke and edge, light: 3.46 / 4.63; on card fill 4.63
```

## Script

```python
#!/usr/bin/env python3
"""WCAG 2.x contrast for the onboarding graph pane marks.
Alpha colours are composited over the background first. Proposed colours keep the
hue and saturation (HSL) of the current colour and change lightness only, in
steps of 0.5%, until the worst ratio against both gradient ends reaches the target
plus a 0.05 margin. Alpha marks keep their colour and raise opacity in 1% steps."""
import colorsys

def rgb(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def hx(c): return '#%02X%02X%02X' % tuple(int(round(v)) for v in c)
def lin(v): v /= 255; return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
def lum(c): r, g, b = (lin(v) for v in c); return 0.2126 * r + 0.7152 * g + 0.0722 * b
def ratio(a, b):
    la, lb = lum(a), lum(b); hi, lo = max(la, lb), min(la, lb); return (hi + 0.05) / (lo + 0.05)
def over(fg, alpha, bg): return tuple(round(alpha * f + (1 - alpha) * b) for f, b in zip(fg, bg))
def shift(hexv, target, bgs, direction, extra=None):
    """direction -1 darkens, +1 lightens. extra = (text colour, text target) checked on the fill."""
    r, g, b = (v / 255 for v in rgb(hexv)); h, l, s = colorsys.rgb_to_hls(r, g, b)
    while 0 < l < 1:
        c = tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, l, s))
        ok = min(ratio(c, rgb(x)) for x in bgs) >= target + 0.05
        if ok and extra: ok = ratio(rgb(extra[0]), c) >= extra[1] + 0.05
        if ok: return hx(c)
        l += direction * 0.005
    return None
def min_alpha(fg, target, bgs):
    a = 0.01
    while a <= 1:
        if min(ratio(over(rgb(fg), a, rgb(x)), rgb(x)) for x in bgs) >= target + 0.05: return round(a, 2)
        a += 0.01
def r2(fg, bgs, alpha=None):
    out = []
    for x in bgs:
        c = over(rgb(fg), alpha, rgb(x)) if alpha is not None else rgb(fg)
        out.append('%.2f' % ratio(c, rgb(x)))
    return ' / '.join(out)
def flat(fg, alpha, bgs): return ' / '.join(hx(over(rgb(fg), alpha, rgb(x))) for x in bgs)

BG = {  # app --gradient-hero end stops (origin/dev globals.css); luminance is monotone between them
    'light': ('#C6DFF0', '#FBFBFF'),  # darkest end, lightest end
    'dark':  ('#122338', '#060E18'),  # lightest end, darkest end
}
CARD = {'light': '#FBFBFF', 'dark': '#0B1A2B'}
NAVFG = {'light': '#092C4C', 'dark': '#E4E9EE'}

print('Background ends  light: %s (L=%.3f) to %s (L=%.3f)' % (BG['light'][0], lum(rgb(BG['light'][0])), BG['light'][1], lum(rgb(BG['light'][1]))))
print('                 dark:  %s (L=%.3f) to %s (L=%.3f)' % (BG['dark'][0], lum(rgb(BG['dark'][0])), BG['dark'][1], lum(rgb(BG['dark'][1]))))
print('Ratios are "against first end / against second end". Target 3.00 for marks, 4.50 for text.\n')

rows = []
def solid(name, theme, cur, target=3.0, extra=None, note=''):
    bgs = BG[theme]; direction = -1 if theme == 'light' else +1
    worst = min(ratio(rgb(cur), rgb(x)) for x in bgs)
    need = worst < target or (extra and ratio(rgb(extra[0]), rgb(cur)) < extra[1])
    prop = shift(cur, target, bgs, direction, extra) if need else cur
    rows.append((name, theme, cur, r2(cur, bgs), prop if need else 'keep ' + cur, r2(prop, bgs), note))
    return prop
def alpha(name, theme, fg, a, target=3.0):
    bgs = BG[theme]; pa = min_alpha(fg, target, bgs)
    rows.append((name, theme, '%s at %d%% (%s)' % (fg, a * 100, flat(fg, a, bgs)), r2(fg, bgs, a),
                 '%s at %d%% (%s)' % (fg, pa * 100, flat(fg, pa, bgs)), r2(fg, bgs, pa), ''))
    return pa

for t in ('light', 'dark'):
    solid('Contact node fill', t, '#3F88C5' if t == 'light' else '#6BA3D6')
    solid('Organisation node fill', t, '#44BBA4')
    you = solid('"You" node fill', t, '#F2994A', extra=(('#FBFBFF', 4.5) if t == 'light' else ('#092C4C', 4.5)))
    lab = '#FBFBFF' if t == 'light' else '#092C4C'
    rows.append(('"You" label on its fill (text)', t, '#092C4C on #F2994A', '%.2f' % ratio(rgb('#092C4C'), rgb('#F2994A')),
                 '%s on %s' % (lab, you), '%.2f' % ratio(rgb(lab), rgb(you)), 'text, 4.5'))
    hs = solid('Helper node stroke and helper edge', t, '#F2994A')
    rows.append(('Helper node fill (card)', t, CARD[t], r2(CARD[t], BG[t]), 'keep ' + CARD[t], r2(CARD[t], BG[t]),
                 'interior only; stroke on fill %.2f' % ratio(rgb(hs), rgb(CARD[t]))))
    alpha('Edge', t, NAVFG[t], 0.20)
    alpha('Placeholder outline and dashed edge', t, NAVFG[t], 0.30)
    rows.append(('Label text (graph-label, legend, header)', t, 'not specified (muted %s: %s)' % (('#2F6B9D' if t == 'light' else '#6BA3D6'), r2('#2F6B9D' if t == 'light' else '#6BA3D6', BG[t])),
                 '-', NAVFG[t], r2(NAVFG[t], BG[t]), 'text, 4.5'))
    rows.append(('Helper label on helper fill (text)', t, NAVFG[t] + ' on ' + CARD[t], '%.2f' % ratio(rgb(NAVFG[t]), rgb(CARD[t])), 'keep', '%.2f' % ratio(rgb(NAVFG[t]), rgb(CARD[t])), 'text, 4.5'))

w = [max(len(str(r[i])) for r in rows) for i in range(7)]
hdr = ('Mark', 'Theme', 'Current', 'Current ratio', 'Proposed', 'Proposed ratio', 'Note')
w = [max(a, len(b)) for a, b in zip(w, hdr)]
print(' | '.join(h.ljust(x) for h, x in zip(hdr, w)))
for r in rows: print(' | '.join(str(v).ljust(x) for v, x in zip(r, w)))

print('\nExtra checks')
print('app --chart-3 dark (#60A5FA) on dark ends: ' + r2('#60A5FA', BG['dark']))
for t in ('light', 'dark'):
    c = [r for r in rows if r[1] == t]
    f = lambda n: [r for r in c if r[0].startswith(n)][0][4].replace('keep ', '')
    print('%s: contact vs organisation fill %.2f; organisation vs "You" fill %.2f' % (t, ratio(rgb(f('Contact')), rgb(f('Organisation'))), ratio(rgb(f('Organisation')), rgb(f('"You" node')))))
print('nav-active-bar #C56F13 on light ends: ' + r2('#C56F13', BG['light']))
```
