import { history } from "./logic.js";

export const state = {
  settings: undefined,           // undefined=読込中 / null=未作成
  members: undefined, requests: undefined, matches: undefined,
  meId: null, adminUnlocked: false, tab: "home",
  meId: null, adminUnlocked: false,
};

export const me = () => state.members?.find((m) => m.id === state.meId);
export const member = (id) => state.members?.find((m) => m.id === id);
export const nameOf = (id) => member(id)?.name ?? "（不明）";
export const recentDays = () => state.settings?.recentMatchDays ?? 7;
export const semester = () => state.settings?.currentSemester;
export const historyWith = (id) => history(state.matches, state.meId, id, recentDays());
/** 成立済みで、まだ結果が記録されていない自分の対戦 */
export const pendingGames = () => state.requests.filter((r) =>
  r.status === "matched" && !r.resultMatchId && (r.requesterId === state.meId || r.matchedWithId === state.meId));
export const opponentIn = (r) => (r.requesterId === state.meId ? r.matchedWithId : r.requesterId);

const KEY = "karuta.auth";
export const saveAuth = (memberId, pinHash) => localStorage.setItem(KEY, JSON.stringify({ memberId, pinHash }));
export const clearAuth = () => localStorage.removeItem(KEY);
export const loadAuth = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
