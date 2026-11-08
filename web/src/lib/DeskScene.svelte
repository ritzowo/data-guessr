<script lang="ts">
  import { onMount } from "svelte";
  import { Application, Assets, BufferImageSource, Container, Sprite, Texture } from "pixi.js";
  import clipUrl from "../assets/scene-clip.png";
  import keyboardUrl from "../assets/scene-keyboard.png";
  import paperUrl from "../assets/scene-paper.png";
  import pcUrl from "../assets/scene-pc.png";
  import { buildPixelMap, SEA } from "./pixelMap";
  import { loadPixelFont, renderPixelText, type TextBox } from "./pixelText";
  import { blitPixels, COLORS, createScreenBuffer, fillRect, renderScreen } from "./screen";
  import { fitView, panBy, SCREEN_HEIGHT, SCREEN_WIDTH, zoomAt, type MapView } from "./viewport";

  export type Paper = { title: string; body: string; loginChecked?: boolean };

  type Props = {
    selectedId?: number | null;
    paper: Paper;
    screenMode?: "title" | "settings" | "login" | "login-exit" | "playing";
    menuIndex?: number;
    onlogin?: () => void;
    onloginexit?: () => void;
    onhover?: (id: number | null, name: string | null) => void;
    onselect?: (id: number, name: string) => void;
    /** 書類の ▶ ボタンが押されたとき */
    onnext?: () => void;
    /** ▶ ボタンを出すか */
    nextEnabled?: boolean;
  };

  let {
    selectedId = $bindable(null),
    paper,
    screenMode = "playing",
    menuIndex = 0,
    onlogin,
    onloginexit,
    onhover,
    onselect,
    onnext,
    nextEnabled = false,
  }: Props = $props();

  // 画像の大きさと、画像の中の位置（ドット単位）。絵を描き直したらここを直す。
  const PC = { width: 142, height: 157 };
  const PC_SCREEN = { x: 22, y: 19, width: 98, height: 75 };
  const KEYBOARD = { width: 196, height: 45 };
  /** キーボードの下端を Mac の下端からどれだけ下げるか（ドット） */
  const KEYBOARD_DROP = 12;
  /** Mac とキーボードのまとまりを画面の下端から上げる量（ドット） */
  const DESK_RISE = 10;
  /** Mac だけをキーボードからさらに持ち上げる量（ドット） */
  const PC_LIFT = 16;
  /** 書類を基本位置から下げる量（ドット） */
  const PAPER_DROP = 6;
  /** 左右の余白（画面の短い辺に対する割合） */
  const DESK_MARGIN_X = 0.028;
  /** 下側の余白（画面の短い辺に対する割合） */
  const DESK_MARGIN_Y = 0.02;
  /** Mac とキーボードのまとまり+上げ分の高さの上限（画面の高さに対する割合） */
  const DESK_MAX_HEIGHT = 0.98;
  /** 書類と Mac のあいだにあける隙間（CSS ピクセル） */
  const SCENE_GAP = 16;
  /** シーン全体をまとめるコンテナの最大拡大率 */
  const SCENE_MAX_ZOOM = 1.25;
  /** 拡大したシーンの端に残す余白（CSS ピクセル） */
  const SCENE_EDGE = 16;
  /** PC の上側に追加する余白（CSS ピクセル） */
  const SCENE_TOP_EXTRA = 20;
  const PAPER = { width: 88, height: 126 };
  const CLIP = { width: 22, height: 23, rise: 16 };
  const PAPER_TITLE = { x: 6, y: 31, width: 76, height: 12 };
  const PAPER_BODY = { x: 6, y: 48, width: 76, height: 60 };
  const PAPER_LOGIN_STATUS = { x: 16, y: 48, width: 66, height: 12, fontSize: 11 };
  const LOGIN_MARK_SIZE = 9;
  const LOGIN_TICK = [
    [1, 3],
    [2, 4],
    [3, 5],
    [3, 4],
    [4, 4],
    [5, 3],
    [6, 2],
    [7, 1],
  ] as const;
  const NEXT_BUTTON = { x: 76, y: 111, width: 5, height: 9 };
  const INK = [0, 0, 0] as const;
  const RED_INK = [190, 44, 39] as const;

  /** 選択中の県名ラベルの箱(画素単位)。Mac の画面の上端の中央に置く */
  const LABEL = { width: 36, height: 16, top: 2 };
  // ラベルの内側の文字の箱。枠 1px + 余白 1px をあける(都道府県名は全角 4 文字まで)
  const LABEL_TEXT = { width: 32, height: 12 };

  // 画面の 1 画素は Mac の 1 ドットのこの分の 1 の大きさ
  const SCREEN_DENSITY = SCREEN_WIDTH / PC_SCREEN.width;
  const CLICK_TOLERANCE = 4;
  const WHEEL_ZOOM = 1.25;
  /** 選択中の県の明滅の半周期 */
  const SELECT_BLINK_MS = 500;

  const map = buildPixelMap();
  const buf = createScreenBuffer();
  let view: MapView = fitView(map);

  let container: HTMLDivElement;
  let relayout: (() => void) | null = null;
  let hoverId = $state<number | null>(null);
  let screenSource: BufferImageSource | null = null;
  // 選択中の県の点滅の位相。state にせず、ticker から直接書き換える
  let blink = false;
  let loginProgress = 1;
  let loginExitProgress = 0;
  let loginElapsed = 0;
  let loginCheckProgress = 0;
  let loginCheckElapsed = 0;
  let previousLoginChecked = false;
  let wasLoginScreen = false;
  let previousScreenMode: typeof screenMode = "title";

  type TextLayer = {
    box: TextBox;
    pixels: Uint8Array;
    source: BufferImageSource;
  };
  let titleLayer: TextLayer | null = null;
  let bodyLayer: TextLayer | null = null;
  let loginStatusLayer: TextLayer | null = null;
  let nameLayer: TextLayer | null = null;
  // nameLayer に焼き付けた県名。替わったときだけ文字を描き直す
  let labelName: string | null = null;
  let nextSprite: Sprite | null = null;
  let loginStatusSprite: Sprite | null = null;
  let loginMarkSprite: Sprite | null = null;
  let loginMarkSource: BufferImageSource | null = null;
  let loginMarkPixels: Uint8Array | null = null;

  /** ▶ の形を 1 ドット = 1 ピクセルで描く（中央の行が一番長い三角形） */
  function triangleTexture(): Texture {
    const { width: w, height: h } = NEXT_BUTTON;
    const pixels = new Uint8Array(w * h * 4);
    const mid = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
      const len = Math.min(w, Math.floor(mid - Math.abs(y - mid)) + 1);
      for (let x = 0; x < len; x++) {
        const o = (y * w + x) * 4;
        pixels.set([...INK, 255], o);
      }
    }
    return new Texture({
      source: new BufferImageSource({
        resource: pixels,
        width: w,
        height: h,
        format: "rgba8unorm",
        scaleMode: "nearest",
      }),
    });
  }

  function draw() {
    if (!screenSource) return;
    if (screenMode === "playing") {
      renderScreen(buf, map, view, hoverId, selectedId, blink);
      // 地図の上に県名ラベルを焼き込む。blink で描き直しても消えない
      stampLabel();
    } else {
      drawTerminal();
    }
    screenSource.update();
  }

  function drawTerminal() {
    fillRect(buf, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, [12, 22, 15]);
    const bright = [174, 231, 132] as const;
    const dim = [102, 151, 83] as const;
    const line = (text: string, y: number, color: readonly [number, number, number] = bright) => {
      const pixels = renderPixelText(text, { width: SCREEN_WIDTH, height: 12, align: "center" }, color);
      blitPixels(buf, pixels, SCREEN_WIDTH, 0, y, color);
    };
    line("DATA GUESSR", 16);
    line("PREFECTURE DATA SYSTEM", 32, dim);
    fillRect(buf, 26, 49, SCREEN_WIDTH - 52, 1, dim);
    if (screenMode === "title") {
      line(`${menuIndex === 0 ? ">" : " "} Single`, 67, menuIndex === 0 ? bright : dim);
      line(`${menuIndex === 1 ? ">" : " "} Login`, 85, menuIndex === 1 ? bright : dim);
      line(`${menuIndex === 2 ? ">" : " "} Setting`, 103, menuIndex === 2 ? bright : dim);
      line("UP / DOWN : SELECT", 125, dim);
      line("ENTER : CONFIRM", 139, dim);
    } else if (screenMode === "login" || screenMode === "login-exit") {
      line("LOGIN", 62);
      line("AUTHENTICATION", 84, dim);
      line("ESC : BACK", 124);
    } else {
      line("SETTING", 62);
      line("ARROWS : MOVE", 84, dim);
      line("ENTER : SELECT", 100, dim);
      line("ESC : BACK", 124);
    }
  }

  function drawLoginMark(progress: number) {
    if (!loginMarkPixels || !loginMarkSource) return;
    loginMarkPixels.fill(0);
    for (let x = 0; x < 8; x++) {
      setLoginMarkPixel(x, 0, INK);
      setLoginMarkPixel(x, 7, INK);
    }
    for (let y = 0; y < 8; y++) {
      setLoginMarkPixel(0, y, INK);
      setLoginMarkPixel(7, y, INK);
    }
    const visible = Math.ceil(LOGIN_TICK.length * progress);
    for (const [x, y] of LOGIN_TICK.slice(0, visible)) setLoginMarkPixel(x, y, RED_INK);
    loginMarkSource.update();
  }

  function setLoginMarkPixel(x: number, y: number, color: readonly [number, number, number]) {
    if (!loginMarkPixels) return;
    const offset = (y * LOGIN_MARK_SIZE + x) * 4;
    loginMarkPixels.set([...color, 255], offset);
  }

  /** 選択中の県名のラベルを画面のバッファに焼き込む */
  function stampLabel() {
    if (!nameLayer || selectedId === null) return;
    const name = map.names.get(selectedId) ?? "";
    if (name !== labelName) {
      labelName = name;
      nameLayer.pixels.set(renderPixelText(name, nameLayer.box, INK));
    }
    const x = Math.floor((SCREEN_WIDTH - LABEL.width) / 2);
    const y = LABEL.top;
    // 内側は画面色にして、選択県(黒)や海の上でも文字が読めるようにする
    fillRect(buf, x, y, LABEL.width, LABEL.height, COLORS.screen);
    fillRect(buf, x, y, LABEL.width, 1, INK);
    fillRect(buf, x, y + LABEL.height - 1, LABEL.width, 1, INK);
    fillRect(buf, x, y, 1, LABEL.height, INK);
    fillRect(buf, x + LABEL.width - 1, y, 1, LABEL.height, INK);
    blitPixels(buf, nameLayer.pixels, LABEL_TEXT.width, x + 2, y + 2, INK);
  }

  function writeText(layer: TextLayer | null, text: string) {
    if (!layer) return;
    layer.pixels.set(renderPixelText(text, layer.box, INK));
    layer.source.update();
  }

  $effect(() => {
    // 読むだけで依存に登録され、変わるたびに描き直される
    void hoverId;
    void selectedId;
    void screenMode;
    void menuIndex;
    if (screenMode !== previousScreenMode) {
      previousScreenMode = screenMode;
      if (screenMode === "login") {
        loginProgress = 0;
        loginElapsed = 0;
      } else if (screenMode === "login-exit") {
        loginExitProgress = 0;
        loginElapsed = 0;
      }
    }
    relayout?.();
    draw();
  });

  $effect(() => {
    writeText(titleLayer, paper.title);
    writeText(bodyLayer, paper.body);
    writeText(loginStatusLayer, "ログイン済み");
    const checked = paper.loginChecked ?? false;
    const isLoginScreen = screenMode === "login" || screenMode === "login-exit";
    if (checked !== previousLoginChecked || (screenMode === "login" && !wasLoginScreen && checked)) {
      loginCheckProgress = 0;
      loginCheckElapsed = 0;
    }
    previousLoginChecked = checked;
    wasLoginScreen = isLoginScreen;
    drawLoginMark(checked ? loginCheckProgress : 0);
  });

  $effect(() => {
    // 先に読んでおかないと、nextSprite ができる前に依存として登録されない
    const enabled = nextEnabled;
    if (nextSprite) nextSprite.visible = enabled;
  });

  function setHover(id: number | null) {
    if (id === hoverId) return;
    hoverId = id;
    onhover?.(id, id === null ? null : (map.names.get(id) ?? null));
  }

  function createTextLayer(box: TextBox): TextLayer {
    const pixels = new Uint8Array(box.width * box.height * 4);
    const source = new BufferImageSource({
      resource: pixels,
      width: box.width,
      height: box.height,
      format: "rgba8unorm",
      scaleMode: "nearest",
    });
    return { box, pixels, source };
  }

  onMount(() => {
    const app = new Application();
    let ready = false;
    let destroyed = false;

    // シーンの表示物はすべてこのコンテナに入れ、まとめて拡大・配置する
    const scene = new Container();
    let sceneZoom = 1;
    let scenePivotX = 0;
    let scenePivotY = 0;
    let sceneX = 0;
    let sceneY = 0;

    const pcSprite = new Sprite();
    const keyboardSprite = new Sprite();
    const paperSprite = new Sprite();
    const clipSprite = new Sprite();
    let screenSprite: Sprite | null = null;
    let titleSprite: Sprite | null = null;
    let bodySprite: Sprite | null = null;
    let onTick: ((ticker: { deltaMS: number }) => void) | null = null;

    // 画面の位置（CSS ピクセル）と、画面の 1 画素の大きさ（CSS ピクセル）
    let screenX = 0;
    let screenY = 0;
    let pixelSize = 1;
    // ▶ ボタンの範囲（CSS ピクセル）
    let next = { x: 0, y: 0, width: 0, height: 0 };
    let loginAction = { x: 0, y: 0, width: 0, height: 0 };

    // 書類は左 3 割の中央、Mac とキーボードは右端よりに置く。どちらも同じ倍率にしてドットを揃える。
    // Mac のドットも画面の画素もデバイスピクセルの整数倍になるよう、
    // 倍率を SCREEN_DENSITY の倍数に揃える。
    function layout() {
      const dpr = app.renderer.resolution;
      const { width, height } = app.screen;
      const snap = (v: number) => Math.round(v * dpr) / dpr;

      pcSprite.visible = true;
      keyboardSprite.visible = true;
      const showPaper = screenMode === "playing" || screenMode === "login" || screenMode === "login-exit";
      paperSprite.visible = showPaper;
      clipSprite.visible = showPaper;
      if (titleSprite) titleSprite.visible = showPaper;
      if (bodySprite) bodySprite.visible = showPaper;
      const showLoginStatus = showPaper && (screenMode === "login" || screenMode === "login-exit");
      if (loginStatusSprite) loginStatusSprite.visible = showLoginStatus;
      if (loginMarkSprite) loginMarkSprite.visible = showLoginStatus;
      if (nextSprite) nextSprite.visible = screenMode === "playing" && nextEnabled;

      // 紙(全幅)と Mac のまとまり(キーボード幅)が横に並ぶ。左右の余白と隙間を引き、
      // 高さはまとまり+上げ分が画面の高さの DESK_MAX_HEIGHT 以内に収まるかで倍率を決める
      const marginX = snap(Math.min(width, height) * DESK_MARGIN_X);
      const marginY = snap(Math.min(width, height) * DESK_MARGIN_Y);
      const rowWidth = PAPER.width + KEYBOARD.width;
      const rowRoom = Math.max(0, width - marginX * 2 - SCENE_GAP);
      const deskHeight = PC.height + KEYBOARD_DROP + PC_LIFT + DESK_RISE;
      const fit = Math.floor(Math.min((rowRoom * dpr) / rowWidth, (height * DESK_MAX_HEIGHT * dpr) / deskHeight));
      const dev = Math.max(SCREEN_DENSITY, fit - (fit % SCREEN_DENSITY));
      const s = dev / dpr;

      const right = width - marginX;
      // まとまりは下端の余白から DESK_RISE 分、さらに上げて置く
      const bottom = height - marginY - DESK_RISE * s;

      // キーボードは Mac の手前に重ね、Mac の真下（左右の中央）に置く。
      // キーボードの方が広いので、キーボードを右下の余白の内側に置き、Mac をその中央に乗せる。
      const kbWidth = KEYBOARD.width * s;
      const kbX = snap(right - kbWidth);
      keyboardSprite.scale.set(s);
      keyboardSprite.position.set(kbX, snap(bottom - KEYBOARD.height * s));

      const pcX = snap(kbX + (kbWidth - PC.width * s) / 2);
      const pcY = snap(bottom - (PC.height + KEYBOARD_DROP + PC_LIFT) * s);
      pcSprite.scale.set(s);
      pcSprite.position.set(pcX, pcY);

      // 紙は基本左 3 割の中央に置くが、Mac のまとまりが大きいときは左にずらして重なりを避ける
      const rightBudget = right - KEYBOARD.width * s - SCENE_GAP - (PAPER.width / 2) * s;
      const paperCx = Math.max(marginX + (PAPER.width / 2) * s, Math.min(width * 0.3, rightBudget));
      const paperX = snap(paperCx - (PAPER.width / 2) * s);
      // 紙の上端はクリップの出幅ぶん下げ、クリップが画面に入るようにする
      const landingY = Math.max(CLIP.rise * s + marginY, (height * 0.81 - PAPER.height * s) / 2) + PAPER_DROP * s;
      const travel = height + (PAPER.height + CLIP.rise) * s;
      const fallOffset = screenMode === "login" ? -travel * (1 - loginProgress) ** 2 : 0;
      const riseOffset = screenMode === "login-exit" ? -travel * loginExitProgress ** 2 : 0;
      const paperY = snap(landingY + fallOffset + riseOffset);
      paperSprite.scale.set(s);
      paperSprite.position.set(paperX, paperY);
      clipSprite.scale.set(s);
      clipSprite.position.set(paperX + ((PAPER.width - CLIP.width) * s) / 2, paperY - CLIP.rise * s);
      titleSprite?.scale.set(s);
      titleSprite?.position.set(paperX + PAPER_TITLE.x * s, paperY + PAPER_TITLE.y * s);
      bodySprite?.scale.set(s);
      bodySprite?.position.set(paperX + PAPER_BODY.x * s, paperY + (showLoginStatus ? 68 : PAPER_BODY.y) * s);
      loginStatusSprite?.scale.set(s);
      loginStatusSprite?.position.set(paperX + PAPER_LOGIN_STATUS.x * s, paperY + PAPER_LOGIN_STATUS.y * s);
      loginMarkSprite?.scale.set(s);
      loginMarkSprite?.position.set(paperX + 6 * s, paperY + 49 * s);
      next = {
        x: paperX + NEXT_BUTTON.x * s,
        y: paperY + NEXT_BUTTON.y * s,
        width: NEXT_BUTTON.width * s,
        height: NEXT_BUTTON.height * s,
      };
      loginAction = {
        x: paperX + 8 * s,
        y: paperY + PAPER_BODY.y * s,
        width: (PAPER.width - 16) * s,
        height: PAPER_BODY.height * s,
      };
      nextSprite?.scale.set(s);
      nextSprite?.position.set(next.x, next.y);

      screenX = pcX + PC_SCREEN.x * s;
      screenY = pcY + PC_SCREEN.y * s;
      pixelSize = s / SCREEN_DENSITY;
      screenSprite?.scale.set(pixelSize);
      screenSprite?.position.set(screenX, screenY);

      // 表示物はすべてシーンコンテナに入っている。端の余白を残しつつ、
      // 画面に収まる範囲でシーン全体を拡大し、要素を大きく見せる。
      // 拡大率は連続値なので、ドット等倍の厳密さより画面に対する大きさを優先する。
      const contentLeft = paperX;
      const contentRight = kbX + KEYBOARD.width * s;
      // Keep scene transform anchored to the sheet's landing position so only the sheet moves while falling.
      const contentTop = Math.min(pcY, landingY - CLIP.rise * s);
      const contentBottom = bottom;
      const contentWidth = contentRight - contentLeft;
      const contentHeight = contentBottom - contentTop;
      sceneZoom = Math.max(
        1,
        Math.min(SCENE_MAX_ZOOM, (width - SCENE_EDGE * 2) / contentWidth, (height - SCENE_EDGE * 2) / contentHeight),
      );
      scenePivotX = (contentLeft + contentRight) / 2;
      scenePivotY = (contentTop + contentBottom) / 2;
      // 右端を揃え、縦は少し下げて PC の上に余白を作る
      sceneX = width - SCENE_EDGE - (contentWidth * sceneZoom) / 2;
      sceneY = height / 2 + SCENE_TOP_EXTRA;
      scene.pivot.set(scenePivotX, scenePivotY);
      scene.position.set(sceneX, sceneY);
      scene.scale.set(sceneZoom);
    }
    relayout = layout;

    /** クライアント座標 → シーン内のレイアウト座標（拡大前の CSS ピクセル） */
    function toLayout(e: MouseEvent) {
      const rect = container.getBoundingClientRect();
      return {
        x: scenePivotX + (e.clientX - rect.left - sceneX) / sceneZoom,
        y: scenePivotY + (e.clientY - rect.top - sceneY) / sceneZoom,
      };
    }

    /** CSS ピクセル座標 → 画面の画素座標（画面の外なら null） */
    function toScreen(e: MouseEvent) {
      const p = toLayout(e);
      const sx = (p.x - screenX) / pixelSize;
      const sy = (p.y - screenY) / pixelSize;
      if (sx < 0 || sy < 0 || sx >= SCREEN_WIDTH || sy >= SCREEN_HEIGHT) {
        return null;
      }
      return { sx, sy };
    }

    /** ▶ ボタンの上か。押しやすいよう、絵の周り 2 ドット分も含める */
    function overNext(e: MouseEvent): boolean {
      if (!nextEnabled) return false;
      const { x, y } = toLayout(e);
      const margin = (next.width / NEXT_BUTTON.width) * 2;
      return (
        x >= next.x - margin &&
        x < next.x + next.width + margin &&
        y >= next.y - margin &&
        y < next.y + next.height + margin
      );
    }

    function overLoginAction(e: MouseEvent): boolean {
      if (screenMode !== "login" || loginProgress < 1) return false;
      const { x, y } = toLayout(e);
      return (
        x >= loginAction.x &&
        x < loginAction.x + loginAction.width &&
        y >= loginAction.y &&
        y < loginAction.y + loginAction.height
      );
    }

    function hitAt(p: { sx: number; sy: number } | null): number | null {
      if (!p) return null;
      const id = buf.hitIds[Math.floor(p.sy) * SCREEN_WIDTH + Math.floor(p.sx)];
      return id === SEA ? null : id;
    }

    let drag: {
      clientX: number;
      clientY: number;
      view: MapView;
      moved: boolean;
    } | null = null;

    let nextPressed = false;
    let loginActionPressed = false;

    function updateCursor(p: { sx: number; sy: number } | null, e: MouseEvent) {
      if (drag?.moved) container.style.cursor = "grabbing";
      else if (overNext(e)) container.style.cursor = "pointer";
      else if (overLoginAction(e)) container.style.cursor = "pointer";
      else if (hitAt(p) !== null) container.style.cursor = "pointer";
      else if (p) container.style.cursor = "grab";
      else container.style.cursor = "default";
    }

    const onDown = (e: PointerEvent) => {
      nextPressed = overNext(e);
      loginActionPressed = overLoginAction(e);
      if (!toScreen(e) && !loginActionPressed) return;
      container.setPointerCapture(e.pointerId);
      if (loginActionPressed) return;
      drag = { clientX: e.clientX, clientY: e.clientY, view, moved: false };
    };

    const onMove = (e: PointerEvent) => {
      const p = toScreen(e);
      if (drag) {
        const dx = e.clientX - drag.clientX;
        const dy = e.clientY - drag.clientY;
        if (!drag.moved && Math.hypot(dx, dy) >= CLICK_TOLERANCE) {
          drag.moved = true;
          setHover(null);
        }
        if (drag.moved) {
          view = panBy(drag.view, dx / (pixelSize * sceneZoom), dy / (pixelSize * sceneZoom), map);
          draw();
        }
      } else {
        setHover(hitAt(p));
      }
      updateCursor(p, e);
    };

    const onUp = (e: PointerEvent) => {
      const p = toScreen(e);
      const wasClick = drag && !drag.moved;
      drag = null;
      if (container.hasPointerCapture(e.pointerId)) {
        container.releasePointerCapture(e.pointerId);
      }
      const id = hitAt(p);
      if (loginActionPressed && overLoginAction(e)) onlogin?.();
      loginActionPressed = false;
      if (wasClick && id !== null) {
        selectedId = id;
        onselect?.(id, map.names.get(id) ?? "");
      }
      if (nextPressed && overNext(e)) onnext?.();
      nextPressed = false;
      setHover(id);
      updateCursor(p, e);
    };

    const onLeave = () => {
      if (!drag) setHover(null);
    };

    const onWheel = (e: WheelEvent) => {
      const p = toScreen(e);
      if (!p) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM;
      view = zoomAt(view, factor, p.sx, p.sy, map);
      draw();
      setHover(hitAt(p));
      updateCursor(p, e);
    };

    Promise.all([
      app.init({
        resizeTo: container,
        backgroundAlpha: 0,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      }),
      Assets.load<Texture>(pcUrl),
      Assets.load<Texture>(paperUrl),
      Assets.load<Texture>(keyboardUrl),
      Assets.load<Texture>(clipUrl),
      loadPixelFont(),
    ])
      .then(([, pcTexture, paperTexture, keyboardTexture, clipTexture]) => {
        if (destroyed) {
          app.destroy({ removeView: true });
          return;
        }
        ready = true;
        container.appendChild(app.canvas);

        for (const t of [pcTexture, paperTexture, keyboardTexture, clipTexture]) {
          t.source.scaleMode = "nearest";
        }
        pcSprite.texture = pcTexture;
        paperSprite.texture = paperTexture;
        keyboardSprite.texture = keyboardTexture;
        clipSprite.texture = clipTexture;

        screenSource = new BufferImageSource({
          resource: buf.pixels,
          width: SCREEN_WIDTH,
          height: SCREEN_HEIGHT,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        screenSprite = new Sprite(new Texture({ source: screenSource }));

        titleLayer = createTextLayer({ ...PAPER_TITLE, align: "center" });
        bodyLayer = createTextLayer(PAPER_BODY);
        loginStatusLayer = createTextLayer(PAPER_LOGIN_STATUS);
        loginMarkPixels = new Uint8Array(LOGIN_MARK_SIZE * LOGIN_MARK_SIZE * 4);
        loginMarkSource = new BufferImageSource({
          resource: loginMarkPixels,
          width: LOGIN_MARK_SIZE,
          height: LOGIN_MARK_SIZE,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        drawLoginMark(0);
        // 画面に焼き込むので sprite にはしない
        nameLayer = createTextLayer({ ...LABEL_TEXT, align: "center" });
        titleSprite = new Sprite(new Texture({ source: titleLayer.source }));
        bodySprite = new Sprite(new Texture({ source: bodyLayer.source }));
        loginStatusSprite = new Sprite(new Texture({ source: loginStatusLayer.source }));
        loginMarkSprite = new Sprite(new Texture({ source: loginMarkSource }));
        nextSprite = new Sprite(triangleTexture());
        nextSprite.visible = nextEnabled;

        // 画面の四隅の丸みは、上に重ねる Mac の黒いベゼルが隠す
        app.stage.addChild(scene);
        scene.addChild(
          paperSprite,
          titleSprite,
          bodySprite,
          loginStatusSprite,
          loginMarkSprite,
          nextSprite,
          clipSprite,
          screenSprite,
          pcSprite,
          keyboardSprite,
        );

        draw();
        writeText(titleLayer, paper.title);
        writeText(bodyLayer, paper.body);
        writeText(loginStatusLayer, "ログイン済み");
        layout();
        app.renderer.on("resize", layout);

        // 選択中の県を半周期ごとに明滅させる。描き直すのは位相が替わったときだけ
        let blinkElapsed = 0;
        onTick = (ticker) => {
          if ((screenMode === "login" && loginProgress < 1) || (screenMode === "login-exit" && loginExitProgress < 1)) {
            loginElapsed += ticker.deltaMS;
            if (screenMode === "login") loginProgress = Math.min(1, loginElapsed / 850);
            else loginExitProgress = Math.min(1, loginElapsed / 500);
            layout();
            if (screenMode === "login-exit" && loginExitProgress >= 1) onloginexit?.();
          }
          if (paper.loginChecked && loginCheckProgress < 1 && screenMode === "login" && loginProgress >= 1) {
            loginCheckElapsed += ticker.deltaMS;
            loginCheckProgress = Math.min(1, loginCheckElapsed / 460);
            drawLoginMark(loginCheckProgress);
          }
          blinkElapsed += ticker.deltaMS;
          if (blinkElapsed >= SELECT_BLINK_MS) {
            blinkElapsed %= SELECT_BLINK_MS;
            blink = !blink;
            if (selectedId !== null && screenMode === "playing") draw();
          }
        };
        app.ticker.add(onTick);
      })
      .catch((err) => {
        console.error("DeskScene: 初期化に失敗しました", err);
      });

    container.addEventListener("pointerdown", onDown);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerup", onUp);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      destroyed = true;
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("wheel", onWheel);
      if (ready) {
        // 画像ファイルのテクスチャは Assets のキャッシュに残すので破棄しない
        for (const sprite of [screenSprite, titleSprite, bodySprite, loginStatusSprite, loginMarkSprite, nextSprite]) {
          sprite?.texture.destroy(true);
        }
        if (onTick) app.ticker.remove(onTick);
        app.destroy({ removeView: true }, { children: true });
      }
      screenSource = null;
      relayout = null;
      titleLayer = null;
      bodyLayer = null;
      loginStatusLayer = null;
      nameLayer = null;
      labelName = null;
      nextSprite = null;
      loginStatusSprite = null;
      loginMarkSprite = null;
      loginMarkSource = null;
      loginMarkPixels = null;
    };
  });
</script>

<div
  bind:this={container}
  class="fixed inset-0 touch-none select-none"
  role="img"
  aria-label="日本の都道府県地図と書類"
></div>
