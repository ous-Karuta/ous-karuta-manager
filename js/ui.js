// HTML を操作する共通部品
export const $ = (selector, root = document) => root.querySelector(selector);

/** <template id="..."> を1件分コピーする */
export const clone = (id) => document.getElementById(id).content.firstElementChild.cloneNode(true);

/** data-slot="名前" の要素に文字を入れる（textContent なので HTML は解釈されない） */
export function fill(root, values) {
  for (const [name, value] of Object.entries(values)) {
    const el = root.matches(`[data-slot="${name}"]`) ? root : $(`[data-slot="${name}"]`, root);
    el.textContent = value;
  }
}

/** 一覧の中身を作り直す */
export const list = (id, items) => document.getElementById(id).replaceChildren(...items);

/** 利用者が編集中でなければ値を反映する */
export function sync(input, value) {
  if (!input.dataset.dirty) input.value = value;
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const isPin = (v) => /^\d{4}$/.test(v);

let timer;
export function toast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = isError ? "show error" : "show";
  clearTimeout(timer);
  timer = setTimeout(() => (el.className = ""), 3500);
}

/** ボタン処理の共通ラッパー：連打防止とエラー表示 */
export async function run(button, task) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { await task(); }
  catch (e) {
    console.error(e);
    toast(e.code === "permission-denied" ? "保存が拒否されました（Firestore ルールを確認してください）" : e.message, true);
  } finally { if (button) button.disabled = false; }
}
