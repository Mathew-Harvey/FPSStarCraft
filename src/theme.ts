// The look of a place: one entry per theme, holding everything that is drawn and heard there and nothing the rules read. A map names its
// theme (MapDef.theme); a story map that borrows a base map's layout (`like`) takes that map's theme unless it names one; anything else gets
// the plain frontier, which is the look every map had before themes. This file is plain data: the shapes and props a theme builds live in its
// own art file (theme-canyon.ts and so on), which registers them under the same id in ART (theme-art.ts).
//
// To add a theme: add an entry here (palette, light, weather, specks, sound bed, where its landmark stands), write an art file that calls
// `defineArt(id, { dress, mark, shapes })`, import that file from theme-art.ts, and set `theme: id` on a map. Every hook is optional: a theme
// with no art file is just a palette, a light and a sound.
import type { PlaceLight } from './light';

type C3 = [number, number, number];
/** A map's layout, as much of it as a theme needs to say where its landmark goes. */
export interface ThemeMap { arch: number; hid?: boolean; set?: string; ring?: number; mid?: [number, number]; roadLen: number; roadPt: (s: number, off?: number) => [number, number]; /** The spots the map keeps clear for its landmark (MapDef.keep), worked out. */ keep?: number[][] }
export interface Theme {
  id: string; name: string;
  /** The floor: sand, earth, deep, pale, ink, road, rut and road paint; and which extra layers it paints (theme-art.ts turns these into shader defines).
   *  line: paint down the road. dry: damp-dark patches, pale wind streaks and scrub tufts. salt: big salt plates with white ridges. wet: wet ground with puddles that show the sky. chan: channels across the floor. */
  ground: { pal: C3[]; feats: ('line' | 'salt' | 'wet' | 'chan' | 'dry')[]; /** How much glazed ground shows the sky. */ sheen?: number;
    /** Channels: their colour, the colour of their banks, half width, how fast they run, and how much they glow (0 water, 1 something molten). */ chan?: { col: C3; bank: C3; w: number; v: number; glow: number } };
  /** The rock: four bed colours, the cap, the ink; extra layers (wet: water running off every ledge); and a tint for the painted boulders. */
  cliff: { pal: C3[]; feats: ('wet')[]; rock: C3; /** How much of the air's haze lies on the cliffs, 1 as everything else (so they read through rain). */ fog?: number };
  /** The light: the hour table's offsets for this place, the hours its clock keeps, and its weather (light.ts PlaceLight). */
  light: PlaceLight;
  /** What hangs in the air (dust, rain, and later kinds such as ash or spores), how many against the plain map, their own colour, how fast they
   *  fall, how big they are; standing rain whatever the weather; and heat shimmer near the ground (a post effect). */
  air: { specks: 'dust' | 'rain' | 'ash' | 'spore'; n: number; col?: C3; fall?: number; size?: number; rain?: number; shimmer?: number; /** How much colour the picture keeps, 1 as the plain map. */ sat?: number };
  /** The sound bed under the match (audio.ts placeBed). */
  bed: string;
  /** The shade, where a place wants its own: the shadow tint over the plain violet one, and the colour of the cool light on edges in shade (plain: .45 .6 .95). */
  shade?: { tint: C3; rim: C3 };
  /** The shade by night, where a place wants it to differ from its day shade: the same two colours, eased into as the stars come out. */
  shadeNight?: { tint: C3; rim: C3 };
  /** The light at eye level where it differs from the view from above (EYE in gfx.ts): the shade tint, the cool edge light in shade, and the lava
   *  heat's reach, its fade with height and the extra light it throws on dark stone. The map view keeps the shade above and the plain heat. */
  eye?: { tint: C3; rim: C3; heat: C3 };
  /** A thin band of colour low on the horizon all round, and how strongly it shows. */
  band?: { col: C3; k: number };
  /** Where the landmark stands, in metres, worked out from the layout. The camera fly-over aims at it (MAP.mark). */
  mark: (m: ThemeMap) => [number, number] | null;
}
const roadMid = (m: ThemeMap) => m.roadPt(m.roadLen * .5);
export const THEMES: Record<string, Theme> = {
  // The plain frontier: the look of every map before themes, kept for anything that names no theme.
  frontier: {
    id: 'frontier', name: 'Frontier',
    ground: { pal: [[.75, .56, .4], [.63, .43, .305], [.47, .31, .235], [.79, .63, .455], [.2, .1, .09], [.62, .39, .27], [.5, .29, .21], [.85, .7, .25]], feats: [] },
    cliff: { pal: [[.66, .3, .2], [.8, .42, .25], [.87, .53, .32], [.58, .26, .185], [.86, .62, .42], [.2, .08, .07]], feats: [], rock: [1, 1, 1] },
    light: {}, air: { specks: 'dust', n: 1 }, bed: 'frontier',
    mark: m => m.mid || null,
  },
  // Needle's Eye: Ironhold mining country. Red rock canyon, rust and ochre, faded Charter yellow paint, a pale blue sky; late afternoon going gold,
  // dust gusts, long shadows, and the sun coming through the arch.
  canyon: {
    id: 'canyon', name: 'Ironhold mining country',
    ground: { pal: [[.76, .53, .38], [.64, .4, .28], [.47, .29, .2], [.86, .7, .52], [.2, .08, .06], [.68, .5, .37], [.5, .33, .24], [.93, .78, .3]], feats: ['line', 'dry'] },
    cliff: { pal: [[.72, .26, .15], [.86, .4, .2], [.93, .58, .31], [.56, .21, .13], [.92, .68, .43], [.19, .06, .04]], feats: [], rock: [1.06, .94, .86] },
    light: { tri: { top: [.92, 1.04, 1.16], mid: [1.02, 1.06, 1.1], fog: [1.06, .98, .9], fogS: [1.04, .97, .9], sun: [1.04, 1, .94] }, one: { shaft: 1.35, motes: 1.5, rim: 1.15 },
      night: { tri: { amb: [.9, .72, .5], top: [.55, .55, .6], mid: [.6, .55, .55], fog: [.75, .65, .6], fogS: [.8, .7, .6] }, one: { pool: 1.4 } },
      clock: { start: 15.6, fast: [[6.6, 14.6, 4], [21, 4.7, 1.4]] }, weather: { pool: [['clear', .4], ['haze', .25, 'mist'], ['dust', .35, 'mist']] } },
    air: { specks: 'dust', n: 1.5, sat: .84 }, bed: 'canyon',
    mark: m => m.arch ? m.roadPt(m.arch) : roadMid(m),
  },
  // Switchback: a narrow canyon in a storm. Wet slate, teal grey, dark red rock, white lightning and yellow lamps; a black lid of cloud at
  // dusk, rain, puddles on the road that show the sky, water running off every ledge, and a flood channel across the road.
  storm: {
    id: 'storm', name: 'Storm canyon',
    ground: { pal: [[.36, .4, .41], [.29, .33, .35], [.2, .23, .25], [.44, .48, .47], [.04, .06, .08], [.64, .58, .5], [.3, .25, .22], [.8, .7, .3]], feats: ['wet', 'chan'],
      chan: { col: [.15, .25, .27], bank: [.36, .23, .17], w: 5.2, v: 1.8, glow: 0 } },
    cliff: { pal: [[.36, .14, .12], [.26, .3, .33], [.44, .19, .15], [.19, .22, .25], [.36, .41, .42], [.03, .04, .06]], feats: ['wet'], rock: [.6, .66, .72], fog: .3 },
    light: { tri: { amb: [1, 1.08, .76], sun: [1, 1.04, 1.1], fog: [.7, .86, .92], fogS: [.72, .86, .92], mid: [.8, .95, 1], top: [.85, .95, 1] }, one: { pool: 1.5, fogK: .6 },
      clock: { start: 17.8, fast: [[7, 15.5, 5]] }, weather: { pool: [['storm', 1]], hold: ['storm', .72] } },
    air: { specks: 'rain', n: .25, rain: .15 }, bed: 'storm',
    mark: roadMid,
  },
  // Glass Flats: Veyl country, a flat plain of salt and glass. White, pale cyan, violet shadows, small gold accents. A hard noon of glare and
  // heat shimmer over ground that shows the sky, and clear nights under the ringed planet.
  glass: {
    id: 'glass', name: 'Salt and glass',
    ground: { pal: [[.7, .73, .78], [.56, .7, .78], [.46, .44, .64], [.8, .82, .86], [.16, .14, .3], [.64, .64, .7], [.5, .49, .6], [.9, .74, .36]], feats: ['salt'], sheen: .9 },
    cliff: { pal: [[.8, .8, .87], [.64, .74, .86], [.88, .88, .92], [.55, .52, .74], [.9, .91, .95], [.2, .18, .36]], feats: [], rock: [.92, .94, 1] },
    light: { tri: { amb: [.92, .9, 1.12], sun: [.92, .98, 1.04], fog: [.9, 1, 1.1], fogS: [.95, 1.02, 1.08], top: [.9, 1.08, 1.2], mid: [.95, 1.04, 1.1] }, one: { hot: .9, glow: 1.1 },
      night: { one: { fogK: .75, stars: 1.2, pool: 1.5 }, tri: { amb: [1.3, 1, .56], sun: [1.3, 1, .52], top: [.35, .35, .45], mid: [.4, .4, .5], fog: [1.1, .85, .5], fogS: [1, .8, .5] } },
      clock: { start: 11.4, fast: [[14.2, 20.4, 4.5], [4.7, 10.2, 4.5]] }, weather: { pool: [['glare', .65, 'clear'], ['clear', .35]] } },
    air: { specks: 'dust', n: .45, col: [1, 1, 1], size: .8, shimmer: 1 }, bed: 'glass',
    // by night the violet shade on pale salt went a strong saturated blue; it eases to a deep blue grey, so figures and ground still read in it
    shadeNight: { tint: [1.05, 1.06, .48], rim: [.38, .44, .56] },
    mark: roadMid,
  },
  // Capwood: Gloam country, a wood of giant mushrooms at night. Caps the size of buildings with glowing gills that light the ground in teal,
  // violet and amber pools; pale trunks; roots arching over the lanes; mist on the ground, spores drifting down, fireflies. The night never ends.
  capwood: {
    id: 'capwood', name: 'Capwood',
    // forest floor: dark moss in green and teal, brown leaf litter in drifts, a paler road worn down to bare earth with its ruts
    ground: { pal: [[.2, .33, .21], [.14, .26, .27], [.07, .1, .08], [.42, .32, .2], [.03, .03, .03], [.5, .45, .37], [.28, .24, .2], [.55, .95, .82]], feats: ['dry'] },
    cliff: { pal: [[.46, .34, .32], [.55, .45, .4], [.38, .31, .36], [.3, .24, .27], [.38, .48, .34], [.07, .04, .08]], feats: [], rock: [.72, .8, .78] },
    light: { tri: { amb: [1.25, 1.08, .6], sun: [1.15, 1.05, .62], fog: [.95, .78, .55], fogS: [.8, .66, .5], top: [1.25, 1, .7], mid: [1.15, .82, .58], cloud: [.95, .75, .6] }, one: { mist: 2.2, pool: 1.8, glow: 1.25, stars: .8, fogK: 1 },
      clock: { start: 23.4, fast: [], fix: true }, weather: { pool: [['mist', 1]], hold: ['mist', .75] } },
    air: { specks: 'spore', n: 2.4, col: [.62, 1, .86], size: 1.3, sat: 1.05 }, bed: 'capwood',
    // the shade under the caps is a dark moss green, not night blue; edges in shade catch a little teal from the gills
    shade: { tint: [1.1, 1.35, .78], rim: [.18, .3, .28] },
    mark: m => m.arch ? m.roadPt(m.arch) : m.mid || null,
  },
  // The Slagworks: a dead Charter smelter on black basalt at dusk. Lava creeping down two channels, the blast furnace long
  // cold, chimneys, gantries, ladle cars on rails, slag heaps; ash falling, embers over the lava, a slate sky under a lid of smoke.
  slag: {
    id: 'slag', name: 'Slagworks',
    // black basalt, pale ash lying in the low places, a worn grey road; the lava's colour is the only warm thing on the floor
    ground: { pal: [[.15, .15, .16], [.11, .11, .12], [.06, .06, .07], [.74, .74, .72], [.02, .02, .025], [.36, .36, .37], [.21, .21, .22], [.66, .54, .22]], feats: ['line', 'dry', 'chan'],
      chan: { col: [.95, .42, .08], bank: [.035, .033, .035], w: 4.2, v: .22, glow: .3 } },
    cliff: { pal: [[.12, .12, .14], [.16, .16, .18], [.2, .2, .22], [.09, .09, .11], [.34, .34, .35], [.02, .02, .03]], feats: [], rock: [.56, .57, .62] },
    // the dusk is taken down to smoke: a cool grey key light, slate shade, a dark slate and violet sky with one thin band of orange low where the sun went
    light: { tri: { sun: [.47, 1.07, 1.75], amb: [.74, .83, .65], fog: [.3, .48, .51], fogS: [.77, .66, .36], top: [.5, .65, .24], mid: [.26, .53, .4], cloud: [.24, .48, .6], tint: [.96, 1.03, 1.03] },
      one: { key: .75, cover: 2.2, shaft: .3, pool: 1.5, glow: 1, motes: 1.1, stars: .2, rim: .5 },
      clock: { start: 19.1, fast: [], fix: true }, weather: { pool: [['haze', 1]], hold: ['haze', .55] } },
    air: { specks: 'ash', n: 2.6, col: [.5, .5, .5], size: 1.1, sat: .92 }, bed: 'slag',
    shade: { tint: [1.05, 1.15, .85], rim: [.1, .11, .13] },
    // at eye level the lava is the light of the place: its heat reaches further up the furnace and the cast house and lights black stone orange,
    // the shade is lifted so the iron has mid tones, and the far side of a big shape catches a cool pale edge
    eye: { tint: [1.7, 1.75, 1.55], rim: [.34, .38, .46], heat: [28, 22, 2.6] },
    band: { col: [1, .5, .16], k: .9 },
    mark: m => m.keep && m.keep.length ? [m.keep[0][0], m.keep[0][1]] : m.mid || null,
  },
};
// The team maps borrow the two looks above, each at its own hour and with its own landmark, so neither reads as a copy of the map it borrows from.
// Crossing: Ironhold mining country in the morning, the sun low in the east and haze lying in the low ground; the landmark is an old mine head
// frame standing over the crossroads, its wheels turning. Wheel: the salt and glass at dusk going into a long clear night; the landmark is a crown
// of eight glass blades leaning in over the hub, their tips held in a gold ring, a bead of light hung under it.
THEMES.crossing = { ...THEMES.canyon, id: 'crossing', name: 'Ironhold mining country, morning',
  cliff: { ...THEMES.canyon.cliff, pal: [[.7, .28, .17], [.84, .42, .22], [.92, .6, .34], [.54, .22, .15], [.9, .7, .46], [.19, .06, .05]] },
  light: { ...THEMES.canyon.light, tri: { top: [.96, 1.04, 1.12], mid: [1.04, 1.04, 1.06], fog: [1.08, 1, .94], fogS: [1.1, .98, .86], sun: [1.06, 1, .9] }, one: { shaft: 1.5, motes: 1.4, rim: 1.1, mist: 1.4 },
    clock: { start: 8.1, fast: [[10.4, 15.6, 4], [21, 4.7, 1.4]] }, weather: { pool: [['clear', .45], ['haze', .4, 'mist'], ['dust', .15, 'mist']] } },
  mark: m => m.mid || null,
};
THEMES.wheel = { ...THEMES.glass, id: 'wheel', name: 'Salt and glass at dusk',
  ground: { ...THEMES.glass.ground, pal: [[.7, .71, .79], [.58, .66, .8], [.47, .43, .66], [.8, .8, .87], [.17, .14, .32], [.64, .62, .72], [.5, .47, .62], [.9, .74, .36]] },
  light: { ...THEMES.glass.light, clock: { start: 19.4, fast: [[9.6, 16.4, 4.5]] }, weather: { pool: [['clear', .6], ['haze', .4, 'mist']] } },
  mark: m => m.mid || null,
};
/** The theme a map uses: its own, else the one of the map it borrows its layout from, else the plain frontier. */
export function themeOf(def: { theme?: string; like?: number }, maps: { theme?: string }[]) { const id = def.theme ?? (def.like !== undefined ? maps[def.like]?.theme : undefined); return THEMES[id || ''] || THEMES.frontier; }
