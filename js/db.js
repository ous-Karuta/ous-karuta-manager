// Firestore との接続とリアルタイム購読。SDK のバージョンはこのファイルの import だけで管理する。
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, query, where, onSnapshot, getDocsFromServer,
  addDoc, updateDoc, writeBatch, runTransaction, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

export const isConfigured = !firebaseConfig.apiKey.startsWith("YOUR_");

let db;
export function initDb() {
  const app = initializeApp(firebaseConfig);
  // 端末内キャッシュを使い、読み取り回数（無料枠）を節約する
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
}

/** 4コレクションを購読する。onChange(key, value, fromCache) */
export function subscribe(onChange, onError) {
  const meta = { includeMetadataChanges: true };
  const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
  const watch = (key, ref) =>
    onSnapshot(ref, meta, (s) => onChange(key, list(s), s.metadata.fromCache), onError);
  onSnapshot(doc(db, "settings", "global"), meta,
    (s) => onChange("settings", s.exists() ? s.data() : null, s.metadata.fromCache), onError);
  watch("members", collection(db, "members"));
  watch("requests", query(collection(db, "match_requests"), where("status", "in", ["open", "matched"])));
  watch("matches", collection(db, "matches"));
}

// オフライン中の書き込みは完了しないまま待ち続けるため、先に止める
function assertOnline() {
  if (!navigator.onLine) throw new Error("オフラインのため保存できません。通信状況を確認してください。");
}

/** settings/global が無いときだけ作る（同時に初回設定されても上書きしない） */
export async function createSettings(data) {
  assertOnline();
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "settings", "global");
    if ((await tx.get(ref)).exists()) throw new Error("初期設定は他の端末で完了しています。");
    tx.set(ref, data);
  });
}
export async function updateSettings(data) {
  assertOnline();
  await updateDoc(doc(db, "settings", "global"), data);
}
export async function addMember(data) {
  assertOnline();
  await addDoc(collection(db, "members"), data);
}
export async function updateMember(id, data) {
  assertOnline();
  await updateDoc(doc(db, "members", id), data);
}
export async function updateMembers(entries) {
  assertOnline();
  const batch = writeBatch(db);
  for (const [id, data] of entries) batch.update(doc(db, "members", id), data);
  await batch.commit();
}

export async function addRequest(data) {
  assertOnline();
  await addDoc(collection(db, "match_requests"), {
    ...data, status: "open", matchedWithId: null, createdAt: serverTimestamp(),
  });
}
/** 募集の成立・取消。2人が同時に押しても片方だけ成功するようトランザクションで行う */
export async function changeRequest(id, expected, data) {
  assertOnline();
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "match_requests", id);
    const snap = await tx.get(ref);
    if (!snap.exists() || !expected.includes(snap.data().status)) {
      throw new Error("この募集はすでに成立または取り消されています。");
    }
    tx.update(ref, data);
  });
}

/** 二重登録チェック用：同じ日の結果をサーバーから取り直す */
export async function fetchMatchesOn(date) {
  assertOnline();
  const snap = await getDocsFromServer(query(collection(db, "matches"), where("date", "==", date)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
/** 結果を保存し、対応する成立済み募集があれば「記録済み」にする */
export async function addMatch(data, requestId) {
  assertOnline();
  const batch = writeBatch(db);
  const ref = doc(collection(db, "matches"));
  batch.set(ref, { ...data, createdAt: serverTimestamp() });
  if (requestId) batch.update(doc(db, "match_requests", requestId), { resultMatchId: ref.id });
  await batch.commit();
}
export async function deleteMatch(matchId, requestIds) {
  assertOnline();
  const batch = writeBatch(db);
  batch.delete(doc(db, "matches", matchId));
  for (const id of requestIds) batch.update(doc(db, "match_requests", id), { resultMatchId: null });
  await batch.commit();
}
