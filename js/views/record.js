import { html, options, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, me, nameOf, member, semester, recentDays, pendingGames, opponentIn, historyWith } from "../state.js";
import { toDateStr, weekdayOf, isPair, sortOpponents, sortMatches, millis } from "../logic.js";
import { historyTags } from "./common.js";

const blank = () => ({ date: toDateStr(), opponentId: "", result: "", diff: "", requestId: null });
export let form = blank();
export const resetRecordForm = () => (form = blank());
export function prefill(requestId) {
  const r = state.requests.find((x) => x.id === requestId);
  if (r) form = { ...blank(), opponentId: opponentIn(r), requestId };
}

export function recordView() {
  const day = weekdayOf(form.date);
  const list = sortOpponents({ members: state.members, matches: state.matches, myId: state.meId,
    semester: semester(), day, recentDays: recentDays() });
  const option = ({ member: m, h }) => html`<option value="${m.id}" ${m.id === form.opponentId ? "selected" : ""}>
    ${m.name} [${m.rank}級 / ${m.grade} / ${h.label}]${h.recent ? " ⚠️" : ""}</option>`;
  const group = (label, items) => (items.length ? html`<optgroup label="${label}">${items.map(option)}</optgroup>` : "");
  return html`
    ${pendingGames().map((r) => html`<button class="btn quick" data-act="quick" data-id="${r.id}">
      ⚡ ${nameOf(opponentIn(r))}さんとの結果を入力<small>${r.targetDay} ${r.targetSlot}</small></button>`)}
    <section class="card form">
      <label for="date">対戦日</label>
      <input type="date" id="date" value="${form.date}" max="${toDateStr()}" data-change="date">
      <label for="opponent">対戦相手</label>
      <select id="opponent" data-change="opponent"><option value="">選んでください</option>
        ${group(`${day}曜に参加予定`, list.filter((x) => x.joins))}${group("その他の部員", list.filter((x) => !x.joins))}</select>
      ${form.opponentId ? html`<div class="row">${historyTags(form.opponentId)}</div>` : ""}
      <label>勝敗</label>
      <div class="pair">
        <button class="result win" data-act="result" data-value="win" aria-pressed="${form.result === "win"}">自分の勝ち</button>
        <button class="result lose" data-act="result" data-value="lose" aria-pressed="${form.result === "lose"}">自分の負け</button>
      </div>
      <label for="diff">枚数差（任意）</label>
      <select id="diff" data-change="diff">${options(["", ...Array.from({ length: 26 }, (_, i) => String(i))], form.diff,
        (v) => (v === "" ? "指定なし" : v === "0" ? "運命戦(0枚)" : `${v}枚差`))}</select>
      <button class="btn primary big" data-act="save-match">結果を保存</button>
    </section>`;
}

export const recordChanges = (rerender) => ({
  date(el) { form.date = el.value && el.value <= toDateStr() ? el.value : toDateStr(); rerender(); },
  opponent(el) { form.opponentId = el.value; form.requestId = null; rerender(); },
  diff(el) { form.diff = el.value; },
});

export const recordActions = (rerender) => ({
  quick(button) { prefill(button.dataset.id); rerender(); },
  result(button) { form.result = button.dataset.value; rerender(); },
  "save-match"(button) {
    run(button, async () => {
      const opponent = member(form.opponentId);
      if (!opponent) throw new Error("対戦相手を選んでください");
      if (!form.result) throw new Error("勝ち・負けを選んでください");
      const snapshot = { ...form };

      const same = (await db.fetchMatchesOn(snapshot.date))
        .filter((m) => isPair(m, state.meId, opponent.id))
        .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
      if (same.length) {
        const last = same[0];
        const margin = last.scoreDiff == null ? "" : last.scoreDiff === 0 ? "運命戦で" : `${last.scoreDiff}枚`;
        const outcome = `${margin}${last.winnerId === state.meId ? "勝ち" : "負け"}`;
        const when = snapshot.date === toDateStr() ? `本日（${snapshot.date}）` : `${snapshot.date} に`;
        if (!confirm(`⚠️ ${when}すでに${opponent.name}さんと${same.length}戦記録されています（直近の結果：あなたの${outcome}）。新しい試合として登録しますか？`)) return;
      }

      // クイック入力でなくても、その相手との成立済み対戦があれば消し込む
      const request = snapshot.requestId
        ?? pendingGames().filter((r) => opponentIn(r) === opponent.id)
          .sort((a, b) => millis(a.createdAt) - millis(b.createdAt))[0]?.id;
      await db.addMatch({
        date: snapshot.date,
        player1Id: state.meId, player1Rank: me().rank,
        player2Id: opponent.id, player2Rank: opponent.rank,
        winnerId: snapshot.result === "win" ? state.meId : opponent.id,
        scoreDiff: snapshot.diff === "" ? null : Number(snapshot.diff),
      }, request);
      resetRecordForm();
      toast("結果を保存しました");
      rerender();
    });
  },
});

/** 全体対戦ログ（部員タブで使う） */
export function matchLog() {
  const list = sortMatches(state.matches).slice(0, 20);
  if (!list.length) return html`<p class="empty">まだ対戦記録がありません。</p>`;
  return html`<ol class="log">${list.map((m) => {
    const loser = m.winnerId === m.player1Id ? m.player2Id : m.player1Id;
    const rankOf = (id) => (id === m.player1Id ? m.player1Rank : m.player2Rank);
    const canDelete = [m.player1Id, m.player2Id].includes(state.meId) || state.adminUnlocked;
    return html`<li class="card">
      <p class="sub">${m.date}</p>
      <p><strong>○ ${nameOf(m.winnerId)}</strong><small>（${rankOf(m.winnerId)}）</small>　対　${nameOf(loser)}<small>（${rankOf(loser)}）</small></p>
      <div class="row between"><span class="tag">${m.scoreDiff == null ? "枚数差なし" : m.scoreDiff === 0 ? "運命戦" : `${m.scoreDiff}枚差`}</span>
        ${canDelete ? html`<button class="btn ghost small" data-act="delete-match" data-id="${m.id}">取消</button>` : ""}</div></li>`;
  })}</ol>`;
}

export const logActions = {
  "delete-match"(button) {
    const m = state.matches.find((x) => x.id === button.dataset.id);
    if (!confirm(`${m.date} ${nameOf(m.player1Id)} 対 ${nameOf(m.player2Id)} の記録を削除しますか？（元に戻せません）`)) return;
    run(button, async () => {
      await db.deleteMatch(m.id, state.requests.filter((r) => r.resultMatchId === m.id).map((r) => r.id));
      toast("記録を削除しました");
    });
  },
};
