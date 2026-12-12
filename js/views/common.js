import { html } from "../ui.js";
import { historyWith } from "../state.js";

export const rankBadge = (rank) => html`<span class="rank rank-${rank}">${rank}級</span>`;
export const historyTags = (id) => {
  const h = historyWith(id);
  return html`<span class="tag ${h.days === null ? "tag-new" : ""}">${h.label}</span>${h.recent ? html`<span class="tag tag-warn">⚠️ 直近対戦済</span>` : ""}`;
};
