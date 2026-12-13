// 起動・認証・イベントの受け付け（画面の切り替えは view/transition.js）
import { $, run, toast, sha256, isPin } from "./ui.js";
import * as db from "./db.js";
import { state, saveAuth, clearAuth, loadAuth } from "./state.js";
import { defaultSemester } from "./logic.js";
import { nav, loadViews, showScreen, switchTab, resetViews } from "../view/transition.js";
import * as home from "./screens/home.js";
import * as record from "./screens/record.js";
import * as schedule from "./screens/schedule.js";
import * as settings from "./screens/settings.js";
import * as admin from "./screens/admin.js";

let membersFromServer = false;

/** 表示中の画面に最新のデータを反映する */
function refresh() {
  const name = showScreen();
  if (name === "login") renderLogin();
  if (name === "home") home.render();
  if (name === "record") record.render();
  if (name === "schedule") schedule.render();
  if (name === "settings") settings.render();
  if (name === "settings" || (name === "login" && nav.loginAdmin)) admin.render();
}

function renderLogin() {
  const actives = state.members.filter((m) => m.active).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  const select = $("#login-member");
  const selected = select.value;
  select.replaceChildren(new Option("選んでください", ""), ...actives.map((m) => new Option(m.name, m.id)));
  select.value = selected;
  if (select.selectedIndex < 0) select.value = "";
  $("#login-empty").hidden = actives.length > 0;
  $("#login-fields").hidden = !actives.length;
  $("#toggle-admin").textContent = nav.loginAdmin ? "管理者メニューを閉じる" : "管理者メニューを開く";
}

function logout() {
  clearAuth();
  state.meId = null;
  state.adminUnlocked = false;
  resetViews();
  refresh();
}

/** 保存済みの認証情報で自動ログイン。PINリセットや引退があればログアウト */
function checkAuth() {
  const auth = loadAuth();
  const m = auth && state.members.find((x) => x.id === auth.memberId);
  if (m?.active && m.pinHash === auth.pinHash) state.meId = m.id;
  else if (state.meId && membersFromServer) { logout(); toast("もう一度ログインしてください", true); }
}

// data-act="..."（ボタン）と data-submit="..."（フォーム）の処理
const actions = {
  ...home.actions, ...record.actions, ...schedule.actions, ...settings.actions, ...admin.actions(refresh),
  close(button) { button.closest("dialog").close(); },
  record(button) { switchTab("record"); record.prefill(button.dataset.id); },
  logout,
  "toggle-admin"() { nav.loginAdmin = !nav.loginAdmin; refresh(); },
  setup(button) {
    run(button, async () => {
      const pass = $("#setup-pass").value;
      if (pass.length < 8) throw new Error("管理者パスワードは8文字以上にしてください");
      if (pass !== $("#setup-pass2").value) throw new Error("確認用のパスワードが一致しません");
      await db.createSettings({ currentSemester: defaultSemester(), adminPinHash: await sha256(pass), recentMatchDays: 7 });
      state.adminUnlocked = true;
      nav.loginAdmin = true;
      toast("初期設定が完了しました。続けて部員を登録してください");
      refresh();
    });
  },
  login(button) {
    run(button, async () => {
      const m = state.members.find((x) => x.id === $("#login-member").value);
      const pin = $("#login-pin").value;
      if (!m) throw new Error("名前を選んでください");
      if (!isPin(pin) || (await sha256(pin)) !== m.pinHash) throw new Error("PINが違います");
      saveAuth(m.id, m.pinHash);
      state.meId = m.id;
      state.adminUnlocked = false;
      $("#login-pin").value = "";
      switchTab("home");
    });
  },
};
// data-change="..." と、ラジオボタンで切り替える欄の処理
const changes = { ...home.changes, ...record.changes, ...schedule.changes };

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el) actions[el.dataset.act]?.(el);
});
document.addEventListener("submit", (e) => {
  const name = e.target.dataset.submit;
  if (!name) return;
  e.preventDefault();
  actions[name]?.(e.submitter);
});
document.addEventListener("change", (e) => {
  const name = e.target.closest("[data-change]")?.dataset.change
    ?? (e.target.closest('[data-screen="schedule"]') ? "schedule" : null);
  if (name) changes[name]?.(e.target);
});
document.addEventListener("input", (e) => {
  if (e.target.matches("[data-sync]")) e.target.dataset.dirty = "1";
});

async function start() {
  if (!db.isConfigured) { nav.failed = "config-error"; return showScreen(); }
  if (!window.crypto?.subtle) { nav.failed = "https-error"; return showScreen(); }
  try {
    await loadViews(refresh);
  } catch (error) {
    console.error(error);
    nav.failed = "load-error";
    return showScreen();
  }
  db.initDb();
  refresh();
  db.subscribe((key, value, fromCache) => {
    state[key] = value;
    if (!fromCache && key === "settings") nav.fromServer = true;
    if (!fromCache && key === "members") membersFromServer = true;
    // 照合は部員データが届いたときだけ（他のデータの通知で、更新前の PIN と比べないように）
    if (key === "members") checkAuth();
    refresh();
  }, (error) => {
    console.error(error);
    nav.failed = "load-error";
    showScreen();
  });
}
start();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
