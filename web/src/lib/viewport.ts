/** Mac の画面の解像度（画面の画素） */
export const SCREEN_WIDTH = 196;
export const SCREEN_HEIGHT = 150;

export type MapView = {
  /** 画面の中心に来る地図上の点（マス単位） */
  cx: number;
  cy: number;
  /** 地図 1 マスあたりの画面の画素数 */
  scale: number;
};

export type MapSize = { width: number; height: number };

/** 最小は地図全体が画面に収まる倍率、最大は 1 マスが画面の 1 画素になる倍率 */
export function scaleRange(map: MapSize): { min: number; max: number } {
  const min = Math.min(SCREEN_WIDTH / map.width, SCREEN_HEIGHT / map.height);
  return { min, max: Math.max(min, 1) };
}

/** 画面の幅・高さのうち、地図と重ねておく割合（地図の方が小さければ地図の大きさに対して） */
const KEEP_COVERED = 0.75;

/** 地図を見失わないよう、画面と地図の重なりが一定以上残る範囲に中心を制限する */
export function clampView(view: MapView, map: MapSize): MapView {
  const { min, max } = scaleRange(map);
  const scale = Math.min(max, Math.max(min, view.scale));
  const clampAxis = (c: number, screen: number, size: number) => {
    const half = screen / 2 / scale;
    const need = Math.min(2 * half, size) * KEEP_COVERED;
    return Math.min(size - need + half, Math.max(need - half, c));
  };
  return {
    scale,
    cx: clampAxis(view.cx, SCREEN_WIDTH, map.width),
    cy: clampAxis(view.cy, SCREEN_HEIGHT, map.height),
  };
}

export function fitView(map: MapSize): MapView {
  return { cx: map.width / 2, cy: map.height / 2, scale: scaleRange(map).min };
}

/** 画面の画素座標 → 地図のマス座標 */
export function screenToMap(view: MapView, sx: number, sy: number) {
  return {
    x: view.cx + (sx - SCREEN_WIDTH / 2) / view.scale,
    y: view.cy + (sy - SCREEN_HEIGHT / 2) / view.scale,
  };
}

/** (sx, sy) の下にある地図上の点を動かさずに倍率を factor 倍する */
export function zoomAt(
  view: MapView,
  factor: number,
  sx: number,
  sy: number,
  map: MapSize,
): MapView {
  const { min, max } = scaleRange(map);
  const scale = Math.min(max, Math.max(min, view.scale * factor));
  const p = screenToMap(view, sx, sy);
  return clampView(
    {
      scale,
      cx: p.x - (sx - SCREEN_WIDTH / 2) / scale,
      cy: p.y - (sy - SCREEN_HEIGHT / 2) / scale,
    },
    map,
  );
}

/** 画面の画素で (dx, dy) だけ地図を動かす */
export function panBy(
  view: MapView,
  dx: number,
  dy: number,
  map: MapSize,
): MapView {
  return clampView(
    {
      scale: view.scale,
      cx: view.cx - dx / view.scale,
      cy: view.cy - dy / view.scale,
    },
    map,
  );
}
