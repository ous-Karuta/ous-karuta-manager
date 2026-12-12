import { html, options, run, toast, openModal, closeModal } from "../ui.js";
import * as db from "../db.js";
import { state, me, nameOf, semester, recentDays, pendingGames, opponentIn } from "../state.js";
import { DAYS, SLOTS, ANY_SLOT, RANKS, toDateStr, weekdayOf, dayKeyOf, formatTargetDate, isExpired, sortOpponents, millis } from "../logic.js";
import { rankBadge, historyTags } from "./common.js";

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

function card(r, kind) {
  const mine = r.requesterId === state.meId;
  return html`<article class="card ${kind === 0 ? "card-hot" : ""}">
    ${kind === 0 ? html`<p class="eyebrow">あなたを指名しています</p>` : ""}
    <div class="row between"><strong class="when">${r.targetDay}　${r.targetSlot}</strong>
      ${mine ? html`<span class="tag">募集中</span>` : ""}</div>
    ${mine ? "" : html`<div class="row"><span>${r.requesterName}</span>${rankBadge(r.requesterRank)}</div>
      <div class="row">${historyTags(r.requesterId)}</div>`}
    <p class="sub">相手の希望：${wants(r)}</p>
    ${r.comment ? html`<p class="comment">${r.comment}</p>` : ""}
    ${mine
      ? html`<button class="btn ghost" data-act="cancel" data-id="${r.id}">取消</button>`
      : html`<button class="btn primary" data-act="accept" data-id="${r.id}">対戦を申し込む（確定）</button>`}
  </article>`;
}

export function homeView() {
  const my = me();
  const newest = (a, b) => millis(b.createdAt) - millis(a.createdAt);
  const open = state.requests.filter((r) => r.status === "open" && !isExpired(r)).sort(newest);
  const others = open.filter((r) => r.requesterId !== state.meId);
  const mine = open.filter((r) => r.requesterId === state.meId);
  const group = (kind, title) => {
    const list = others.filter((r) => priority(r) === kind);
    return list.length ? html`<h2>${title}</h2>${list.map((r) => card(r, kind))}` : "";
  };
  const games = pendingGames();
  return html`
    <section class="card me">
      <div><p class="name">${my.name}</p><p class="sub">${my.grade}</p></div>
      <label class="inline">現在の級
        <select id="my-rank" data-change="rank">${options(RANKS, my.rank, (r) => `${r}級`)}</select></label>
    </section>
    <button class="btn primary big" data-act="new-request">＋ 対戦希望を投稿する</button>
    ${games.length ? html`<h2>成立した対戦</h2>${games.map((r) => html`<article class="card card-ok">
      <div class="row between"><strong>${r.targetDay}　${r.targetSlot}</strong><span class="tag tag-new">成立</span></div>
      <p>${nameOf(opponentIn(r))} さんと対戦</p>
      <div class="row gap"><button class="btn primary" data-act="record" data-id="${r.id}">結果を記録</button>
      <button class="btn ghost" data-act="cancel" data-id="${r.id}">取りやめる</button></div></article>`)}` : ""}
    ${group(0, "あなた宛て")}${group(1, "あなたの級向けの募集")}${group(2, "その他の募集")}
    ${others.length ? "" : html`<p class="empty">いま申し込める募集はありません。</p>`}
    ${mine.length ? html`<h2>自分の募集</h2>${mine.map((r) => card(r, null))}` : ""}`;
}

export const homeActions = {
  "new-request": openRequestForm,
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

export const homeChanges = {
  rank(select) {
    run(select, async () => {
      await db.updateMember(state.meId, { rank: select.value });
      toast(`級を${select.value}級に変更しました`);
    });
  },
};

function openRequestForm() {
  const today = weekdayOf(toDateStr());
  const form = { day: DAYS.includes(today) ? today : "月", slot: "昼休み", mode: "rank", ranks: new Set(), ids: new Set() };
  const chips = (name, list, current, label = (v) => v) => html`<div class="chips">${list.map((v) => html`
    <button type="button" class="chip" data-pick="${name}" data-value="${v}" aria-pressed="${current(v)}">${label(v)}</button>`)}</div>`;

  const dialog = openModal(html`<form method="dialog" class="sheet">
    <div class="row between"><h3>対戦希望を投稿</h3><button class="btn ghost small" value="close">閉じる</button></div>
    <div id="request-body"></div></form>`);
  const body = dialog.querySelector("#request-body");

  const targetDay = () => (form.day === "date" ? (form.date ? formatTargetDate(form.date) : "") : form.day);
  const draw = () => {
    const comment = body.querySelector("#comment")?.value ?? "";
    const scroll = dialog.scrollTop;
    const day = targetDay() ? dayKeyOf(targetDay()) : "";
    const candidates = sortOpponents({ members: state.members, matches: state.matches, myId: state.meId,
      semester: semester(), day, slot: form.slot, recentDays: recentDays() });
    body.innerHTML = String(html`
      <label>希望曜日</label>${chips("day", [...DAYS, "date"], (v) => form.day === v, (v) => (v === "date" ? "日付指定" : v))}
      ${form.day === "date" ? html`<input type="date" id="req-date" min="${toDateStr()}" value="${form.date ?? ""}">` : ""}
      <label>希望コマ</label>${chips("slot", [...SLOTS, ANY_SLOT], (v) => form.slot === v)}
      <label>募集方法</label>${chips("mode", ["rank", "name", "both"], (v) => form.mode === v,
        (v) => ({ rank: "級で募集", name: "名指しで募集", both: "両方" })[v])}
      ${form.mode !== "name" ? html`<label>希望する級（複数可）</label>${chips("ranks", RANKS, (v) => form.ranks.has(v), (v) => `${v}級`)}` : ""}
      ${form.mode !== "rank" ? html`<label>指名する相手（複数可）</label><div class="people">${candidates.map(({ member: m, joins }) => html`
        <button type="button" class="person" data-pick="ids" data-value="${m.id}" aria-pressed="${form.ids.has(m.id)}">
          <span class="row between"><strong>${m.name}</strong>${rankBadge(m.rank)}</span>
          <span class="row">${joins ? html`<span class="tag tag-join">このコマ参加予定</span>` : ""}${historyTags(m.id)}</span>
        </button>`)}</div>` : ""}
      <label for="comment">一言メモ（任意）</label>
      <input id="comment" maxlength="100" value="${comment}" placeholder="例：1試合だけでもOKです">
      <button type="button" class="btn primary big" id="submit-request">投稿する</button>`);
    dialog.scrollTop = scroll;
  };

  body.addEventListener("click", (e) => {
    const pick = e.target.closest("[data-pick]");
    if (pick) {
      const { pick: name, value } = pick.dataset;
      if (name === "ranks" || name === "ids") form[name].has(value) ? form[name].delete(value) : form[name].add(value);
      else form[name] = value;
      return draw();
    }
    const submit = e.target.closest("#submit-request");
    if (!submit) return;
    run(submit, async () => {
      const ranks = form.mode === "name" ? [] : RANKS.filter((r) => form.ranks.has(r));
      const ids = form.mode === "rank" ? [] : [...form.ids];
      if (!targetDay()) throw new Error("日付を選んでください");
      if (form.date && form.day === "date" && form.date < toDateStr()) throw new Error("過去の日付は指定できません");
      if (form.mode !== "name" && !ranks.length) throw new Error("希望する級を選んでください");
      if (form.mode !== "rank" && !ids.length) throw new Error("指名する相手を選んでください");
      await db.addRequest({
        requesterId: state.meId, requesterName: me().name, requesterRank: me().rank,
        targetDay: targetDay(), targetSlot: form.slot, targetRanks: ranks, targetMemberIds: ids,
        comment: body.querySelector("#comment").value.trim(),
      });
      closeModal();
      toast("投稿しました");
    });
  });
  body.addEventListener("change", (e) => { if (e.target.id === "req-date") { form.date = e.target.value; draw(); } });
  draw();
}
