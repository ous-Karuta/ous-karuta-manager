// 起動・認証・画面切り替え
import { html, options, run, toast, sha256, isPin, pinInput, closeModal } from "./ui.js";
import * as db from "./db.js";
import { state, me, saveAuth, clearAuth, loadAuth } from "./state.js";
import { defaultSemester } from "./logic.js";
import { homeView, homeActions, homeChanges } from "./views/home.js";
import { recordView, recordActions, recordChanges, prefill, resetRecordForm, logActions } from "./views/record.js";
import { scheduleView, scheduleActions } from "./views/schedule.js";
import { settingsView, adminPanel, adminActions, pinActions } from "./views/admin.js";

const view = document.getElementById("view");
const nav = document.getElementById("nav");
const views = { home: homeView, record: recordView, schedule: scheduleView, settings: settingsView };
let fromServer = {};
let screen = "";
let loginAdmin = false;

const actions = {
  ...homeActions, ...recordActions(draw), ...logActions, ...scheduleActions(draw),
  ...adminActions(draw), ...pinActions,
  record(button) { prefill(button.dataset.id); switchTab("record"); },
  logout() { logout(); },
  "toggle-admin"() { loginAdmin = !loginAdmin; draw(); },
  setup(button) {
    run(button, async () => {
      const pass = document.getElementById("setup-pass").value;
      if (pass.length < 8) throw new Error("管理者パスワードは8文字以上にしてください");
      if (pass !== document.getElementById("setup-pass2").value) throw new Error("確認用のパスワードが一致しません");
      await db.createSettings({ currentSemester: defaultSemester(), adminPinHash: await sha256(pass), recentMatchDays: 7 });
      state.adminUnlocked = true;
      loginAdmin = true;
      toast("初期設定が完了しました。続けて部員を登録してください");
      draw();
    });
  },
  login(button) {
    run(button, async () => {
      const m = state.members.find((x) => x.id === document.getElementById("login-member").value);
      const pin = document.getElementById("login-pin").value;
      if (!m) throw new Error("名前を選んでください");
      if (!isPin(pin) || (await sha256(pin)) !== m.pinHash) throw new Error("PINが違います");
      saveAuth(m.id, m.pinHash);
      state.meId = m.id;
      switchTab("home");
    });
  },
};
const changes = { ...homeChanges, ...recordChanges(draw) };

function logout() {
  clearAuth();
  state.meId = null;
  state.adminUnlocked = false;
  loginAdmin = false;
  resetRecordForm();
  closeModal();
  draw();
}

function switchTab(tab) {
  state.tab = tab;
  if (tab !== "settings") state.adminUnlocked = false; // タブを離れたら再ロック
  screen = "";
  draw();
  window.scrollTo(0, 0);
}

/** 保存済みの認証情報で自動ログイン。PINリセットや引退があればログアウト */
function checkAuth() {
  const auth = loadAuth();
  const m = auth && state.members.find((x) => x.id === auth.memberId);
  if (m?.active && m.pinHash === auth.pinHash) state.meId = m.id;
  else if (state.meId && fromServer.members) { logout(); toast("もう一度ログインしてください", true); }
}

function currentScreen() {
  const { settings, members, requests, matches } = state;
  if (settings === undefined || !members) return "loading";
  // キャッシュだけの「設定なし」は信用せず、サーバーの応答を待つ
  if (settings === null) return fromServer.settings ? "setup" : "loading";
  if (!state.meId) return "login";
  return requests && matches && me() ? state.tab : "loading";
}

function content(name) {
  if (name === "loading") return html`<p class="empty">読み込み中…${navigator.onLine ? "" : "（オフライン）"}</p>`;
  if (name === "setup") {
    return html`<section class="card form"><h3>はじめての設定</h3>
      <p class="sub">管理者用の共通パスワードを決めてください。部員の登録などに使います。忘れると Firebase コンソールでの作業が必要になります。</p>
      <label for="setup-pass">管理者パスワード（8文字以上）</label><input type="password" id="setup-pass" data-keep>
      <label for="setup-pass2">確認</label><input type="password" id="setup-pass2" data-keep>
      <button class="btn primary big" data-act="setup">設定する</button></section>`;
  }
  if (name === "login") {
    const list = state.members.filter((m) => m.active).sort((a, b) => a.name.localeCompare(b.name, "ja"));
    return html`<section class="card form"><h3>ログイン</h3>
      ${list.length ? html`<label for="login-member">自分の名前</label>
        <select id="login-member" data-keep><option value="">選んでください</option>
          ${options(list.map((m) => m.id), "", (id) => list.find((m) => m.id === id).name)}</select>
        <label for="login-pin">PIN</label>${pinInput("login-pin")}
        <button class="btn primary big" data-act="login">ログイン</button>`
        : html`<p class="sub">部員がまだ登録されていません。下の管理者メニューから登録してください。</p>`}
      </section>
      <button class="btn ghost" data-act="toggle-admin">${loginAdmin ? "管理者メニューを閉じる" : "管理者メニューを開く"}</button>
      ${loginAdmin ? adminPanel() : ""}`;
  }
  return views[name]();
}

/** 再描画。入力途中の値（data-keep と PIN 欄）は引き継ぐ */
function draw() {
  const name = currentScreen();
  const kept = name === screen
    ? [...view.querySelectorAll("[data-keep], input[inputmode=numeric]")].map((el) => [el.id, el.value]) : [];
  const focused = document.activeElement?.id;
  view.innerHTML = String(content(name));
  for (const [id, value] of kept) {
    const el = document.getElementById(id);
    if (el) el.value = value;
  }
  if (focused && name === screen) document.getElementById(focused)?.focus({ preventScroll: true });
  screen = name;
  nav.hidden = !(name in views);
  for (const b of nav.querySelectorAll("button")) b.setAttribute("aria-current", b.dataset.tab === state.tab ? "page" : "false");
}

view.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el) actions[el.dataset.act]?.(el);
});
view.addEventListener("change", (e) => {
  const name = e.target.dataset.change;
  if (name) changes[name]?.(e.target);
});
view.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing) return;
  const id = e.target.id;
  const act = { "login-pin": "login", "admin-pass": "unlock", "setup-pass2": "setup" }[id];
  if (act) view.querySelector(`[data-act=${act}]`)?.click();
});
nav.addEventListener("click", (e) => {
  const tab = e.target.closest("[data-tab]")?.dataset.tab;
  if (tab) switchTab(tab);
});

function start() {
  if (!db.isConfigured) {
    view.innerHTML = `<section class="card"><h3>Firebase の設定が必要です</h3><p><code>js/config.js</code> を自分のプロジェクトの値に書き換えてください。手順は README.md にあります。</p></section>`;
    return;
  }
  if (!window.crypto?.subtle) {
    view.innerHTML = `<p class="empty">https で開いてください（暗号化機能が使えません）。</p>`;
    return;
  }
  db.initDb();
  draw();
  db.subscribe((key, value, fromCache) => {
    state[key] = value;
    if (!fromCache) fromServer[key] = true;
    // 照合は部員データが届いたときだけ（他のデータの通知で、更新前の PIN と比べないように）
    if (key === "members") checkAuth();
    draw();
  }, (error) => {
    console.error(error);
    view.innerHTML = `<p class="empty">データを読み込めませんでした。Firestore のルールと通信状況を確認してください。</p>`;
    nav.hidden = true;
  });
}
start();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
