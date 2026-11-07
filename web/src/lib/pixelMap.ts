import { geoMercator, geoPath, type GeoProjection } from "d3-geo";
import type { Position } from "geojson";
import { getPrefectures, type PrefFeature } from "./prefectures";

export const OKINAWA_ID = 47;
export const SEA = 0;

export type GridRect = { x: number; y: number; width: number; height: number };

export type PixelMap = {
  width: number;
  height: number;
  prefIds: Uint8Array;
  /** 当たり判定用の県コード。沖縄インセットの枠内はすべて沖縄 */
  hitIds: Uint8Array;
  /** 沖縄インセットの枠（マス単位） */
  frame: GridRect;
  names: Map<number, string>;
};

type Bounds = [[number, number], [number, number]];
type Ring = Array<[number, number]>;

const PROJECTION_SIZE = 600;
const PAD = 8;
const INSET_MARGIN = 14;
const INSET_SCALE = 1.8;
const FRAME_PAD = 10;

function polygonsOf(feature: PrefFeature): Position[][][] {
  const g = feature.geometry;
  if (g.type === "MultiPolygon") return g.coordinates;
  if (g.type === "Polygon") return [g.coordinates];
  return [];
}

/**
 * リング群を偶奇規則で塗る。各マスの中心が内側なら塗る。
 * 行ごとに辺との交点を求めて区間を塗るので、マスごとの内外判定より大幅に速い。
 */
function fillRings(
  rings: Ring[],
  width: number,
  height: number,
  fill: (k: number) => void,
): void {
  const rows = new Map<number, number[]>();
  for (const ring of rings) {
    for (let n = 0; n < ring.length; n++) {
      const [x0, y0] = ring[n];
      const [x1, y1] = ring[(n + 1) % ring.length];
      if (y0 === y1) continue;
      const [ya, yb] = y0 < y1 ? [y0, y1] : [y1, y0];
      const jStart = Math.max(0, Math.ceil(ya - 0.5));
      const jEnd = Math.min(height - 1, Math.ceil(yb - 0.5) - 1);
      for (let j = jStart; j <= jEnd; j++) {
        const yc = j + 0.5;
        const x = x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0);
        let xs = rows.get(j);
        if (!xs) rows.set(j, (xs = []));
        xs.push(x);
      }
    }
  }
  for (const [j, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let n = 0; n + 1 < xs.length; n += 2) {
      const iStart = Math.max(0, Math.ceil(xs[n] - 0.5));
      const iEnd = Math.min(width - 1, Math.ceil(xs[n + 1] - 0.5) - 1);
      for (let i = iStart; i <= iEnd; i++) fill(j * width + i);
    }
  }
}

export function buildPixelMap(
  width = 800,
  features: PrefFeature[] = getPrefectures(),
): PixelMap {
  const fc = { type: "FeatureCollection", features } as never;
  const projection: GeoProjection = geoMercator().fitSize(
    [PROJECTION_SIZE, PROJECTION_SIZE],
    fc,
  );
  const path = geoPath(projection);

  function mainIslandBounds(feature: PrefFeature): Bounds {
    let best: Bounds | null = null;
    let bestArea = -1;
    for (const poly of polygonsOf(feature)) {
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

  const viewX0 = minX - PAD;
  const viewY0 = minY - PAD;
  const cell = (maxX - minX + PAD * 2) / width;
  const height = Math.ceil((maxY - minY + PAD * 2) / cell);

  const ok = mainIslandBounds(okinawa);
  const targetX = minX + INSET_MARGIN;
  const targetY = minY + INSET_MARGIN;
  const insetDX = targetX - ok[0][0] * INSET_SCALE;
  const insetDY = targetY - ok[0][1] * INSET_SCALE;

  const toGrid = (x: number, y: number): [number, number] => [
    (x - viewX0) / cell,
    (y - viewY0) / cell,
  ];
  const ringsOf = (
    feature: PrefFeature,
    transform: (x: number, y: number) => [number, number],
  ): Ring[] =>
    polygonsOf(feature).flatMap((poly) =>
      poly.map((ring) =>
        ring.map(([lon, lat]) => {
          const [x, y] = projection([lon, lat])!;
          return transform(x, y);
        }),
      ),
    );

  const size = width * height;
  const prefIds = new Uint8Array(size);
  for (const f of mainland) {
    const id = f.properties.id;
    fillRings(ringsOf(f, toGrid), width, height, (k) => (prefIds[k] = id));
  }

  const [fx0, fy0] = toGrid(targetX - FRAME_PAD, targetY - FRAME_PAD);
  const [fx1, fy1] = toGrid(
    targetX + (ok[1][0] - ok[0][0]) * INSET_SCALE + FRAME_PAD,
    targetY + (ok[1][1] - ok[0][1]) * INSET_SCALE + FRAME_PAD,
  );
  const frame: GridRect = {
    x: fx0,
    y: fy0,
    width: fx1 - fx0,
    height: fy1 - fy0,
  };
  const fi0 = Math.max(0, Math.floor(fx0));
  const fi1 = Math.min(width - 1, Math.ceil(fx1) - 1);
  const fj0 = Math.max(0, Math.floor(fy0));
  const fj1 = Math.min(height - 1, Math.ceil(fy1) - 1);
  const inFrame = (k: number) => {
    const i = k % width;
    const j = (k - i) / width;
    return i >= fi0 && i <= fi1 && j >= fj0 && j <= fj1;
  };

  const hitIds = prefIds.slice();
  for (let j = fj0; j <= fj1; j++) {
    for (let i = fi0; i <= fi1; i++) {
      const k = j * width + i;
      prefIds[k] = SEA;
      hitIds[k] = OKINAWA_ID;
    }
  }
  fillRings(
    ringsOf(okinawa, (x, y) =>
      toGrid(x * INSET_SCALE + insetDX, y * INSET_SCALE + insetDY),
    ),
    width,
    height,
    (k) => {
      if (inFrame(k)) prefIds[k] = OKINAWA_ID;
    },
  );

  const names = new Map(
    features.map((f) => [f.properties.id, f.properties.nam_ja]),
  );
  return { width, height, prefIds, hitIds, frame, names };
}
