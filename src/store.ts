import { useSyncExternalStore } from "react";
import type { System } from "../shared/more.ts";
import catalogJson from "../data/catalog.json";
import activitiesJson from "../data/activities.json";
import jobsJson from "../data/jobs.json" with { type: "json" };
import interestsJson from "../data/interests.json";
import { Index, spareSlots } from "../shared/plan.ts";
import { newId } from "../shared/draft.ts";
import { emptyNote, mergeNote, noteKey, type Note } from "../shared/note.ts";
import type { Tags } from "../shared/recommend.ts";
import type { Activity } from "../shared/activity.ts";
import type { Letter } from "../shared/advisor.ts";
import type { Job } from "../shared/guess.ts";
import { SEMS, semName, type Catalog, type Item, type Roadmap } from "../shared/types.ts";

export const ix = new Index(catalogJson as unknown as Catalog);
export const jobs = jobsJson.jobs as Job[];
export const tags = interestsJson as unknown as Tags;
export interface SpecialProgram { id: string; /** 로드맵에 넣을 때 쓰는 제도 이름 */ system?: string; category: string; name: string; badge: string; when: string; summary: string; example?: string; url?: string }
export const activities = activitiesJson as unknown as { source: string; portal: { url: string; checked: string; view: string }; competencies: string[]; extras: Activity[]; systems: System[]; external: string[]; programs?: SpecialProgram[] };
export const trackName = (id: string) => ix.tracks.get(id)?.name ?? "";
export const pairName = (r: { track1: string; track2: string }) => [trackName(r.track1), trackName(r.track2)].filter(Boolean).join(" + ") || "트랙 미정";

export interface SavedMap extends Roadmap { version: number; rep: boolean; public: boolean; badge: string }
export interface SavedNote extends Note { version: number }
interface Me { tag: string; studentId?: string | null; now: string; record: Item[]; version: number; roadmaps: SavedMap[] }
export type SaveState = "saved" | "saving" | "offline";
interface State { letters: Letter[]; tag: string; studentId: string | null; notes: SavedNote[]; phase: "loading" | "new" | "ready" | "down"; now: string; record: Item[]; version: number; maps: SavedMap[]; cur: string; save: SaveState; code: string | null; toast: { text: string; undo?: boolean } | null }

let state: State = { tag: "", studentId: null, letters: [], notes: [], phase: "loading", now: "1-1", record: [], version: 0, maps: [], cur: "", save: "saved", code: null, toast: null };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);

export class ApiError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch("/api" + path, { method, headers: method === "GET" ? {} : { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) }).catch(() => { throw new ApiError(0, "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요."); });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new ApiError(r.ok ? 502 : r.status, d?.error ?? "서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.");
  return d as T;
}
export const track = (name: string) => void api("POST", "/count", { name }).catch(() => {});

let toastTimer = 0;
export function toast(text: string, undo = false) { clearTimeout(toastTimer); set({ toast: { text, undo } }); toastTimer = window.setTimeout(() => set({ toast: null }), undo ? 7000 : 4000); }

/* ---------- 저장 ---------- */
const PENDING = "roadmap.pending", CUR = "roadmap.current";
const dirty = { me: false, maps: new Set<string>(), notes: new Set<string>() };
let timer = 0, running = false;
const remember = () => {
  try {
    if (!dirty.me && !dirty.maps.size && !dirty.notes.size) return localStorage.removeItem(PENDING);
    localStorage.setItem(PENDING, JSON.stringify({ tag: state.tag, notes: state.notes.filter((n) => dirty.notes.has(n.key)), me: dirty.me ? { now: state.now, record: state.record, version: state.version } : null, maps: state.maps.filter((m) => dirty.maps.has(m.id)) }));
  } catch { /* 저장 공간이 없으면 서버 저장만 쓴다 */ }
};
const schedule = (ms = 600) => { set({ save: "saving" }); remember(); clearTimeout(timer); timer = window.setTimeout(flush, ms); };
export async function flush() {
  if (running) return;
  running = true;
  clearTimeout(timer);
  try {
    while (dirty.me || dirty.maps.size || dirty.notes.size) {
      if (dirty.me) {
        dirty.me = false;
        try { const { version } = await api<{ version: number }>("PUT", "/me", { now: state.now, record: state.record, version: state.version }); set({ version }); } catch (e) { dirty.me = true; throw e; }
      }
      for (const id of [...dirty.maps]) {
        const m = state.maps.find((x) => x.id === id);
        dirty.maps.delete(id);
        if (!m) continue;
        try { const { version } = await api<{ version: number }>("PUT", `/roadmaps/${id}`, m); set({ maps: state.maps.map((x) => (x.id === id ? { ...x, version } : x)) }); } catch (e) { dirty.maps.add(id); throw e; }
      }
      for (const key of [...dirty.notes]) await saveNote(key);
    }
    remember();
    set({ save: "saved" });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) { dirty.me = false; dirty.maps.clear(); remember(); await load(); toast(e.message); }
    else if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) { dirty.me = false; dirty.maps.clear(); remember(); toast(`저장하지 못했어요. ${e.message}`); if (e.status === 401) set({ phase: "new" }); else await load(); }
    else { remember(); set({ save: "offline" }); timer = window.setTimeout(flush, 5000); }
  } finally { running = false; }
}
async function saveNote(key: string) {
  const n = state.notes.find((x) => x.key === key);
  dirty.notes.delete(key);
  if (!n) return;
  const put = (p: (x: SavedNote) => SavedNote) => set({ notes: state.notes.map((x) => (x.key === key ? p(x) : x)) });
  try { const { version } = await api<{ version: number }>("PUT", "/notes", { note: n, version: n.version }); put((x) => ({ ...x, version })); }
  catch (e) {
    if (e instanceof ApiError && e.status === 400) { toast(e.message); return; }
    dirty.notes.add(key);
    if (!(e instanceof ApiError && e.status === 409)) throw e;
    // 다른 기기에서 먼저 고쳤으면 두 글을 합쳐 다시 저장한다
    const { notes } = await api<{ notes: SavedNote[] }>("GET", "/notes"), theirs = notes.find((x) => x.key === key);
    put((x) => (theirs ? { ...mergeNote(x, theirs), version: theirs.version } : { ...x, version: 0 }));
    toast("다른 기기에서 쓴 내용과 합쳤어요.");
  }
}
window.addEventListener("online", () => { if (state.save === "offline") void flush(); });
window.addEventListener("beforeunload", (e) => { if (dirty.me || dirty.maps.size || dirty.notes.size) e.preventDefault(); });

function accept(me: Me, extra: Partial<State> = {}) {
  let cur = state.cur;
  try { cur ||= localStorage.getItem(CUR) ?? ""; } catch { /* 무시 */ }
  if (!me.roadmaps.some((m) => m.id === cur)) cur = me.roadmaps[0]?.id ?? "";
  history.length = 0;
  if (me.tag !== state.tag) set({ letters: [] });
  set({ phase: "ready", tag: me.tag, studentId: me.studentId ?? null, now: me.now, record: me.record, version: me.version, maps: me.roadmaps, cur, save: "saved", ...extra });
}
export async function load() {
  try {
    const [me, { notes }] = await Promise.all([api<Me>("GET", "/me"), api<{ notes: SavedNote[] }>("GET", "/notes")]);
    // 아직 저장하지 못한 기록은 서버 내용으로 덮지 않는다
    accept(me, { notes: [...notes.filter((n) => !dirty.notes.has(n.key)), ...state.notes.filter((n) => dirty.notes.has(n.key))] });
    if (dirty.notes.size) schedule(0);
    const raw = localStorage.getItem(PENDING);
    if (raw) {
      // 지난번에 저장하지 못한 내용. 그사이 다른 기기에서 바뀌지 않았을 때만 되살린다
      const p = JSON.parse(raw) as { tag?: string; notes?: SavedNote[]; me: Pick<Me, "now" | "record" | "version"> | null; maps: SavedMap[] };
      if (p.tag !== state.tag) return localStorage.removeItem(PENDING);
      for (const n of p.notes ?? []) { dirty.notes.add(n.key); set({ notes: [...state.notes.filter((x) => x.key !== n.key), n] }); }
      if (p.me?.version === state.version) { dirty.me = true; set(p.me); }
      for (const m of p.maps) if (state.maps.some((x) => x.id === m.id && x.version === m.version)) { dirty.maps.add(m.id); set({ maps: state.maps.map((x) => (x.id === m.id ? m : x)) }); }
      schedule(0);
    }
  } catch (e) { set({ phase: e instanceof ApiError && e.status === 401 ? "new" : "down" }); }
}
export async function ensureSession(now: string) {
  if (state.phase === "ready") return;
  const { code, me } = await api<{ code: string; me: Me }>("POST", "/session", { now });
  accept(me, { code, notes: [] });
}
/** 포트폴리오에 적은 이름·연락처와 만들던 답. 이 기기에만 있으므로 다른 사람이 이어 쓰기 전에 지운다 */
function forgetPerson() {
  try { for (const k of ["roadmap.name", "roadmap.mail", "roadmap.link", CUR, PENDING]) localStorage.removeItem(k); sessionStorage.removeItem("roadmap.start"); } catch { /* 무시 */ }
}
export async function loginStudent(studentId: string, password: string) {
  if (state.phase === "ready") await flush();
  const { me } = await api<{ me: Me }>("POST", "/auth/login", { studentId, password });
  if (me.tag !== state.tag) forgetPerson();
  dirty.me = false; dirty.maps.clear(); dirty.notes.clear(); remember();
  const { notes } = await api<{ notes: SavedNote[] }>("GET", "/notes");
  accept(me, { cur: me.roadmaps[0]?.id ?? "", notes, code: null });
}
export async function registerStudent(studentId: string, password: string, now = state.now) {
  if (state.phase === "ready") await flush();
  const { me } = await api<{ me: Me }>("POST", "/auth/register", { studentId, password, now });
  const sameAccount = me.tag === state.tag;
  if (!sameAccount) { if (state.studentId) forgetPerson(); dirty.me = false; dirty.maps.clear(); dirty.notes.clear(); remember(); }
  const { notes } = await api<{ notes: SavedNote[] }>("GET", "/notes");
  accept(me, { cur: sameAccount ? state.cur || (me.roadmaps[0]?.id ?? "") : me.roadmaps[0]?.id ?? "", notes, code: null });
}
export async function resume(code: string) {
  if (state.phase === "ready") await flush();
  const { me } = await api<{ me: Me }>("POST", "/session/resume", { code });
  if (me.tag !== state.tag) forgetPerson();
  // 저장하지 못한 채 남은 이전 계정의 내용이 새 계정으로 넘어가지 않게 비운다
  dirty.me = false; dirty.maps.clear(); dirty.notes.clear(); remember();
  const { notes } = await api<{ notes: SavedNote[] }>("GET", "/notes");
  accept(me, { cur: me.roadmaps[0]?.id ?? "", notes });
}
/** 교수에게 보낸 로드맵과 피드백. 못 불러와도 다른 기능은 그대로 쓴다 */
export async function loadLetters() {
  const tag = state.tag;
  try { const { list } = await api<{ list: Letter[] }>("GET", "/letters"); if (tag === state.tag && state.phase === "ready") set({ letters: list }); } catch { /* 다음에 다시 불러온다 */ }
}
export function seeLetter(id: string) { set({ letters: state.letters.map((l) => (l.id === id ? { ...l, seen: true } : l)) }); void api("POST", `/letters/${id}/seen`).catch(() => {}); }
export async function newCode() { const { code } = await api<{ code: string }>("POST", "/me/code"); set({ code }); }
export const hideCode = () => set({ code: null });
export async function signOut() { await flush(); await api("POST", "/session/end"); forgetPerson(); set({ phase: "new", studentId: null, maps: [], record: [], notes: [], letters: [], tag: "", cur: "", code: null }); }
export async function removeAccount() { await api("DELETE", "/me"); forgetPerson(); set({ phase: "new", studentId: null, maps: [], record: [], notes: [], letters: [], tag: "", cur: "", code: null }); }

/* ---------- 로드맵 보기와 고치기 ---------- */
// 이수한 항목은 사실이라 모든 로드맵이 함께 쓴다. 계획 항목만 로드맵마다 따로 저장한다
const LOW = ["C+", "C0", "D+", "D0", "F"];
const covered = (record: Item[], i: Item) => record.some((r) => r.id === i.id || (!!i.code && r.code === i.code && !LOW.includes(r.grade ?? "")));
export const view = (s: State, m: SavedMap): SavedMap => ({ ...m, items: [...s.record, ...m.items.filter((i) => !covered(s.record, i))] });
export const current = (s: State) => { const m = s.maps.find((x) => x.id === s.cur); return m ? view(s, m) : null; };

const history: { cur: string; record: Item[]; items: Item[] }[] = [];
export function setItems(items: Item[], message?: string) {
  const m = state.maps.find((x) => x.id === state.cur);
  if (!m) return;
  history.push({ cur: m.id, record: state.record, items: m.items });
  if (history.length > 50) history.shift();
  const hidden = m.items.filter((i) => covered(state.record, i) && !items.some((x) => x.id === i.id));
  write(m.id, items.filter((i) => i.done), [...items.filter((i) => !i.done), ...hidden]);
  if (message) toast(message, true);
}
function write(id: string, record: Item[], items: Item[]) {
  if (JSON.stringify(record) !== JSON.stringify(state.record)) dirty.me = true;
  dirty.maps.add(id);
  set({ record, maps: state.maps.map((x) => (x.id === id ? { ...x, items } : x)) });
  schedule();
}
export const canUndo = () => history.some((h) => h.cur === state.cur);
export function undo() {
  const h = history.pop();
  if (!h || h.cur !== state.cur) return;
  write(h.cur, h.record, h.items);
  set({ toast: null });
}
export function patchMap(p: Partial<SavedMap>, id = state.cur) { dirty.maps.add(id); set({ maps: state.maps.map((x) => (x.id === id ? { ...x, ...p } : x)) }); schedule(); }
export const patchItem = (id: string, p: Partial<Item>, message?: string) => { const v = current(state); if (v) setItems(v.items.map((i) => (i.id === id ? { ...i, ...p } : i)), message); };
export const moveItems = (moves: { id: string; sem: string }[], message?: string) => { const v = current(state); if (v) setItems(v.items.map((i) => { const m = moves.find((x) => x.id === i.id); return m ? { ...i, sem: m.sem } : i; }), message); };
export const removeItem = (id: string) => { const v = current(state); if (v) setItems(v.items.filter((i) => i.id !== id), "항목을 뺐어요."); };
export const systemOf = (title: string) => activities.systems.find((x) => x.name === title);
/** 학사제도로 받을 학점을 정한다. 늘어난 만큼 자유선택 빈자리를 뺀다 */
const withCredits = (items: Item[], i: Item, more: number) => { const out = new Set(spareSlots(items, i.sem, more)); return { items: items.filter((x) => !out.has(x)), said: out.size ? ` 자유선택 빈자리 ${out.size}개를 대신 채웠어요.` : "" }; };
export function setCredits(i: Item, credits: number) {
  const v = current(state);
  if (!v) return;
  const r = withCredits(v.items, i, i.zone && i.zone !== "free" ? 0 : Math.max(0, credits - i.credits));
  setItems(r.items.map((x) => (x.id === i.id ? { ...x, credits } : x)), (credits ? `${credits}학점으로 정했어요.` : "학점을 비워 두었어요.") + r.said);
}
export const addItems = (items: Omit<Item, "id">[], replace?: string) => {
  const v = current(state);
  if (!v) return;
  const add = items.map((i) => ({ ...i, id: newId() })), one = add.length === 1 && add[0].kind === "system" ? add[0] : undefined;
  const r = one ? withCredits(v.items, one, one.credits) : { items: v.items.filter((i) => i.id !== replace), said: "" };
  setItems([...r.items, ...add], (one ? `${semName(one.sem)}에 넣었어요: ${one.title}` : add.length === 1 ? `${add[0].title} 담았어요.` : `${add.length}개를 담았어요.`) + r.said);
};
export function setNow(now: string) { if (!SEMS.includes(now)) return; dirty.me = true; set({ now }); schedule(); }
export function setCur(cur: string) { try { localStorage.setItem(CUR, cur); } catch { /* 무시 */ } set({ cur }); }
export async function createMap(m: Partial<Roadmap>) {
  await flush();
  const items = m.items ?? [];
  const doneItems = items.filter((i) => i.done);
  if (doneItems.length) {
    const haveIds = new Set(state.record.map((r) => r.id));
    const haveKeys = new Set(state.record.map((r) => (r.code ? `${r.code}|${r.sem}` : `${r.kind}|${r.title}|${r.sem}`)));
    const added = doneItems.filter((i) => {
      if (haveIds.has(i.id)) return false;
      const k = i.code ? `${i.code}|${i.sem}` : `${i.kind}|${i.title}|${i.sem}`;
      return !haveKeys.has(k);
    });
    if (added.length) {
      const nextRecord = [...state.record, ...added];
      const { version } = await api<{ version: number }>("PUT", "/me", { now: state.now, record: nextRecord, version: state.version });
      set({ record: nextRecord, version });
    }
  }
  const made = await api<SavedMap>("POST", "/roadmaps", { ...m, items: items.filter((i) => !i.done) });
  set({ maps: [...state.maps, made] });
  setCur(made.id);
  return made;
}
export async function setRep(id: string) {
  await flush();
  await api("POST", `/roadmaps/${id}/rep`);
  const target = state.maps.find((m) => m.id === id);
  set({ maps: state.maps.map((m) => ({ ...m, rep: m.id === id })) });
  toast(target ? `‘${target.title}’을(를) 대표 로드맵(★)으로 선정했어요.` : "대표 로드맵(★)으로 선정했어요.");
}
export async function deleteMap(id: string) {
  await flush();
  await api("DELETE", `/roadmaps/${id}`);
  dirty.maps.delete(id);
  // 목록과 지금 보는 로드맵을 한 번에 바꾼다. 따로 바꾸면 그 사이에 없는 로드맵을 그리다가 화면이 비어 버린다
  const maps = state.maps.filter((m) => m.id !== id);
  set({ maps, cur: (maps.find((m) => m.rep) ?? maps[0])?.id ?? "" });
  await load();
}

/* ---------- 과목 기록 ---------- */
export const noteOf = (s: State, i: Pick<Item, "code" | "title">) => s.notes.find((n) => n.key === noteKey(i));
export function patchNote(about: { key: string; title: string; sem: string }, p: Partial<Note>) {
  const old = state.notes.find((n) => n.key === about.key) ?? { ...emptyNote(about.key, about.title, about.sem), version: 0 };
  dirty.notes.add(about.key);
  set({ notes: [...state.notes.filter((n) => n.key !== about.key), { ...old, title: about.title, sem: about.sem, ...p }] });
  schedule();
}
export async function deleteNote(key: string) { await flush(); await api("DELETE", "/notes", { key }); dirty.notes.delete(key); set({ notes: state.notes.filter((n) => n.key !== key) }); }
export { newId };
