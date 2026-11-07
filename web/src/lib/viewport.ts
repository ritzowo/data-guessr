// ドットがにじまないよう、地図の 1 ドットは常にデバイスピクセルの整数倍にする

export type Rect = { x: number; y: number; width: number; height: number };

export type MapView = {
  /** 地図 1 ドットあたりのデバイスピクセル数（整数） */
  zoom: number;
  x: number;
  y: number;
};

export type ZoomRange = { min: number; max: number };

const MAX_ZOOM_FACTOR = 8;
const KEEP_VISIBLE = 0.25;

export function zoomRange(
  screen: Rect,
  mapWidth: number,
  mapHeight: number,
  dpr: number,
): ZoomRange {
  const min = Math.max(
    1,
    Math.floor(
      Math.min(
        (screen.width * dpr) / mapWidth,
        (screen.height * dpr) / mapHeight,
      ),
    ),
  );
  return { min, max: min * MAX_ZOOM_FACTOR };
}

const snap = (v: number, dpr: number) => Math.round(v * dpr) / dpr;

/**
 * 地図を見失わないよう、地図と画面の重なりが一定以上残る範囲に位置を制限する。
 * 隙間を許すのは、地図の端の近くでもカーソル位置を基準にした拡大を崩さないため。
 */
export function clampView(
  view: MapView,
  screen: Rect,
  mapWidth: number,
  mapHeight: number,
  dpr: number,
): MapView {
  const scale = view.zoom / dpr;
  const w = mapWidth * scale;
  const h = mapHeight * scale;

  const clampAxis = (pos: number, size: number, start: number, len: number) => {
    const keep = Math.min(size, len) * KEEP_VISIBLE;
    return Math.min(start + len - keep, Math.max(start - size + keep, pos));
  };

  return {
    zoom: view.zoom,
    x: snap(clampAxis(view.x, w, screen.x, screen.width), dpr),
    y: snap(clampAxis(view.y, h, screen.y, screen.height), dpr),
  };
}

export function fitView(
  screen: Rect,
  mapWidth: number,
  mapHeight: number,
  dpr: number,
): MapView {
  const { min } = zoomRange(screen, mapWidth, mapHeight, dpr);
  const scale = min / dpr;
  return clampView(
    {
      zoom: min,
      x: screen.x + (screen.width - mapWidth * scale) / 2,
      y: screen.y + (screen.height - mapHeight * scale) / 2,
    },
    screen,
    mapWidth,
    mapHeight,
    dpr,
  );
}

export function zoomAt(
  view: MapView,
  nextZoom: number,
  anchorX: number,
  anchorY: number,
  screen: Rect,
  mapWidth: number,
  mapHeight: number,
  dpr: number,
): MapView {
  const { min, max } = zoomRange(screen, mapWidth, mapHeight, dpr);
  const zoom = Math.min(max, Math.max(min, Math.round(nextZoom)));
  if (zoom === view.zoom) return view;
  const ratio = zoom / view.zoom;
  return clampView(
    {
      zoom,
      x: anchorX - (anchorX - view.x) * ratio,
      y: anchorY - (anchorY - view.y) * ratio,
    },
    screen,
    mapWidth,
    mapHeight,
    dpr,
  );
}

export function toCell(
  view: MapView,
  px: number,
  py: number,
  mapWidth: number,
  mapHeight: number,
  dpr: number,
): { gx: number; gy: number } | null {
  const scale = view.zoom / dpr;
  const gx = Math.floor((px - view.x) / scale);
  const gy = Math.floor((py - view.y) / scale);
  if (gx < 0 || gy < 0 || gx >= mapWidth || gy >= mapHeight) return null;
  return { gx, gy };
}

export function contains(rect: Rect, px: number, py: number): boolean {
  return (
    px >= rect.x &&
    py >= rect.y &&
    px < rect.x + rect.width &&
    py < rect.y + rect.height
  );
}
