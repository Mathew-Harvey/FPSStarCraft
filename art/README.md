# Art files: what the game loads and how

The sculpted figures and buildings are made by the Python scripts in this folder (see the `ore-else-sculpted-models` project note for
the Blender setup) and saved to `assets/mesh/`. This page is the hand-off between the art scripts and the renderer (`src/meshes.ts`,
`src/artfiles.ts`, `build.mjs`).

## Files per kind, all in `assets/mesh/` (one flat folder)

| File | What it is | Size guide |
| --- | --- | --- |
| `<kind>.bin` | Near model, the full sculpt, drawn under about 40 m | about 18k triangles a man-sized figure |
| `<kind>.mid.bin` | Middle model, drawn from about 40 to 120 m | about 4k triangles; a building about a quarter of near |
| `<kind>.far.bin` | Command-view model, drawn past 120 m and in the command view | about 600 triangles; a building about 1k |
| `<kind>.webp` | A figure's painted picture (`art/kit/bake.py`, then repainted clean and bright by `art/kit/clean.py`) | 768 to 1536 px square |
| `<kind>.wear.webp` | A building's wear picture laid over its skins | |
| `<kind>.top.webp` | Optional: the kind seen straight down, for the full map | 128 px square |

Rules:

- `.mid.bin` and `.far.bin` use the same binary format as `.bin`, the same named groups with the same pivots (body, head, armL, armR,
  legL, legR, halo, pack, Gloam legs `lg0L`...), so poses, rest stances and hit flinches work on every level. They use the same UV
  layout, so all three wear the same `<kind>.webp` or `<kind>.wear.webp`.
- Do not bake side colour into the far model. The renderer tints top faces and roofs with the side colour at far zoom.
- `<kind>.top.webp`: seen straight down, the kind's forward (+z) pointing up the image, origin at the centre, the square spanning
  2.1 times the near model's widest horizontal reach from the origin, transparent background, no outline (the renderer adds ink and
  the side ring).
- Missing levels are made for you: `art/kit/lod.py <kind>` decimates `.bin` into `.mid.bin` and `.far.bin` keeping groups and UVs, and
  the game renders a top picture from the far model at start. A level you supply wins; a lower-detail rebuild from the cached field
  (`Figure(detail=...)`) looks better than decimation.
- A kind with a different shape in another state (a dug-in Gloam, a sieged walker) is its own kind: `<kind>dug.bin` and so on.

## Repainting a figure without its sculpt

`art/kit/clean.py` repaints a figure's picture from the shipped files alone, in about six seconds, with numpy, scipy and pillow (no
Blender, no sculpt caches). It takes each part back to its skin's own colour, keeps the pen strokes and painted markings, turns wide
pools of baked black into a deep step of the part's colour, and fills the gaps between the pieces of the picture. Run it from `art/`:
`python -m kit.clean <kind>` (no kinds: every painted figure). Its colours are the `PALETTE` table and its strength the dials at the
top of the file. `art/kit/peek.py <kind> <picture...> out.jpg` draws the figure wearing each picture at four sizes on sunlit sand and
on shadow, in half a minute, to judge a repaint before any browser capture. `art/kit/refit.py` is the reader and writer of the model
files both use. A figure baked new by `bake.py` should have its first paint committed before `clean.py` is run on it (see
`first_paint` in clean.py), so a later run starts from the same picture.

## How the page gets them

- `npm run build` writes three pages, all the same: `dist/index.html` (served by the match server), `dist/fragment.html` (the
  published page) and `dist/play.html` (for the browser tests, which serve `dist/` from a local server, see `test/page.mjs`). None
  carries the art: the build copies the files to `dist/art/`, and the page fetches the art of the factions in each match with a
  progress bar (`src/artfiles.ts`, `src/artgate.ts`), keeps it in the browser's Cache Storage, and builds the code-made body for any
  kind whose file does not come. `?art=all` fetches everything at start. A page opened from disk gets no art.
- In `dist/art/` a model is named `<kind>.wasm`, not `.bin`: the artifact service only serves standard web media types and answers
  `.bin` with 415. The bytes are the deflated model, not WebAssembly.
- `INLINE=1 npm run build` puts the art inside every page (no `dist/art/`).
- Publishing: publish `dist/fragment.html` with every file of `dist/art/` in `files`, each at `art/<name>`.
- The match server and the Node tests carry no art and use the code-built bodies in `src/units.ts`, `src/models.ts` and
  `src/gloam-art.ts`. Keep one for every new kind.

## Budget

The published page is about 1.5 MB without art (cap 16 MB, target under 8 MB). Each art file can be up to 15 MB. One publish sends at most 255
files and a version holds up to 511, so the full roster (about 70 kinds, three models and one or two pictures each, about 300 files)
fits, but goes up in two publishes to the same artifact.

## Size limits

A match fetches its two factions' near models and pictures before it starts, so every figure adds to the wait. Run `node tools/artsize.mjs [kind ...]` after `npm run build`. It exits 1 and says what to trim when a figure is over a limit:

| What | Limit |
|---|---|
| A body: near model and picture | 450 KB |
| A big body (supply 4 or more): near model and picture | 750 KB |
| A building: model and wear picture | 350 KB |
| Middle model | 120 KB |
| Far model | 80 KB |

Every painted body also needs `<kind>.mid.bin` and `<kind>.far.bin`, made from its current near model. Running `python art/kit/lod.py <kind>` makes them. It stamps each with the near model's hash, and makes them again once the near model changes. The checker reports a body whose levels are missing or out of date. Each file's faction comes from the faction code that names the kind, so put a new kind in `src/factions/<faction>/` and it is fetched only for that faction's matches.
