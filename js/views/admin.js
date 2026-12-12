import { html, options, run, toast, sha256, isPin, pinInput } from "../ui.js";
import * as db from "../db.js";
import { state, me, saveAuth, semester, recentDays } from "../state.js";
import { RANKS, GRADES, semesterLabel } from "../logic.js";

const val = (id) => document.getElementById(id).value.trim();
const clear = (...ids) => ids.forEach((id) => (document.getElementById(id).value = ""));
const NEXT_GRADE = { "1年": "2年", "2年": "3年", "3年": "4年" };

export function adminPanel() {
  if (!state.adminUnlocked) {
    return html`<section class="card form"><h3>管理者メニュー</h3>
      <label for="admin-pass">管理者パスワード</label>
      <input type="password" id="admin-pass" data-keep autocomplete="off">
      <button class="btn" data-act="unlock">ロック解除</button></section>`;
  }
  const all = [...state.members].sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "ja"));
  const [year, term] = semester().split("_");
  return html`
    <section class="card form"><h3>新規部員の登録</h3>
      <label for="new-name">名前</label><input id="new-name" data-keep maxlength="30">
      <div class="pair"><label>学年<select id="new-grade" data-keep>${options(GRADES, "1年")}</select></label>
      <label>級<select id="new-rank" data-keep>${options(RANKS, "E", (r) => `${r}級`)}</select></label></div>
      <label for="new-pin">初期PIN</label>${pinInput("new-pin")}
      <button class="btn primary" data-act="add-member">登録する</button></section>

    <section class="card form"><h3>PINリセット・在籍状況</h3>
      ${all.length ? "" : html`<p class="sub">まだ部員がいません。</p>`}
      ${all.map((m) => html`<div class="admin-row">
        <span><strong>${m.name}</strong><small>${m.grade}・${m.rank}級${m.active ? "" : "・引退/休部"}</small></span>
        <button class="btn ghost small" data-act="reset-pin" data-id="${m.id}">PIN再設定</button>
        <button class="btn ghost small" data-act="toggle-active" data-id="${m.id}">${m.active ? "引退・休部にする" : "在籍に戻す"}</button>
      </div>`)}</section>

    <section class="card form"><h3>学期・警告日数</h3>
      <p class="sub">現在：${semesterLabel(semester())}（${semester()}）</p>
      <div class="pair"><label>年度<input id="sem-year" data-keep type="number" min="2020" max="2100" value="${year}"></label>
      <label>学期<select id="sem-term" data-keep>${options(["spring", "fall"], term, (t) => (t === "spring" ? "前期 (spring)" : "後期 (fall)"))}</select></label></div>
      <label for="recent-days">「直近対戦済」とする日数</label>
      <input id="recent-days" data-keep type="number" min="0" max="365" value="${recentDays()}">
      <button class="btn" data-act="save-settings">保存する</button></section>

    <section class="card form"><h3>学年の一括繰り上げ</h3>
      <p class="sub">在籍中の1〜3年生を1学年上げます。4年・院生・その他は変わりません。年度の切り替え時に1回だけ実行してください。</p>
      <button class="btn danger" data-act="promote">学年を一括繰り上げる</button></section>`;
}

export const adminActions = (rerender) => ({
  unlock(button) {
    run(button, async () => {
      if ((await sha256(val("admin-pass"))) !== state.settings.adminPinHash) throw new Error("パスワードが違います");
      clear("admin-pass");
      state.adminUnlocked = true;
      rerender();
    });
  },
  "add-member"(button) {
    run(button, async () => {
      const name = val("new-name"), pin = val("new-pin");
      if (!name) throw new Error("名前を入力してください");
      if (!isPin(pin)) throw new Error("初期PINは4桁の数字にしてください");
      if (state.members.some((m) => m.name === name)) throw new Error("同じ名前の部員がいます。区別できる名前にしてください");
      await db.addMember({ name, grade: val("new-grade"), rank: val("new-rank"),
        pinHash: await sha256(pin), active: true, semesterSchedules: {} });
      clear("new-name", "new-pin");
      toast(`${name}さんを登録しました`);
    });
  },
  "reset-pin"(button) {
    const m = state.members.find((x) => x.id === button.dataset.id);
    const pin = prompt(`${m.name}さんの新しいPIN（4桁の数字）`);
    if (pin === null) return;
    run(button, async () => {
      if (!isPin(pin)) throw new Error("PINは4桁の数字にしてください");
      const hash = await sha256(pin);
      if (m.id === state.meId) saveAuth(m.id, hash); // 自分の場合はログアウトさせない
      await db.updateMember(m.id, { pinHash: hash });
      toast("PINを再設定しました");
    });
  },
  "toggle-active"(button) {
    const m = state.members.find((x) => x.id === button.dataset.id);
    if (!confirm(`${m.name}さんを「${m.active ? "引退・休部" : "在籍"}」にしますか？`)) return;
    run(button, async () => { await db.updateMember(m.id, { active: !m.active }); toast("変更しました"); });
  },
  "save-settings"(button) {
    run(button, async () => {
      const year = val("sem-year"), days = Number(val("recent-days"));
      if (!/^\d{4}$/.test(year)) throw new Error("年度は西暦4桁で入力してください");
      if (!Number.isInteger(days) || days < 0 || val("recent-days") === "") throw new Error("日数は0以上の整数にしてください");
      await db.updateSettings({ currentSemester: `${year}_${val("sem-term")}`, recentMatchDays: days });
      toast("保存しました");
    });
  },
  promote(button) {
    const targets = state.members.filter((m) => m.active && NEXT_GRADE[m.grade]);
    if (!targets.length) return toast("繰り上げ対象の部員がいません");
    if (!confirm(`在籍中の${targets.length}人の学年を1つ繰り上げます。元に戻す一括操作はありません。実行しますか？`)) return;
    run(button, async () => {
      await db.updateMembers(targets.map((m) => [m.id, { grade: NEXT_GRADE[m.grade] }]));
      toast(`${targets.length}人の学年を繰り上げました`);
    });
  },
});

export function settingsView() {
  return html`<section class="card form"><h3>PINの変更</h3>
      <label for="pin-old">現在のPIN</label>${pinInput("pin-old")}
      <label for="pin-new">新しいPIN</label>${pinInput("pin-new")}
      <label for="pin-new2">新しいPIN（確認）</label>${pinInput("pin-new2")}
      <button class="btn" data-act="change-pin">PINを変更する</button></section>
    <section class="card form"><p>ログイン中：<strong>${me().name}</strong></p>
      <button class="btn ghost" data-act="logout">ログアウト（別の部員に切り替え）</button></section>
    ${adminPanel()}`;
}

export const pinActions = {
  "change-pin"(button) {
    run(button, async () => {
      if ((await sha256(val("pin-old"))) !== me().pinHash) throw new Error("現在のPINが違います");
      const pin = val("pin-new");
      if (!isPin(pin)) throw new Error("新しいPINは4桁の数字にしてください");
      if (pin !== val("pin-new2")) throw new Error("確認用のPINが一致しません");
      const hash = await sha256(pin);
      const before = me().pinHash;
      saveAuth(state.meId, hash);
      try { await db.updateMember(state.meId, { pinHash: hash }); }
      catch (e) { saveAuth(state.meId, before); throw e; }
      clear("pin-old", "pin-new", "pin-new2");
      toast("PINを変更しました");
    });
  },
};
