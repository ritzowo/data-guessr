<script lang="ts">
  import { onMount } from "svelte";
  import DeskScene, { type Paper } from "./lib/DeskScene.svelte";
  import { formatYen, ItemCycle, loadHouseholdData, type HouseholdData } from "./lib/householdData";

  // 表示だけの試作。ゲームのシステムができたら、書類の内容はサーバーから受け取る。

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let data = $state<HouseholdData | null>(null);
  let cycle = $state<ItemCycle | null>(null);
  let itemIndex = $state<number | null>(null);
  let hoverName = $state<string | null>(null);
  let screenMode = $state<"title" | "settings" | "login" | "login-exit" | "playing">("title");
  let menuIndex = $state(0);
  let authUser = $state<{ id: string; name: string } | null>(null);
  let authError = $state<string | null>(null);
  let loginPopup: WindowProxy | null = null;
  let loginPopupPoll: number | undefined;

  onMount(() => {
    loadHouseholdData()
      .then((d) => (data = d))
      .catch((err) => console.error("家計データの読み込みに失敗しました", err));
    void fetchCurrentUser();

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
    return () => {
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
    } catch (err) {
      console.error("ログアウトに失敗しました", err);
      authError = "ログアウトに失敗しました";
    }
  }

  function select(name: string) {
    selectedName = name;
    if (!data) return;
    cycle = new ItemCycle(data.items.length);
    itemIndex = cycle.current;
  }

  function next() {
    if (cycle) itemIndex = cycle.next();
  }

  function onKeyDown(event: KeyboardEvent) {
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
      else if (menuIndex === 0) screenMode = "playing";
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
    const pref = data && selectedId !== null ? data.byPref.get(selectedId) : undefined;
    if (!data || !pref || itemIndex === null) {
      return {
        title: data ? "DATA GUESSR" : "LOADING...",
        body: data ? "日本地図から\n都道府県を選択" : "統計データを\n読み込んでいます",
      };
    }
    const item = data.items[itemIndex];
    return {
      title: selectedName ?? "",
      body: [
        pref.city,
        item.name,
        "1世帯／年間",
        formatYen(pref.values[itemIndex]),
        `全国 ${formatYen(data.national[itemIndex])}`,
      ].join("\n"),
    };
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
    nextEnabled={itemIndex !== null}
    onhover={(_, name) => (hoverName = name)}
    onselect={(_, name) => select(name)}
    onnext={next}
  />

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
