// HTML 生成（自動エスケープ）・トースト・モーダル
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const render = (v) =>
  v instanceof Safe ? v.s : Array.isArray(v) ? v.map(render).join("") : v === false || v == null ? "" : esc(v);
/** html`<p>${名前}</p>` のように使う。差し込む値はすべてエスケープされる */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + s + (i < values.length ? render(values[i]) : ""), ""));

export const options = (list, selected, label = (v) => v) =>
  list.map((v) => html`<option value="${v}" ${v === selected ? "selected" : ""}>${label(v)}</option>`);

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const isPin = (v) => /^\d{4}$/.test(v);
export const pinInput = (id, placeholder = "4桁の数字") =>
  html`<input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="${placeholder}">`;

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

export function openModal(content) {
  const dialog = document.getElementById("modal");
  dialog.innerHTML = String(content);
  dialog.showModal();
  return dialog;
}
export const closeModal = () => document.getElementById("modal").close();
