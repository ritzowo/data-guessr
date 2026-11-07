import { geoContains, geoMercator, geoPath } from "d3-geo";
import { getPrefectures, type PrefFeature } from "./prefectures";

export const OKINAWA_ID = 47;

/** 海（どの県にも属さないマス） */
const SEA = 0;

export type PixelMap = {
  width: number;
  height: number;
  /** 見た目用の県コード（0 = 海） */
  prefIds: Uint8Array;
  /** 当たり判定用の県コード。沖縄インセットの枠内はすべて沖縄 */
  hitIds: Uint8Array;
  /** 隣のマスと県が違う境界のマス */
  border: Uint8Array;
  /** 沖縄インセットの枠線のマス */
  frame: Uint8Array;
  names: Map<number, string>;
};

type Bounds = [[number, number], [number, number]];

const PROJECTION_SIZE = 600;
const PAD = 8;
const INSET_MARGIN = 14;
const INSET_SCALE = 1.8;
const FRAME_PAD = 10;

/**
 * 都道府県を横 width マスの格子に変換する。
 * 投影・余白・沖縄インセットの考え方は SVG 版と同じ。
 */
export function buildPixelMap(
  width = 160,
  features: PrefFeature[] = getPrefectures(),
): PixelMap {
  const fc = { type: "FeatureCollection", features } as never;
  const projection = geoMercator().fitSize(
    [PROJECTION_SIZE, PROJECTION_SIZE],
    fc,
  );
  const path = geoPath(projection);

  function mainIslandBounds(feature: PrefFeature): Bounds {
    const geom = feature.geometry;
    const polys =
      geom.type === "MultiPolygon"
        ? geom.coordinates
        : geom.type === "Polygon"
          ? [geom.coordinates]
          : [];
    let best: Bounds | null = null;
    let bestArea = -1;
    for (const poly of polys) {
      const f = {
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: poly },
      } as never;
      const area = path.area(f);
      if (area > bestArea) {
        bestArea = area;
        best = path.bounds(f);
      }
    }
    return best ?? path.bounds(feature);
  }

  const okinawa = features.find((f) => f.properties.id === OKINAWA_ID)!;
  const mainland = features.filter((f) => f.properties.id !== OKINAWA_ID);

  // 東京都の小笠原諸島など遠方離島で範囲が広がらないよう、各県の主要部で範囲を決める
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const f of mainland) {
    const [[bx0, by0], [bx1, by1]] = mainIslandBounds(f);
    minX = Math.min(minX, bx0);
    minY = Math.min(minY, by0);
    maxX = Math.max(maxX, bx1);
    maxY = Math.max(maxY, by1);
  }

  // 沖縄本島を本土の左上へ拡大して置く
  const ok = mainIslandBounds(okinawa);
  const targetX = minX + INSET_MARGIN;
  const targetY = minY + INSET_MARGIN;
  const insetDX = targetX - ok[0][0] * INSET_SCALE;
  const insetDY = targetY - ok[0][1] * INSET_SCALE;
  const frameX0 = targetX - FRAME_PAD;
  const frameY0 = targetY - FRAME_PAD;
  const frameX1 = targetX + (ok[1][0] - ok[0][0]) * INSET_SCALE + FRAME_PAD;
  const frameY1 = targetY + (ok[1][1] - ok[0][1]) * INSET_SCALE + FRAME_PAD;

  const viewX0 = minX - PAD;
  const viewY0 = minY - PAD;
  const cell = (maxX - minX + PAD * 2) / width;
  const height = Math.ceil((maxY - minY + PAD * 2) / cell);

  const size = width * height;
  const prefIds = new Uint8Array(size);
  const hitIds = new Uint8Array(size);
  const border = new Uint8Array(size);
  const frame = new Uint8Array(size);

  const candidates = mainland.map((f) => ({ f, b: path.bounds(f) }));

  // 枠線のマスの範囲
  const fi0 = Math.floor((frameX0 - viewX0) / cell);
  const fi1 = Math.floor((frameX1 - viewX0) / cell);
  const fj0 = Math.floor((frameY0 - viewY0) / cell);
  const fj1 = Math.floor((frameY1 - viewY0) / cell);

  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      const px = viewX0 + (i + 0.5) * cell;
      const py = viewY0 + (j + 0.5) * cell;

      if (i >= fi0 && i <= fi1 && j >= fj0 && j <= fj1) {
        hitIds[k] = OKINAWA_ID;
        if (i === fi0 || i === fi1 || j === fj0 || j === fj1) {
          frame[k] = 1;
          continue;
        }
        // インセットの変換を戻して元の沖縄の位置で判定する
        const ll = projection.invert!([
          (px - insetDX) / INSET_SCALE,
          (py - insetDY) / INSET_SCALE,
        ]);
        if (ll && geoContains(okinawa, ll)) prefIds[k] = OKINAWA_ID;
        continue;
      }

      const ll = projection.invert!([px, py]);
      if (!ll) continue;
      for (const { f, b } of candidates) {
        if (px < b[0][0] || px > b[1][0] || py < b[0][1] || py > b[1][1]) {
          continue;
        }
        if (geoContains(f, ll)) {
          prefIds[k] = f.properties.id;
          hitIds[k] = f.properties.id;
          break;
        }
      }
    }
  }

  // 県境は左と上だけで判定し、線の太さを 1 マスにする
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      const p = prefIds[k];
      if (p === SEA) continue;
      const left = i > 0 ? prefIds[k - 1] : SEA;
      const top = j > 0 ? prefIds[k - width] : SEA;
      if ((left !== SEA && left !== p) || (top !== SEA && top !== p)) {
        border[k] = 1;
      }
    }
  }

  const names = new Map(
    features.map((f) => [f.properties.id, f.properties.nam_ja]),
  );
  return { width, height, prefIds, hitIds, border, frame, names };
}

export const COLORS = {
  pref: [0xcb, 0xd5, 0xe1], // slate-300
  hover: [0x93, 0xc5, 0xfd], // blue-300
  selected: [0x25, 0x63, 0xeb], // blue-600
  border: [0xff, 0xff, 0xff],
  frame: [0xcb, 0xd5, 0xe1], // slate-300
} as const;

/** 状態に合わせて RGBA のピクセル配列を塗る */
export function paint(
  pixels: Uint8Array,
  map: PixelMap,
  hoverId: number | null,
  selectedId: number | null,
): void {
  const { prefIds, border, frame } = map;
  for (let k = 0; k < prefIds.length; k++) {
    const p = prefIds[k];
    let color: readonly number[] | null = null;
    if (frame[k]) color = COLORS.frame;
    else if (p === SEA) color = null;
    else if (border[k]) color = COLORS.border;
    else if (p === selectedId) color = COLORS.selected;
    else if (p === hoverId) color = COLORS.hover;
    else color = COLORS.pref;

    const o = k * 4;
    if (color) {
      pixels[o] = color[0];
      pixels[o + 1] = color[1];
      pixels[o + 2] = color[2];
      pixels[o + 3] = 255;
    } else {
      pixels[o] = pixels[o + 1] = pixels[o + 2] = pixels[o + 3] = 0;
    }
  }
}
