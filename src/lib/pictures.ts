// The pictures, and where each one really comes from. All three are works the museum marks as public domain.
export const PIECES = 365;
export const PIC_IDS = ['trellis', 'wreath', 'roses'] as const;
export type PicId = (typeof PIC_IDS)[number];
export const isPic = (v: unknown): v is PicId => PIC_IDS.includes(v as PicId);

export type Piece = {
  /** Its outline, in the picture's own units. */
  d: string;
  /** A point well inside it. */
  c: [number, number];
  /** Left, top, right, bottom. */
  b: [number, number, number, number];
  /** Points spread inside it, for judging how much has been coloured. */
  s: [number, number][];
  /** Its main colour. */
  k: string;
  a: number;
};
/** `pieces` are in the suggested order: each is far from the one before and usually another colour. */
export type Art = { w: number; h: number; ground: string; pieces: Piece[] };

export type Picture = { id: PicId; name: string; by: string; about: string; url: string; w: number; h: number; color: number; ink: number; small: number };

export const PICTURES: Record<PicId, Picture> = {
  trellis: {
    id: 'trellis', name: 'Trellis', by: 'William Morris, 1864', w: 940, h: 1200,
    about: 'A wallpaper of climbing roses and birds on a garden trellis. The Metropolitan Museum of Art, New York, object 384020.',
    url: 'https://www.metmuseum.org/art/collection/search/384020',
    color: require('../../assets/art/trellis.webp'), ink: require('../../assets/art/trellis-ink.webp'), small: require('../../assets/art/trellis-small.webp'),
  },
  wreath: {
    id: 'wreath', name: 'Floral Wreath', by: 'Emeline Travis Ludington, about 1850', w: 1200, h: 1041,
    about: 'From a cotton quilt with a vase of flowers inside a wreath and a vine. The Metropolitan Museum of Art, New York, object 19818.',
    url: 'https://www.metmuseum.org/art/collection/search/19818',
    color: require('../../assets/art/wreath.webp'), ink: require('../../assets/art/wreath-ink.webp'), small: require('../../assets/art/wreath-small.webp'),
  },
  roses: {
    id: 'roses', name: 'Rose Wreaths', by: 'Maker unknown, about 1850', w: 1200, h: 1190,
    about: 'Rings of red roses from a cotton, silk and wool quilt. The Metropolitan Museum of Art, New York, object 717635.',
    url: 'https://www.metmuseum.org/art/collection/search/717635',
    color: require('../../assets/art/roses.webp'), ink: require('../../assets/art/roses-ink.webp'), small: require('../../assets/art/roses-small.webp'),
  },
};

const loaded = new Map<PicId, Art>();
/** A picture's 365 pieces, read the first time they are needed. */
export function artOf(id: PicId): Art {
  let a = loaded.get(id);
  if (!a) {
    a = (id === 'trellis' ? require('../../assets/art/trellis.json') : id === 'wreath' ? require('../../assets/art/wreath.json') : require('../../assets/art/roses.json')) as Art;
    loaded.set(id, a);
  }
  return a;
}
