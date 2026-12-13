import { $, clone, fill, list, sync, sha256, isPin, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, saveAuth, semester, recentDays } from "../state.js";
import { semesterLabel } from "../logic.js";

const val = (id) => $(`#${id}`).value.trim();
const NEXT_GRADE = { "1年": "2年", "2年": "3年", "3年": "4年" };

export function render() {
  $("#admin-lock").hidden = state.adminUnlocked;
  $("#admin-body").hidden = !state.adminUnlocked;
  if (!state.adminUnlocked) return;

  const all = [...state.members].sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "ja"));
  $("#admin-empty").hidden = all.length > 0;
  list("admin-members", all.map((m) => {
    const row = clone("tpl-admin-member");
    fill(row, { name: m.name, info: `${m.grade}・${m.rank}級${m.active ? "" : "・引退/休部"}`,
      toggle: m.active ? "引退・休部にする" : "在籍に戻す" });
    for (const button of row.querySelectorAll("[data-act]")) button.dataset.id = m.id;
    return row;
  }));

  const [year, term] = semester().split("_");
  $("#current-semester").textContent = `${semesterLabel(semester())}（${semester()}）`;
  sync($("#sem-year"), year);
  sync($("#sem-term"), term);
  sync($("#recent-days"), recentDays());
}

export const actions = (refresh) => ({
  unlock(button) {
    run(button, async () => {
      if ((await sha256($("#admin-pass").value)) !== state.settings.adminPinHash) throw new Error("パスワードが違います");
      $("#admin-pass").value = "";
      state.adminUnlocked = true;
      refresh();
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
      $("#new-name").value = "";
      $("#new-pin").value = "";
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
      for (const id of ["sem-year", "sem-term", "recent-days"]) delete $(`#${id}`).dataset.dirty;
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
