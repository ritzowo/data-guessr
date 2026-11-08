<script lang="ts">
  import { onMount } from "svelte";
  import DeskScene, { type Paper } from "./lib/DeskScene.svelte";
  import { formatDiff, formatPage, formatValue } from "./lib/game/format";
  import { GameSession } from "./lib/game/session.svelte";
  import { secondsUntil } from "./lib/game/state";
  import { getPrefectures } from "./lib/prefectures";

  const prefectureNames = new Map(getPrefectures().map((f) => [f.properties.id, f.properties.nam_ja]));

  let selectedId = $state<number | null>(null);
  // 次のラウンドまでの秒数を進めるための今の時刻。1秒ごとに更新する
  let now = $state(Date.now());
  let session = $state<GameSession | null>(null);
  let screenMode = $state<"title" | "settings" | "login" | "login-exit" | "playing">("title");
  let menuIndex = $state(0);
  let authUser = $state<{ id: string; name: string } | null>(null);
  let authError = $state<string | null>(null);
  let loginPopup: WindowProxy | null = null;
  let loginPopupPoll: number | undefined;

  onMount(() => {
    void fetchCurrentUser().then(resumeSavedRoom);

    const onAuthMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== loginPopup ||
        event.data?.type !== "data-guessr:login-complete"
      )
        return;
      if (loginPopupPoll !== undefined) window.clearInterval(loginPopupPoll);
      loginPopupPoll = undefined;
      loginPopup = null;
      authError = null;
      void fetchCurrentUser();
    };
    window.addEventListener("message", onAuthMessage);
    const clock = window.setInterval(() => (now = Date.now()), 1000);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener("message", onAuthMessage);
      if (loginPopupPoll !== undefined) window.clearInterval(loginPopupPoll);
    };
  });

  async function fetchCurrentUser() {
    try {
      const response = await fetch("/api/users/me", { credentials: "include" });
      if (!response.ok) {
        authUser = null;
        return;
      }
      authUser = await response.json();
    } catch (err) {
      console.error("ログイン状態の確認に失敗しました", err);
    }
  }

  function beginLogin() {
    authError = null;
    const popup = window.open("/api/auth/google", "data-guessr-login", "popup,width=520,height=700");
    if (!popup) authError = "ログイン画面を開けません。ポップアップを許可してください。";
    else {
      loginPopup = popup;
      if (loginPopupPoll !== undefined) window.clearInterval(loginPopupPoll);
      loginPopupPoll = window.setInterval(() => {
        if (!popup.closed) return;
        if (loginPopupPoll !== undefined) window.clearInterval(loginPopupPoll);
        loginPopupPoll = undefined;
        loginPopup = null;
        void fetchCurrentUser();
      }, 300);
    }
  }

  async function logout() {
    authError = null;
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) throw new Error(`Logout failed (${response.status})`);
      authUser = null;
      session?.leave();
      session = null;
    } catch (err) {
      console.error("ログアウトに失敗しました", err);
      authError = "ログアウトに失敗しました";
    }
  }

  // ログインしているユーザーのセッション。ユーザーが替わったら作り直す
  function sessionFor(userId: string) {
    if (!session || session.userId !== userId) {
      session?.leave();
      session = new GameSession(userId);
    }
    return session;
  }

  // 読み直す前に遊んでいたルームがあれば、続きから始める
  function resumeSavedRoom() {
    const roomId = GameSession.savedRoomId();
    if (!authUser || !roomId) return;
    sessionFor(authUser.id).join(roomId);
    screenMode = "playing";
  }

  async function startGame() {
    if (!authUser) {
      screenMode = "login";
      return;
    }
    selectedId = null;
    screenMode = "playing";
    try {
      await sessionFor(authUser.id).createRoom();
    } catch (err) {
      console.error("ルームを作成できませんでした", err);
      screenMode = "title";
    }
  }

  function backToTitle() {
    session?.leave();
    selectedId = null;
    screenMode = "title";
  }

  const game = $derived(session?.game ?? null);
  const materials = $derived(game?.phase === "playing" ? game.round.materials : []);
  // 自分の回答を送った後、全員がそろって公開されるまで
  const waitingReveal = $derived(game?.phase === "playing" && (game.answer !== null || session?.pending === "answer"));
  const canAnswer = $derived(game?.phase === "playing" && !waitingReveal && session?.pending === null);

  // 書類に出している資料。新しい資料が届いたら、最新を出す
  let viewIndex = $state(0);
  $effect(() => {
    viewIndex = Math.max(0, materials.length - 1);
  });
  const viewedMaterial = $derived(materials[viewIndex]);

  // 右上に出すラウンド数と、ラウンド終了の後に次へ自動で進むまでの秒数
  const hud = $derived.by(() => {
    if (screenMode !== "playing" || (game?.phase !== "playing" && game?.phase !== "revealed")) return null;
    const { roundNumber, totalRounds } = game.round;
    const next = roundNumber === totalRounds ? "結果" : "次のラウンド";
    const time = game.phase === "revealed" ? `${next}まで ${secondsUntil(game.advanceAt, now)}秒` : null;
    return { round: `${roundNumber}/${totalRounds}`, time };
  });

  // 新しいラウンドが始まったら選択を消す。正解は bot が知らせるので、画面には出さない
  let shownRound = 0;
  $effect(() => {
    if (game?.phase === "playing" && game.round.roundNumber !== shownRound) {
      shownRound = game.round.roundNumber;
      selectedId = game.answer;
    }
  });

  // ▶ の役割は、今の状態で変わる
  const nextAction = $derived.by((): (() => void) | null => {
    if (!session) return null;
    if (session.connection.status === "closed") {
      const { roomId } = session;
      return roomId ? () => session?.join(roomId) : backToTitle;
    }
    if (game?.phase === "playing" && !waitingReveal) {
      // 前の資料を見返している途中なら次の資料へ、最新ならまだ開いていない資料を開く
      if (viewIndex < materials.length - 1) return () => viewIndex++;
      if (canAnswer && materials.length < game.round.materialCount) return session.openMaterial;
      return null;
    }
    if (game?.phase === "revealed") return session.nextRound;
    return null;
  });

  // ◀ はプレイ中は前の資料へ、最終結果ではタイトルへ戻る
  const prevAction = $derived.by((): (() => void) | null => {
    if (game?.phase === "finished") return backToTitle;
    if (game?.phase === "playing" && !waitingReveal && viewIndex > 0) return () => viewIndex--;
    return null;
  });

  function onKeyDown(event: KeyboardEvent) {
    // 最終結果からは Enter でタイトルに戻る
    if (screenMode === "playing" && game?.phase === "finished" && event.key === "Enter") {
      event.preventDefault();
      backToTitle();
      return;
    }
    if (screenMode === "playing") return;
    if (event.repeat) return;
    if (event.key === "Escape" && screenMode === "settings") {
      screenMode = "title";
      return;
    }
    if (event.key === "Escape" && screenMode === "login") {
      screenMode = "login-exit";
      return;
    }
    if (screenMode === "login" || screenMode === "login-exit") return;
    if (screenMode === "title" && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      menuIndex = (menuIndex + (event.key === "ArrowDown" ? 1 : -1) + 3) % 3;
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (screenMode === "settings") screenMode = "title";
      else if (menuIndex === 0) void startGame();
      else if (menuIndex === 1) screenMode = "login";
      else screenMode = "settings";
    }
  }

  const paper: Paper = $derived.by(() => {
    if (screenMode === "login" || screenMode === "login-exit") {
      return {
        title: "LOGIN",
        body: authUser ? "クリックして\nログアウト" : "クリックして\nログイン\nESC:戻る",
        loginChecked: authUser !== null,
      };
    }
    if (session?.connection.status === "closed") {
      return { title: "接続エラー", body: "▶ で\nつなぎ直す" };
    }
    if (!game) return { title: "接続中", body: "しばらく\nお待ちください" };

    switch (game.phase) {
      case "playing": {
        if (waitingReveal) return { title: "回答済み", body: "結果を\n待っています" };
        if (!viewedMaterial) return { title: "資料", body: "読み込み中" };
        return {
          title: "",
          header: `資料${formatPage(viewIndex + 1)}`,
          body: `${viewedMaterial.name}\n${formatValue(viewedMaterial)}`,
          footer: [
            viewedMaterial.ratio === null ? null : formatDiff(viewedMaterial.ratio),
            viewedMaterial.referenceYear,
          ]
            .filter(Boolean)
            .join("\n"),
        };
      }
      case "revealed": {
        const me = game.results.find((result) => result.userId === authUser?.id);
        return {
          title: "ラウンド終了",
          body: `正解 ${prefectureNames.get(game.correctPrefectureId) ?? ""}\nスコア +${me?.roundScore ?? 0}`,
          footer: `合計 ${game.totalScore}`,
        };
      }
      case "finished": {
        const me = game.results.find((result) => result.userId === authUser?.id);
        // 下の欄は幅が狭いので、ラウンドごとの得点は本文に1行ずつ出す
        return {
          title: "",
          header: "結果",
          body: (me?.roundScores ?? []).map((score, i) => `${i + 1} +${score}`).join("\n"),
          footer: `合計 ${me?.totalScore ?? 0}`,
        };
      }
    }
  });
</script>

<svelte:window onkeydown={onKeyDown} />

<main class="game-shell">
  <div class="game-frame" aria-hidden="true"></div>

  <DeskScene
    bind:selectedId
    {paper}
    {screenMode}
    {menuIndex}
    onlogin={authUser ? logout : beginLogin}
    onloginexit={() => (screenMode = "title")}
    nextEnabled={nextAction !== null}
    onnext={() => nextAction?.()}
    prevEnabled={prevAction !== null}
    onprev={() => prevAction?.()}
    prevOnRight={game?.phase === "finished"}
    selectable={canAnswer}
    onanswer={session?.answer}
  />

  {#if hud}
    <div class="round-hud" aria-live="polite">
      <p>{hud.round}</p>
      {#if hud.time}<p>{hud.time}</p>{/if}
    </div>
  {/if}

  {#if authError}
    <p class="sr-only" role="alert">{authError}</p>
  {/if}

  <footer class="game-credits">
    MAP
    <a href="https://github.com/dataofjapan/land" target="_blank" rel="noreferrer">dataofjapan/land</a>
    · DATA
    <a href="https://www.nstac.go.jp/use/literacy/ssdse/" target="_blank" rel="noreferrer">SSDSE-C-2026</a>
    · FONT k8x12
  </footer>
</main>
