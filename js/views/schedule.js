import { html, run, toast, openModal, closeModal } from "../ui.js";
import * as db from "../db.js";
import { state, me, member, semester, historyWith } from "../state.js";
import { DAYS, SLOTS, RANKS, participates, totalRecord, semesterLabel, toDateStr, weekdayOf } from "../logic.js";
import { rankBadge, historyTags } from "./common.js";
import { matchLog } from "./record.js";

const ui = { section: "shift", day: null, filter: "all" };

const segment = (name, list, current) => html`<div class="segment">${list.map(([v, label]) => html`
  <button data-act="seg" data-name="${name}" data-value="${v}" aria-pressed="${current === v}">${label}</button>`)}</div>`;

function shift() {
  const today = weekdayOf(toDateStr());
  const day = ui.day ?? (DAYS.includes(today) ? today : "月");
  const actives = state.members.filter((m) => m.active)
    .sort((a, b) => a.rank.localeCompare(b.rank) || a.name.localeCompare(b.name, "ja"));
  return html`
    <p class="sub">${semesterLabel(semester())} の参加予定</p>
    <button class="btn primary big" data-act="edit-schedule">自分の参加スケジュールを編集する</button>
    ${segment("day", DAYS.map((d) => [d, d]), day)}
    ${SLOTS.map((slot) => {
      const list = actives.filter((m) => participates(m, semester(), day, slot));
      return html`<div class="card slot"><div class="slot-name">${slot}<small>${list.length}人</small></div>
        <div class="row">${list.length ? list.map((m) => html`<span class="who ${m.id === state.meId ? "self" : ""}">${m.name}<small>${m.rank}</small></span>`) : html`<span class="sub">—</span>`}</div></div>`;
    })}`;
}

function members() {
  const list = state.members
    .filter((m) => m.active && (ui.filter === "all" || m.rank === ui.filter))
    .sort((a, b) => a.rank.localeCompare(b.rank) || a.name.localeCompare(b.name, "ja"));
  return html`
    ${segment("filter", [["all", "全員"], ...RANKS.map((r) => [r, r])], ui.filter)}
    ${list.map((m) => {
      const t = totalRecord(state.matches, m.id);
      return html`<button class="card member" data-act="member" data-id="${m.id}">
        <span class="row between"><strong>${m.name}${m.id === state.meId ? "（自分）" : ""}</strong>${rankBadge(m.rank)}</span>
        <span class="row between sub"><span>${m.grade}</span><span>${t.wins}勝${t.losses}敗</span></span></button>`;
    })}
    ${list.length ? "" : html`<p class="empty">該当する部員はいません。</p>`}`;
}

export function scheduleView() {
  return html`${segment("section", [["shift", "参加予定"], ["members", "部員・戦績"], ["log", "対戦ログ"]], ui.section)}
    ${ui.section === "shift" ? shift() : ui.section === "members" ? members() : matchLog()}`;
}

export const scheduleActions = (rerender) => ({
  seg(button) { ui[button.dataset.name] = button.dataset.value; rerender(); },
  member(button) {
    const m = member(button.dataset.id);
    const t = totalRecord(state.matches, m.id);
    const h = historyWith(m.id);
    openModal(html`<form method="dialog" class="sheet">
      <div class="row between"><h3>${m.name}</h3><button class="btn ghost small" value="close">閉じる</button></div>
      <div class="row">${rankBadge(m.rank)}<span class="sub">${m.grade}</span></div>
      <label>通算成績</label>
      <p class="stat">${t.wins}勝 ${t.losses}敗<small>${t.rate === null ? "" : `勝率 ${t.rate}%`}</small></p>
      ${m.id === state.meId ? "" : html`<label>あなたとの対戦成績</label>
        <p class="stat">${h.wins}勝 ${h.losses}敗<small>${h.lastDate ? `最終対戦日 ${h.lastDate}` : ""}</small></p>
        <div class="row">${historyTags(m.id)}</div>`}
    </form>`);
  },
  "edit-schedule"() {
    const term = semester();
    const mine = new Set(me().semesterSchedules?.[term] ?? []);
    // 日曜など表に無いコマは保存時にそのまま残す
    const hidden = [...mine].filter((k) => { const [d, s] = k.split("_"); return !DAYS.includes(d) || !SLOTS.includes(s); });
    const dialog = openModal(html`<form method="dialog" class="sheet">
      <div class="row between"><h3>参加スケジュール</h3><button class="btn ghost small" value="close">閉じる</button></div>
      <p class="sub">${semesterLabel(term)}</p>
      <table class="matrix"><thead><tr><th></th>${DAYS.map((d) => html`<th>${d}</th>`)}</tr></thead><tbody>
        ${SLOTS.map((s) => html`<tr><th>${s}</th>${DAYS.map((d) => html`<td><label><input type="checkbox" value="${d}_${s}"
          aria-label="${d}曜${s}" ${mine.has(`${d}_${s}`) ? "checked" : ""}><span></span></label></td>`)}</tr>`)}
      </tbody></table>
      <button type="button" class="btn primary big" id="save-schedule">保存する</button></form>`);
    dialog.querySelector("#save-schedule").addEventListener("click", (e) => run(e.target, async () => {
      const checked = [...dialog.querySelectorAll("input:checked")].map((i) => i.value);
      await db.updateMember(state.meId, { [`semesterSchedules.${term}`]: [...checked, ...hidden] });
      closeModal();
      toast("スケジュールを保存しました");
    }));
  },
});
