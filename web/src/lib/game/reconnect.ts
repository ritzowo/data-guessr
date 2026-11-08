export const MAX_RECONNECT_ATTEMPTS = 5;

// こちらから閉じたとき（1000）と、サーバーが理由をつけて閉じたとき（1008, 1011）は、つなぎ直しても同じ結果になる
const FINAL_CLOSE_CODES = new Set([1000, 1008, 1011]);

export const shouldReconnect = (closeCode: number, attempt: number) =>
  !FINAL_CLOSE_CODES.has(closeCode) && attempt < MAX_RECONNECT_ATTEMPTS;

// 0.5秒から倍々に待ち、最大8秒。デプロイで全員が同時に切れても集中しないよう、ばらつきを入れる
export const reconnectDelay = (attempt: number, random = Math.random()) =>
  Math.min(500 * 2 ** attempt, 8000) * (0.5 + random / 2);
