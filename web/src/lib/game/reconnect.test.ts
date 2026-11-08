import { describe, expect, it } from "vitest";
import { MAX_RECONNECT_ATTEMPTS, reconnectDelay, shouldReconnect } from "./reconnect";

describe("shouldReconnect", () => {
  it("予期せず切れたときは、上限までつなぎ直す", () => {
    expect(shouldReconnect(1006, 0)).toBe(true);
    expect(shouldReconnect(1006, MAX_RECONNECT_ATTEMPTS - 1)).toBe(true);
    expect(shouldReconnect(1006, MAX_RECONNECT_ATTEMPTS)).toBe(false);
  });

  it("こちらから閉じたときや、サーバーが理由をつけて閉じたときはつなぎ直さない", () => {
    expect(shouldReconnect(1000, 0)).toBe(false);
    expect(shouldReconnect(1008, 0)).toBe(false);
    expect(shouldReconnect(1011, 0)).toBe(false);
  });
});

describe("reconnectDelay", () => {
  it("回数とともに倍々に伸び、8秒で止まる", () => {
    expect(reconnectDelay(0, 1)).toBe(500);
    expect(reconnectDelay(1, 1)).toBe(1000);
    expect(reconnectDelay(10, 1)).toBe(8000);
  });

  it("ばらつきで半分まで短くなる", () => {
    expect(reconnectDelay(1, 0)).toBe(500);
  });
});
