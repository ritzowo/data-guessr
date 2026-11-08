import fontUrl from "../assets/fonts/k8x12.woff2";

export const PIXEL_FONT = "k8x12";
/** k8x12 の 1 文字は 8 × 12 ドット（全角）、半角は幅 4 ドット */
export const PIXEL_FONT_SIZE = 12;

let loading: Promise<void> | null = null;

export function loadPixelFont(): Promise<void> {
  loading ??= (async () => {
    const face = new FontFace(PIXEL_FONT, `url(${fontUrl})`);
    await face.load();
    document.fonts.add(face);
  })();
  return loading;
}

/** 1 文字ずつ幅を測り、maxWidth を超える前で折り返す（日本語は単語の区切りがないため） */
export function wrapText(text: string, maxWidth: number, measure: (ch: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    let width = 0;
    for (const ch of paragraph) {
      const w = measure(ch);
      if (line && width + w > maxWidth) {
        lines.push(line);
        line = "";
        width = 0;
      }
      line += ch;
      width += w;
    }
    lines.push(line);
  }
  return lines;
}

/** 半端な濃さのピクセルを無くし、文字色か透明のどちらかにする */
export function binarize(
  alpha: Uint8ClampedArray | Uint8Array,
  out: Uint8Array,
  color: readonly [number, number, number],
): void {
  for (let k = 0; k * 4 < alpha.length; k++) {
    const o = k * 4;
    const on = alpha[o + 3] >= 128;
    out[o] = color[0];
    out[o + 1] = color[1];
    out[o + 2] = color[2];
    out[o + 3] = on ? 255 : 0;
  }
}

export type TextBox = {
  width: number;
  height: number;
  align?: "left" | "center";
  fontSize?: number;
};

/**
 * 文字をドット単位で描いた RGBA 画像を返す（1 ピクセル = 1 ドット）。
 * はみ出した行は描かない。
 */
export function renderPixelText(text: string, box: TextBox, color: readonly [number, number, number]): Uint8Array {
  const canvas = document.createElement("canvas");
  canvas.width = box.width;
  canvas.height = box.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const fontSize = box.fontSize ?? PIXEL_FONT_SIZE;
  ctx.font = `${fontSize}px ${PIXEL_FONT}`;
  ctx.textBaseline = "top";
  ctx.fillStyle = "#000";

  const measure = (ch: string) => Math.round(ctx.measureText(ch).width);
  const lines = wrapText(text, box.width, measure);
  const maxLines = Math.floor(box.height / fontSize);

  lines.slice(0, maxLines).forEach((line, row) => {
    const chars = [...line];
    const lineWidth = chars.reduce((w, ch) => w + measure(ch), 0);
    // 文字の位置を整数に揃えて、ドットが格子からずれないようにする
    let x = box.align === "center" ? Math.floor((box.width - lineWidth) / 2) : 0;
    for (const ch of chars) {
      ctx.fillText(ch, x, row * fontSize);
      x += measure(ch);
    }
  });

  const image = ctx.getImageData(0, 0, box.width, box.height);
  const out = new Uint8Array(box.width * box.height * 4);
  binarize(image.data, out, color);
  return out;
}
