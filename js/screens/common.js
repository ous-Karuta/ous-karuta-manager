import { $, fill } from "../ui.js";
import { historyWith } from "../state.js";

export function fillRank(root, rank) {
  const el = $('[data-slot="rank"]', root);
  el.textContent = `${rank}級`;
  el.className = `rank rank-${rank}`;
}

/** 「最終対戦: X日前」と「直近対戦済」を表示する */
export function fillHistory(root, id) {
  const h = historyWith(id);
  fill(root, { last: h.label });
  $('[data-slot="last"]', root).classList.toggle("tag-new", h.days === null);
  $('[data-slot="recent"]', root).hidden = !h.recent;
}
