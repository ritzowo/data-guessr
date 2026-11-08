import { SEA, type PixelMap } from "./pixelMap";
import { screenToMap, SCREEN_HEIGHT, SCREEN_WIDTH, type MapView } from "./viewport";

export const COLORS = {
  screen: [0xe4, 0xff, 0x7b],
  grid: [0xd3, 0xeb, 0x6c],
  pref: [0x7e, 0x89, 0x49],
  hover: [0xb0, 0xc4, 0x5f],
  selected: [0x2b, 0x2c, 0x25],
  border: [0xe4, 0xff, 0x7b],
  frame: [0x7e, 0x89, 0x49],
} as const;

/** 地図座標上のグリッド間隔。パンとズームに合わせて画面上の間隔も変わる */
export const SCREEN_GRID_SIZE = 48;

function screenBackgroundAt(mapX: number, mapY: number, scale: number): readonly [number, number, number] {
  const lineWidth = 0.55 / scale;
  const xDistance = Math.abs(mapX - Math.round(mapX / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE);
  const yDistance = Math.abs(mapY - Math.round(mapY / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE);
  return xDistance <= lineWidth || yDistance <= lineWidth ? COLORS.grid : COLORS.screen;
}

export type ScreenBuffer = {
  /** RGBA */
  pixels: Uint8Array;
  /** 画面の各画素の当たり判定用の県コード */
  hitIds: Uint8Array;
  prefIds: Uint8Array;
};

export function createScreenBuffer(): ScreenBuffer {
  const size = SCREEN_WIDTH * SCREEN_HEIGHT;
  return {
    pixels: new Uint8Array(size * 4),
    hitIds: new Uint8Array(size),
    prefIds: new Uint8Array(size),
  };
}

/** buf の矩形を color で塗る。画面の外にはみ出した部分は塗らない */
export function fillRect(
  buf: ScreenBuffer,
  x: number,
  y: number,
  width: number,
  height: number,
  color: readonly [number, number, number],
): void {
  for (let sy = Math.max(0, y); sy < Math.min(SCREEN_HEIGHT, y + height); sy++) {
    for (let sx = Math.max(0, x); sx < Math.min(SCREEN_WIDTH, x + width); sx++) {
      const o = (sy * SCREEN_WIDTH + sx) * 4;
      buf.pixels[o] = color[0];
      buf.pixels[o + 1] = color[1];
      buf.pixels[o + 2] = color[2];
      buf.pixels[o + 3] = 255;
    }
  }
}

/** RGBA の画素画像を buf に重ねる。alpha が 128 以上の画素だけ color で塗る */
export function blitPixels(
  buf: ScreenBuffer,
  image: Uint8Array,
  width: number,
  x: number,
  y: number,
  color: readonly [number, number, number],
): void {
  const height = image.length / 4 / width;
  for (let sy = 0; sy < height; sy++) {
    for (let sx = 0; sx < width; sx++) {
      const ix = x + sx;
      const iy = y + sy;
      if (ix < 0 || iy < 0 || ix >= SCREEN_WIDTH || iy >= SCREEN_HEIGHT) continue;
      if (image[(sy * width + sx) * 4 + 3] < 128) continue;
      const o = (iy * SCREEN_WIDTH + ix) * 4;
      buf.pixels[o] = color[0];
      buf.pixels[o + 1] = color[1];
      buf.pixels[o + 2] = color[2];
      buf.pixels[o + 3] = 255;
    }
  }
}

/**
 * 画面の各画素の中心が当たる地図のマスを引いて画面を描く。
 * 県境と沖縄の枠は画面の画素で描くので、どの倍率でも太さは 1 画素になる。
 * @param blink true の位相では選択中の県を選択色ではなく画面色で塗る。
 *   呼び出し側がこのトグルを繰り返すと、選択中の県が明滅して見える。
 */
export function renderScreen(
  buf: ScreenBuffer,
  map: PixelMap,
  view: MapView,
  hoverId: number | null,
  selectedId: number | null,
  blink = false,
): void {
  const W = SCREEN_WIDTH;
  const H = SCREEN_HEIGHT;
  const { pixels, hitIds, prefIds } = buf;

  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const p = screenToMap(view, sx + 0.5, sy + 0.5);
      const gx = Math.floor(p.x);
      const gy = Math.floor(p.y);
      const k = sy * W + sx;
      if (gx < 0 || gy < 0 || gx >= map.width || gy >= map.height) {
        prefIds[k] = SEA;
        hitIds[k] = SEA;
      } else {
        const g = gy * map.width + gx;
        prefIds[k] = map.prefIds[g];
        hitIds[k] = map.hitIds[g];
      }
    }
  }

  // 沖縄の枠を画面の画素に置き換える
  const tl = mapToScreen(view, map.frame.x, map.frame.y);
  const br = mapToScreen(view, map.frame.x + map.frame.width, map.frame.y + map.frame.height);
  const fx0 = Math.round(tl.x);
  const fy0 = Math.round(tl.y);
  const fx1 = Math.round(br.x) - 1;
  const fy1 = Math.round(br.y) - 1;
  const isFrame = (sx: number, sy: number) =>
    ((sx === fx0 || sx === fx1) && sy >= fy0 && sy <= fy1) || ((sy === fy0 || sy === fy1) && sx >= fx0 && sx <= fx1);

  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      const k = sy * W + sx;
      const id = prefIds[k];
      const mapPoint = screenToMap(view, sx + 0.5, sy + 0.5);
      let color: readonly number[];
      if (isFrame(sx, sy)) {
        color = COLORS.frame;
      } else if (id === SEA) {
        color = screenBackgroundAt(mapPoint.x, mapPoint.y, view.scale);
      } else {
        // 県境は左と上だけで判定し、線の太さを 1 画素にする
        const left = sx > 0 ? prefIds[k - 1] : SEA;
        const top = sy > 0 ? prefIds[k - W] : SEA;
        if ((left !== SEA && left !== id) || (top !== SEA && top !== id)) {
          color = COLORS.border;
        } else if (id === selectedId) {
          // blink の位相では背景に溶け込ませ、選択中の県を明滅させる
          color = blink ? screenBackgroundAt(mapPoint.x, mapPoint.y, view.scale) : COLORS.selected;
        } else if (id === hoverId) {
          color = COLORS.hover;
        } else {
          color = COLORS.pref;
        }
      }
      const o = k * 4;
      pixels[o] = color[0];
      pixels[o + 1] = color[1];
      pixels[o + 2] = color[2];
      pixels[o + 3] = 255;
    }
  }
}

function mapToScreen(view: MapView, x: number, y: number) {
  return {
    x: (x - view.cx) * view.scale + SCREEN_WIDTH / 2,
    y: (y - view.cy) * view.scale + SCREEN_HEIGHT / 2,
  };
}
