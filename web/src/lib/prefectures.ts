import type { Feature, Geometry, Position } from "geojson";
import { geoArea } from "d3-geo";
import raw from "../data/japan.json";

export type PrefProps = {
  /** 県コード 1-47 */
  id: number;
  /** 和名（例: 東京都） */
  nam_ja: string;
  /** 英名（例: Tokyo To） */
  nam: string;
};

export type PrefFeature = Feature<Geometry, PrefProps>;

const fc = raw as unknown as { features: PrefFeature[] };

/** MultiPolygon / Polygon の全リングを反転する */
function reverseRings(geometry: Geometry): Geometry {
  if (geometry.type === "Polygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((ring: Position[]) =>
        ring.slice().reverse(),
      ),
    };
  }
  if (geometry.type === "MultiPolygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((poly: Position[][]) =>
        poly.map((ring) => ring.slice().reverse()),
      ),
    };
  }
  return geometry;
}

/**
 * d3-geo は外周リングが反時計回り(CCW)である前提。
 * 巻き方向が逆だと geoArea が 2π(半球)を超え、投影時に地球の裏側＝全球扱いになる。
 * その場合はリングを反転して正規化する。
 */
function normalizeWinding(feature: PrefFeature): PrefFeature {
  if (geoArea(feature) > 2 * Math.PI) {
    return { ...feature, geometry: reverseRings(feature.geometry) };
  }
  return feature;
}

let cache: PrefFeature[] | null = null;

/** 47 都道府県のフィーチャ配列（巻き方向を正規化済み） */
export function getPrefectures(): PrefFeature[] {
  if (!cache) cache = fc.features.map(normalizeWinding);
  return cache;
}
