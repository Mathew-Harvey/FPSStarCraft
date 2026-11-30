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
export interface ThemeMap { arch: number; hid?: boolean; set?: string; ring?: number; mid?: [number, number]; roadLen: number; roadPt: (s: number, off?: number) => [number, number] }
export interface Theme {
  id: string; name: string;
  /** The floor: sand, earth, deep, pale, ink, road, rut and road paint; and which extra layers it paints (theme-art.ts turns these into shader defines).
   *  line: paint down the road. salt: big salt plates with white ridges. wet: wet ground with puddles that show the sky. chan: channels across the floor. */
  ground: { pal: C3[]; feats: ('line' | 'salt' | 'wet' | 'chan')[]; /** How much glazed ground shows the sky. */ sheen?: number;
    /** Channels: their colour, the colour of their banks, half width, how fast they run, and how much they glow (0 water, 1 something molten). */ chan?: { col: C3; bank: C3; w: number; v: number; glow: number } };
  /** The rock: four bed colours, the cap, the ink; extra layers (wet: water running off every ledge); and a tint for the painted boulders. */
  cliff: { pal: C3[]; feats: ('wet')[]; rock: C3 };
  /** The light: the hour table's offsets for this place, the hours its clock keeps, and its weather (light.ts PlaceLight). */
  light: PlaceLight;
  /** What hangs in the air (dust, rain, and later kinds such as ash or spores), how many against the plain map, their own colour, how fast they
   *  fall, how big they are; standing rain whatever the weather; and heat shimmer near the ground (a post effect). */
  air: { specks: 'dust' | 'rain' | 'ash' | 'spore'; n: number; col?: C3; fall?: number; size?: number; rain?: number; shimmer?: number };
  /** The sound bed under the match (audio.ts placeBed). */
  bed: string;
  /** Where the landmark stands, in metres, worked out from the layout. The camera fly-over aims at it (MAP.mark). */
  mark: (m: ThemeMap) => [number, number] | null;
}
const roadMid = (m: ThemeMap) => m.roadPt(m.roadLen * .5);
export const THEMES: Record<string, Theme> = {
  // The plain frontier: the look of every map before themes, kept for the team maps and anything that names no theme.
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
    ground: { pal: [[.8, .5, .32], [.68, .36, .22], [.5, .25, .16], [.88, .66, .44], [.2, .07, .05], [.72, .46, .31], [.54, .3, .2], [.9, .74, .28]], feats: ['line'] },
    cliff: { pal: [[.72, .26, .15], [.86, .4, .2], [.93, .58, .31], [.56, .21, .13], [.92, .68, .43], [.19, .06, .04]], feats: [], rock: [1.06, .94, .86] },
    light: { tri: { top: [.92, 1.04, 1.16], mid: [1.02, 1.06, 1.1], fog: [1.06, .98, .9], fogS: [1.04, .97, .9], sun: [1.04, 1, .94] }, one: { shaft: 1.35, motes: 1.5, rim: 1.15 },
      night: { tri: { amb: [1.05, .98, .95] } },
      clock: { start: 15.6, fast: [[6.6, 14.6, 4], [21, 4.7, 1.4]] }, weather: { pool: [['clear', .4], ['haze', .25, 'mist'], ['dust', .35, 'mist']] } },
    air: { specks: 'dust', n: 1.5 }, bed: 'canyon',
    mark: m => m.arch ? m.roadPt(m.arch) : roadMid(m),
  },
  // Switchback: a narrow canyon in a storm. Wet slate, teal grey, dark red rock, white lightning and yellow lamps; a black lid of cloud at
  // dusk, rain, puddles on the road that show the sky, water running off every ledge, and a flood channel across the road.
  storm: {
    id: 'storm', name: 'Storm canyon',
    ground: { pal: [[.36, .4, .41], [.29, .33, .35], [.2, .23, .25], [.44, .48, .47], [.04, .06, .08], [.36, .31, .28], [.26, .21, .19], [.8, .7, .3]], feats: ['wet', 'chan'],
      chan: { col: [.15, .25, .27], bank: [.36, .23, .17], w: 4.2, v: 1.6, glow: 0 } },
    cliff: { pal: [[.44, .19, .16], [.37, .41, .43], [.52, .26, .2], [.27, .3, .33], [.5, .55, .55], [.04, .05, .07]], feats: ['wet'], rock: [.62, .68, .74] },
    light: { tri: { amb: [1, 1.08, .76], sun: [1, 1.04, 1.1], fog: [.86, 1, 1], fogS: [.88, 1, 1], mid: [.88, 1, 1], top: [.9, 1, 1] }, one: { pool: 1.3 },
      clock: { start: 17.8, fast: [[7, 15.5, 5]] }, weather: { pool: [['storm', 1]], hold: ['storm', .72] } },
    air: { specks: 'rain', n: .25, rain: .15 }, bed: 'storm',
    mark: roadMid,
  },
  // Glass Flats: Veyl country, a flat plain of salt and glass. White, pale cyan, violet shadows, small gold accents. A hard noon of glare and
  // heat shimmer over ground that shows the sky, and clear nights under the ringed planet.
  glass: {
    id: 'glass', name: 'Salt and glass',
    ground: { pal: [[.8, .83, .87], [.64, .8, .87], [.55, .53, .74], [.88, .9, .94], [.2, .18, .36], [.72, .72, .79], [.58, .57, .68], [.9, .74, .36]], feats: ['salt'], sheen: .7 },
    cliff: { pal: [[.8, .8, .87], [.64, .74, .86], [.88, .88, .92], [.55, .52, .74], [.9, .91, .95], [.2, .18, .36]], feats: [], rock: [.92, .94, 1] },
    light: { tri: { amb: [.92, .9, 1.12], sun: [.92, .98, 1.04], fog: [.9, 1, 1.1], fogS: [.95, 1.02, 1.08], top: [.9, 1.08, 1.2], mid: [.95, 1.04, 1.1] }, one: { hot: 1.15, glow: 1.1 },
      night: { one: { fogK: .75, stars: 1.2 }, tri: { amb: [1.05, 1, 1.12] } },
      clock: { start: 11.4, fast: [[14.2, 20.4, 4.5], [4.7, 10.2, 4.5]] }, weather: { pool: [['glare', .65, 'clear'], ['clear', .35]] } },
    air: { specks: 'dust', n: .45, col: [1, 1, 1], size: .8, shimmer: 1 }, bed: 'glass',
    mark: roadMid,
  },
};
/** The theme a map uses: its own, else the one of the map it borrows its layout from, else the plain frontier. */
export function themeOf(def: { theme?: string; like?: number }, maps: { theme?: string }[]) { const id = def.theme ?? (def.like !== undefined ? maps[def.like]?.theme : undefined); return THEMES[id || ''] || THEMES.frontier; }
