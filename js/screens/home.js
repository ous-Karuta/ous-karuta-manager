import { $, clone, fill, list, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, me, nameOf, semester, recentDays, pendingGames, opponentIn } from "../state.js";
import { DAYS, RANKS, toDateStr, weekdayOf, dayKeyOf, formatTargetDate, isExpired, sortOpponents, millis } from "../logic.js";
import { fillRank, fillHistory } from "./common.js";

const wants = (r) => {
  const parts = [];
  if (r.targetRanks.length) parts.push(`${r.targetRanks.join("・")}級`);
  if (r.targetMemberIds.length) parts.push(r.targetMemberIds.map((id) => `${nameOf(id)}さん`).join("・"));
  return parts.join(" / ") || "誰でも";
};

/** 0:自分への名指し 1:自分の級向け 2:その他 */
const priority = (r) => {
  if (r.targetMemberIds.includes(state.meId)) return 0;
  if (r.targetRanks.includes(me().rank) || (!r.targetRanks.length && !r.targetMemberIds.length)) return 1;
  return 2;
};

function requestCard(r, templateId) {
  const card = clone(templateId);
  fill(card, { when: `${r.targetDay}　${r.targetSlot}`, wants: wants(r), comment: r.comment });
  $('[data-slot="comment"]', card).hidden = !r.comment;
  $("[data-act]", card).dataset.id = r.id;
  return card;
}

function otherCard(r) {
  const card = requestCard(r, "tpl-request");
  fill(card, { name: r.requesterName });
  fillRank(card, r.requesterRank);
  fillHistory(card, r.requesterId);
  const toMe = priority(r) === 0;
  card.classList.toggle("card-hot", toMe);
  $('[data-slot="eyebrow"]', card).hidden = !toMe;
  return card;
}

function gameCard(r) {
  const card = clone("tpl-game");
  fill(card, { when: `${r.targetDay}　${r.targetSlot}`, opponent: nameOf(opponentIn(r)) });
  for (const button of card.querySelectorAll("[data-act]")) button.dataset.id = r.id;
  return card;
}

export function render() {
  const my = me();
  $("#my-name").textContent = my.name;
  $("#my-grade").textContent = my.grade;
  $("#my-rank").value = my.rank;

  const newest = (a, b) => millis(b.createdAt) - millis(a.createdAt);
  const open = state.requests.filter((r) => r.status === "open" && !isExpired(r)).sort(newest);
  const others = open.filter((r) => r.requesterId !== state.meId);

  const groups = {
    games: pendingGames().map(gameCard),
    "to-me": others.filter((r) => priority(r) === 0).map(otherCard),
    "my-rank": others.filter((r) => priority(r) === 1).map(otherCard),
    others: others.filter((r) => priority(r) === 2).map(otherCard),
    mine: open.filter((r) => r.requesterId === state.meId).map((r) => requestCard(r, "tpl-my-request")),
  };
  for (const [name, cards] of Object.entries(groups)) {
    list(`list-${name}`, cards);
    $(`[data-heading="${name}"]`).hidden = !cards.length;
    $(`#list-${name}`).hidden = !cards.length;
  }
  $("#no-requests").hidden = others.length > 0;
}

// ---- 投稿フォーム ----
const dialog = () => $("#dialog-request");
const picked = (name) => [...dialog().querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);

function targetDay() {
  const [day] = picked("day");
  if (day !== "date") return day;
  const date = $("#req-date").value;
  return date ? formatTargetDate(date) : "";
}

/** 選択内容に合わせて、表示する欄と指名候補を更新する */
function updateRequestForm() {
  const [mode] = picked("mode");
  $("#req-date").hidden = picked("day")[0] !== "date";
  $("#req-by-rank").hidden = mode === "name";
  $("#req-by-name").hidden = mode === "rank";

  const chosen = new Set(picked("person"));
  const candidates = sortOpponents({ members: state.members, matches: state.matches, myId: state.meId,
    semester: semester(), day: targetDay() ? dayKeyOf(targetDay()) : "", slot: picked("slot")[0], recentDays: recentDays() });
  list("req-people", candidates.map(({ member, joins }) => {
    const row = clone("tpl-person");
    fill(row, { name: member.name });
    fillRank(row, member.rank);
    fillHistory(row, member.id);
    $('[data-slot="joins"]', row).hidden = !joins;
    const box = $("input", row);
    box.value = member.id;
    box.checked = chosen.has(member.id);
    return row;
  }));
}

export const actions = {
  "new-request"() {
    $("form", dialog()).reset();
    list("req-people", []);
    const today = weekdayOf(toDateStr());
    if (DAYS.includes(today)) $(`input[name="day"][value="${today}"]`, dialog()).checked = true;
    $("#req-date").min = toDateStr();
    updateRequestForm();
    dialog().showModal();
  },
  "submit-request"(button) {
    run(button, async () => {
      const [mode] = picked("mode");
      const ranks = mode === "name" ? [] : RANKS.filter((r) => picked("rank").includes(r));
      const ids = mode === "rank" ? [] : picked("person");
      if (!targetDay()) throw new Error("日付を選んでください");
      if (picked("day")[0] === "date" && $("#req-date").value < toDateStr()) throw new Error("過去の日付は指定できません");
      if (mode !== "name" && !ranks.length) throw new Error("希望する級を選んでください");
      if (mode !== "rank" && !ids.length) throw new Error("指名する相手を選んでください");
      await db.addRequest({
        requesterId: state.meId, requesterName: me().name, requesterRank: me().rank,
        targetDay: targetDay(), targetSlot: picked("slot")[0], targetRanks: ranks, targetMemberIds: ids,
        comment: $("#req-comment").value.trim(),
      });
      dialog().close();
      toast("投稿しました");
    });
  },
  accept(button) {
    const r = state.requests.find((x) => x.id === button.dataset.id);
    const note = priority(r) === 2 ? "\n（募集の条件にはあなたは含まれていません）" : "";
    if (!confirm(`${r.requesterName}さん（${r.targetDay} ${r.targetSlot}）との対戦を確定しますか？${note}`)) return;
    run(button, async () => {
      await db.changeRequest(r.id, ["open"], { status: "matched", matchedWithId: state.meId });
      toast("対戦が成立しました");
    });
  },
  cancel(button) {
    if (!confirm("この募集（対戦）を取り消しますか？")) return;
    run(button, async () => {
      await db.changeRequest(button.dataset.id, ["open", "matched"], { status: "canceled" });
      toast("取り消しました");
    });
  },
};

export const changes = {
  rank(select) {
    run(select, async () => {
      await db.updateMember(state.meId, { rank: select.value });
      toast(`級を${select.value}級に変更しました`);
    });
  },
  "request-form": updateRequestForm,
};
