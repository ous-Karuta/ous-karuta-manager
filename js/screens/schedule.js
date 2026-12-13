import { $, clone, fill, list, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, me, member, nameOf, semester, historyWith } from "../state.js";
import { SLOTS, DAYS, participates, totalRecord, semesterLabel, sortMatches } from "../logic.js";
import { fillRank, fillHistory } from "./common.js";

const byRank = (a, b) => a.rank.localeCompare(b.rank) || a.name.localeCompare(b.name, "ja");
const checked = (name) => $(`input[name="${name}"]:checked`).value;

const DAY_KEYS = { mon: "月", tue: "火", wed: "水", thu: "木", fri: "金", sat: "土" };

/** { mon0: [{name, rank}, …], … } を作る */
function scheduleList() {
  const term = semester();
  const members = state.members.filter((m) => m.active);
  const bySlot = {};
  for (const [dayKey, day] of Object.entries(DAY_KEYS)) {
    SLOTS.forEach((slot, i) => {
      bySlot[`${dayKey}${i}`] = members
        .filter((m) => participates(m, term, day, slot))
        .map((m) => ({ name: m.name, rank: m.rank }));
    });
  }
  return bySlot;
}

function countBySlot(bySlot) {
  return Object.fromEntries(
    Object.entries(bySlot).map(([key, people]) => [key, people.length])
  );
}

function renderShift(bySlot) {
  for (const [key, count] of Object.entries(countBySlot(bySlot))) {
    const el = document.querySelector(`[data-slot="count-${key}"]`);
    if (!el) continue;
    el.textContent = count;
    el.dataset.act = "slot-detail";   // 押せる目印
    el.dataset.key = key;             // どのコマか
  }
}

function renderMembers() {
  const filter = checked("filter");
  const shown = state.members.filter((m) => m.active && (filter === "all" || m.rank === filter)).sort(byRank);
  list("member-list", shown.map((m) => {
    const t = totalRecord(state.matches, m.id);
    const card = clone("tpl-member");
    fill(card, { name: `${m.name}${m.id === state.meId ? "（自分）" : ""}`, grade: m.grade, record: `${t.wins}勝${t.losses}敗` });
    fillRank(card, m.rank);
    card.dataset.id = m.id;
    return card;
  }));
  $("#no-members").hidden = shown.length > 0;
}

function renderLog() {
  const recent = sortMatches(state.matches).slice(0, 20);
  list("log-list", recent.map((m) => {
    const loser = m.winnerId === m.player1Id ? m.player2Id : m.player1Id;
    const rankOf = (id) => (id === m.player1Id ? m.player1Rank : m.player2Rank);
    const card = clone("tpl-match");
    fill(card, {
      date: m.date, winner: nameOf(m.winnerId), "winner-rank": rankOf(m.winnerId),
      loser: nameOf(loser), "loser-rank": rankOf(loser),
      diff: m.scoreDiff == null ? "枚数差なし" : m.scoreDiff === 0 ? "運命戦" : `${m.scoreDiff}枚差`,
    });
    const button = $("[data-act]", card);
    button.dataset.id = m.id;
    button.hidden = ![m.player1Id, m.player2Id].includes(state.meId);
    return card;
  }));
  $("#no-matches").hidden = recent.length > 0;
}

export function render() {
  const section = checked("section");
  for (const el of document.querySelectorAll("[data-section]")) el.hidden = el.dataset.section !== section;
  renderShift(scheduleList());
  renderMembers();
  renderLog();
}

export const changes = { schedule: render };

export const actions = {
    "slot-detail"(el) {
    const key = el.dataset.key;                       // "mon0"
    const people = scheduleList()[key].sort(byRank);
    const dialog = $("#dialog-slot");
    fill(dialog, { title: `${DAY_KEYS[key.slice(0, 3)]}曜 ${SLOTS[Number(key.slice(3))]}` });
    $("#slot-people", dialog).replaceChildren(...people.map((p) => {
      const li = document.createElement("li");
      li.textContent = `${p.name}（${p.rank}級）`;
      return li;
    }));
    $("#slot-empty", dialog).hidden = people.length > 0;
    dialog.showModal();
  },
  member(button) {
    const m = member(button.dataset.id);
    const t = totalRecord(state.matches, m.id);
    const h = historyWith(m.id);
    const dialog = $("#dialog-member");
    fill(dialog, {
      name: m.name, grade: m.grade, total: `${t.wins}勝 ${t.losses}敗`, rate: t.rate === null ? "" : `勝率 ${t.rate}%`,
      versus: `${h.wins}勝 ${h.losses}敗`, "last-date": h.lastDate ? `最終対戦日 ${h.lastDate}` : "",
    });
    fillRank(dialog, m.rank);
    fillHistory(dialog, m.id);
    $("#vs-me", dialog).hidden = m.id === state.meId;
    dialog.showModal();
  },
  "edit-schedule"() {
    const dialog = $("#dialog-schedule");
    const mine = new Set(me().semesterSchedules?.[semester()] ?? []);
    for (const box of dialog.querySelectorAll("input")) box.checked = mine.has(box.value);
    fill(dialog, { semester: semesterLabel(semester()) });
    dialog.dataset.term = semester();
    dialog.showModal();
  },
  "save-schedule"(button) {
    const dialog = $("#dialog-schedule");
    run(button, async () => {
      const term = dialog.dataset.term;
      const boxes = [...dialog.querySelectorAll("input")];
      // 日曜など表に無いコマはそのまま残す
      const shown = new Set(boxes.map((b) => b.value));
      const hidden = (me().semesterSchedules?.[term] ?? []).filter((k) => !shown.has(k));
      await db.updateMember(state.meId,
        { [`semesterSchedules.${term}`]: [...boxes.filter((b) => b.checked).map((b) => b.value), ...hidden] });
      dialog.close();
      toast("スケジュールを保存しました");
    });
  },
  "delete-match"(button) {
    const m = state.matches.find((x) => x.id === button.dataset.id);
    if (!confirm(`${m.date} ${nameOf(m.player1Id)} 対 ${nameOf(m.player2Id)} の記録を削除しますか？（元に戻せません）`)) return;
    run(button, async () => {
      await db.deleteMatch(m.id, state.requests.filter((r) => r.resultMatchId === m.id).map((r) => r.id));
      toast("記録を削除しました");
    });
  },
};
