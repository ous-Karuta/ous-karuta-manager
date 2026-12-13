import { $, clone, fill, list, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, me, nameOf, member, semester, recentDays, pendingGames, opponentIn } from "../state.js";
import { toDateStr, weekdayOf, isPair, sortOpponents, millis } from "../logic.js";
import { fillHistory } from "./common.js";

let requestId = null; // クイック入力で選んだ成立済みの募集

function renderOpponents(selected = $("#opponent").value) {
  const day = weekdayOf($("#match-date").value);
  const sorted = sortOpponents({ members: state.members, matches: state.matches, myId: state.meId,
    semester: semester(), day, recentDays: recentDays() });
  const option = ({ member: m, h }) =>
    new Option(`${m.name} [${m.rank}級 / ${m.grade} / ${h.label}]${h.recent ? " ⚠️" : ""}`, m.id);
  const group = (label, items) => {
    if (!items.length) return [];
    const el = document.createElement("optgroup");
    el.label = label;
    el.append(...items.map(option));
    return [el];
  };
  const select = $("#opponent");
  select.replaceChildren(new Option("選んでください", ""),
    ...group(`${day}曜に参加予定`, sorted.filter((x) => x.joins)),
    ...group("その他の部員", sorted.filter((x) => !x.joins)));
  select.value = selected;
  if (select.selectedIndex < 0) select.value = "";
  $("#opponent-history").hidden = !select.value;
  if (select.value) fillHistory($("#opponent-history"), select.value);
}

export function render() {
  const date = $("#match-date");
  date.max = toDateStr();
  if (!date.value) date.value = toDateStr();
  list("quick-list", pendingGames().map((r) => {
    const button = clone("tpl-quick");
    fill(button, { opponent: nameOf(opponentIn(r)), when: `${r.targetDay} ${r.targetSlot}` });
    button.dataset.id = r.id;
    return button;
  }));
  $("#quick-list").hidden = !pendingGames().length;
  renderOpponents();
}

function clearForm() {
  $("#match-date").form.reset();
  requestId = null;
}

/** 成立した対戦の内容をフォームに入れる */
export function prefill(id) {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  clearForm();
  requestId = id;
  $("#match-date").value = toDateStr();
  renderOpponents(opponentIn(r));
}

export const changes = {
  "match-date"(input) {
    if (!input.value || input.value > toDateStr()) input.value = toDateStr();
    renderOpponents();
  },
  opponent() { requestId = null; renderOpponents(); },
};

export const actions = {
  quick(button) { prefill(button.dataset.id); },
  "save-match"(button) {
    run(button, async () => {
      const opponent = member($("#opponent").value);
      const result = $('input[name="result"]:checked')?.value;
      if (!opponent) throw new Error("対戦相手を選んでください");
      if (!result) throw new Error("勝ち・負けを選んでください");
      const date = $("#match-date").value;
      const diff = $("#diff").value;
      const chosenRequest = requestId;

      const same = (await db.fetchMatchesOn(date))
        .filter((m) => isPair(m, state.meId, opponent.id))
        .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
      if (same.length) {
        const last = same[0];
        const margin = last.scoreDiff == null ? "" : last.scoreDiff === 0 ? "運命戦で" : `${last.scoreDiff}枚`;
        const outcome = `${margin}${last.winnerId === state.meId ? "勝ち" : "負け"}`;
        const when = date === toDateStr() ? `本日（${date}）` : `${date} に`;
        if (!confirm(`⚠️ ${when}すでに${opponent.name}さんと${same.length}戦記録されています（直近の結果：あなたの${outcome}）。新しい試合として登録しますか？`)) return;
      }

      // クイック入力でなくても、その相手との成立済み対戦があれば消し込む
      const request = chosenRequest
        ?? pendingGames().filter((r) => opponentIn(r) === opponent.id)
          .sort((a, b) => millis(a.createdAt) - millis(b.createdAt))[0]?.id;
      await db.addMatch({
        date,
        player1Id: state.meId, player1Rank: me().rank,
        player2Id: opponent.id, player2Rank: opponent.rank,
        winnerId: result === "win" ? state.meId : opponent.id,
        scoreDiff: diff === "" ? null : Number(diff),
      }, request);
      clearForm();
      render();
      toast("結果を保存しました");
    });
  },
};
