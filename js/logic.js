// 画面や DB に依存しない業務ロジック
export const DAYS = ["月", "火", "水", "木", "金", "土"];
export const SLOTS = ["1限", "2限", "昼休み", "3限", "4限", "5限", "6限"];
export const ANY_SLOT = "終日・相談";
export const RANKS = ["A", "B", "C", "D", "E"];
export const GRADES = ["1年", "2年", "3年", "4年", "院生", "その他"];
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

const pad = (n) => String(n).padStart(2, "0");
/** 端末のローカル日付を YYYY-MM-DD に（toISOString は UTC になるので使わない） */
export const toDateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const weekdayOf = (dateStr) => WEEK[parseDate(dateStr).getDay()];
export const daysBetween = (from, to) => Math.round((parseDate(to) - parseDate(from)) / 86400000);

/** "12/15(火)" 形式 */
export const formatTargetDate = (dateStr) => {
  const d = parseDate(dateStr);
  return `${d.getMonth() + 1}/${d.getDate()}(${WEEK[d.getDay()]})`;
};
/** 希望日の文字列（"月" または "12/15(火)"）から曜日を取り出す */
export const dayKeyOf = (targetDay) => targetDay.match(/\(([日月火水木金土])\)/)?.[1] ?? targetDay;

export const millis = (ts) => (ts?.toMillis ? ts.toMillis() : 0);

/** 日付指定の募集が過ぎているか（曜日指定は期限なし） */
export function isExpired(request, today = toDateStr()) {
  const m = request.targetDay.match(/^(\d+)\/(\d+)\(/);
  if (!m) return false;
  const created = new Date(millis(request.createdAt) || Date.now());
  const date = new Date(created.getFullYear(), m[1] - 1, +m[2]);
  // 投稿日より前の月日なら翌年の予定とみなす
  if (date < new Date(created.getFullYear(), created.getMonth(), created.getDate())) date.setFullYear(date.getFullYear() + 1);
  return toDateStr(date) < today;
}

export const isPair = (m, a, b) =>
  (m.player1Id === a && m.player2Id === b) || (m.player1Id === b && m.player2Id === a);

/** 自分と相手の対戦状況 */
export function history(matches, myId, otherId, recentDays, today = toDateStr()) {
  const games = matches.filter((m) => isPair(m, myId, otherId));
  const wins = games.filter((m) => m.winnerId === myId).length;
  const lastDate = games.reduce((max, m) => (m.date > max ? m.date : max), "") || null;
  const days = lastDate ? daysBetween(lastDate, today) : null;
  return {
    wins, losses: games.length - wins, lastDate, days,
    recent: days !== null && days <= recentDays,
    label: days === null ? "未対戦" : days <= 0 ? "今日対戦済" : `最終対戦: ${days}日前`,
  };
}

export function totalRecord(matches, id) {
  const games = matches.filter((m) => m.player1Id === id || m.player2Id === id);
  const wins = games.filter((m) => m.winnerId === id).length;
  return { total: games.length, wins, losses: games.length - wins,
    rate: games.length ? Math.round((wins / games.length) * 100) : null };
}

/** そのコマに参加予定か。"終日・相談" や slot 省略時は、その曜日のどれかに参加していればよい */
export function participates(member, semester, day, slot) {
  const list = member.semesterSchedules?.[semester] ?? [];
  if (!slot || slot === ANY_SLOT) return list.some((k) => k.startsWith(`${day}_`));
  return list.includes(`${day}_${slot}`);
}

/** 相手候補の並び順：参加予定 → 未対戦 → 最終対戦日が古い順（直近対戦済は自然に末尾） */
export function sortOpponents({ members, matches, myId, semester, day, slot, recentDays }) {
  return members
    .filter((m) => m.active && m.id !== myId)
    .map((m) => ({ member: m, joins: participates(m, semester, day, slot),
      h: history(matches, myId, m.id, recentDays) }))
    .sort((a, b) =>
      b.joins - a.joins ||
      (a.h.lastDate ?? "").localeCompare(b.h.lastDate ?? "") ||
      a.member.rank.localeCompare(b.member.rank) ||
      a.member.name.localeCompare(b.member.name, "ja"));
}

export function sortMatches(matches) {
  return [...matches].sort((a, b) => b.date.localeCompare(a.date) || millis(b.createdAt) - millis(a.createdAt));
}

export function semesterLabel(key) {
  const [y, term] = String(key).split("_");
  return `${y}年度 ${term === "spring" ? "前期" : "後期"}`;
}
export function defaultSemester(now = new Date()) {
  const m = now.getMonth() + 1;
  const year = m <= 3 ? now.getFullYear() - 1 : now.getFullYear();
  return `${year}_${m >= 4 && m <= 9 ? "spring" : "fall"}`;
}
