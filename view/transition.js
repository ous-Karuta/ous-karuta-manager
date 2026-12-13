// 画面の読み込みと遷移を管理する
import { state, me } from "../js/state.js";

// view/ の HTML ファイル。画面を増やすときはここに追加する
const FILES = ["setup", "login", "home", "record", "schedule", "settings", "admin"];
const TABS = ["home", "record", "schedule", "settings"];

export const nav = { tab: "home", loginAdmin: false, fromServer: false, failed: null };
let onChange = () => {};

/** 各 HTML を読み込んで #view に並べる。遷移のたびに呼ぶ関数を受け取る */
export async function loadViews(callback) {
  const pages = await Promise.all(FILES.map(async (name) => {
    const res = await fetch(new URL(`./${name}.html`, import.meta.url));
    if (!res.ok) throw new Error(`view/${name}.html を読み込めません`);
    return res.text();
  }));
  document.getElementById("view").insertAdjacentHTML("beforeend", pages.join("\n"));
  onChange = callback;
}

/** いま表示すべき画面 */
export function currentScreen() {
  const { settings, members, requests, matches, meId } = state;
  if (nav.failed) return nav.failed;
  if (settings === undefined || !members) return "loading";
  // キャッシュだけの「設定なし」は信用せず、サーバーの応答を待つ
  if (settings === null) return nav.fromServer ? "setup" : "loading";
  if (!meId) return "login";
  return requests && matches && me() ? nav.tab : "loading";
}

/** 画面の表示・非表示を切り替える */
export function showScreen() {
  const name = currentScreen();
  for (const el of document.querySelectorAll("[data-screen]")) el.hidden = el.dataset.screen !== name;
  const admin = document.getElementById("admin");
  if (admin) admin.hidden = !(name === "settings" || (name === "login" && nav.loginAdmin));
  const bar = document.getElementById("nav");
  bar.hidden = !TABS.includes(name);
  for (const b of bar.querySelectorAll("button")) b.setAttribute("aria-current", b.dataset.tab === nav.tab ? "page" : "false");
  return name;
}

export function switchTab(tab) {
  nav.tab = tab;
  if (tab !== "settings") state.adminUnlocked = false; // タブを離れたら再ロック
  // 入力途中のパスワードや PIN は残さない
  for (const input of document.querySelectorAll("#view input[type=password]")) input.value = "";
  onChange();
  window.scrollTo(0, 0);
}

/** ログイン画面へ戻り、入力内容をすべて消す */
export function resetViews() {
  nav.tab = "home";
  nav.loginAdmin = false;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  for (const form of document.querySelectorAll("#view form")) form.reset();
  for (const el of document.querySelectorAll("[data-dirty]")) delete el.dataset.dirty;
}

document.getElementById("nav").addEventListener("click", (e) => {
  const tab = e.target.closest("[data-tab]")?.dataset.tab;
  if (tab) switchTab(tab);
});
