import { trackRules } from "./trackrules.ts";
import { rules, type Index } from "./plan.ts";

export interface Door { code: string; name: string; credits: number; sem: string; opens: string[]; extra: string[]; grade?: string }
export interface Doors { doors: Door[]; open: string[]; closed: string[]; combos: number; spare: { min: number; max: number }; limit: number }
const FIRST = ["1-1", "1-2"];
const entry = trackRules.entry.tracks as Record<string, string>;

/**
 * 1학년 '문 열어두기': 관심 있는 트랙의 전공기초를 몇 과목까지 들을지 정하면, 가장 많은 트랙을 열어 두는 조합을 찾는다.
 * 트랙마다 전공기초가 한 과목이라 경우의 수가 적어 모두 따진다. 앞에 적은 트랙일수록 먼저 연다.
 */
export function openDoors(ix: Index, wish: string[], limit: number, d: { taken?: string[]; now?: string; load?: Record<string, number> } = {}): Doors {
  const taken = new Set(d.taken ?? []), sems = d.now === "1-2" ? ["1-2"] : FIRST;
  const basic = (t: string) => ix.tracks.get(t)?.courses.filter((o) => o.type === "전기") ?? [];
  const has = (t: string, codes: Set<string>) => basic(t).some((o) => codes.has(o.code));
  const pool = [...new Set(wish.filter((t) => !has(t, taken)).flatMap((t) => basic(t).filter((o) => o.slots.some((s) => sems.includes(s))).map((o) => o.code)))];
  let best: string[] = [], score = -1;
  for (let m = 0; m < 1 << pool.length; m++) {
    const pick = pool.filter((_, i) => m & (1 << i));
    if (pick.length > limit) continue;
    const set = new Set([...taken, ...pick]);
    const s = wish.reduce((a, t, i) => a + (has(t, set) ? 100 - i : 0), 0) - pick.length * 0.1;
    if (s > score) { score = s; best = pick; }
  }
  // 성적 조건이 있는 과목은 트랙을 고르는 11월 전에 성적이 나오도록 1학기에 먼저 놓는다
  const load: Record<string, number> = { "1-1": 0, "1-2": 0, ...d.load };
  const gate = new Set(Object.values(entry));
  const doors = [...best].sort((a, b) => Number(gate.has(b)) - Number(gate.has(a))).map((code): Door => {
    const c = ix.course(code), can = ix.slots(code).filter((s) => sems.includes(s) && load[s] + c.credits <= rules.creditsPerSem);
    const sem = (gate.has(code) ? can.sort()[0] : can.sort((a, b) => load[a] - load[b])[0]) ?? "";
    if (sem) load[sem] += c.credits;
    const all = ix.catalog.tracks.filter((t) => basic(t.id).some((o) => o.code === code)).map((t) => t.id);
    return { code, name: c.name, credits: c.credits, sem, opens: wish.filter((t) => all.includes(t)), extra: all.filter((t) => !wish.includes(t)), ...(gate.has(code) ? { grade: trackRules.entry.grade } : {}) };
  });
  doors.sort((a, b) => (a.sem || "9").localeCompare(b.sem || "9"));
  const set = new Set([...taken, ...doors.filter((x) => x.sem).map((x) => x.code)]), open = wish.filter((t) => has(t, set));
  // 고르지 않은 트랙의 전공기초는 자유선택 학점이 된다
  const cr = [...set].filter((c) => wish.some((t) => basic(t).some((o) => o.code === c))).reduce((a, c) => a + ix.course(c).credits, 0);
  const free = rules.total - (rules.track.전기 + rules.track.전필 + rules.track.전선) * 2 - Object.values(rules.general).reduce((a, b) => a + b, 0);
  return { doors, open, closed: wish.filter((t) => !open.includes(t)), combos: (open.length * (open.length - 1)) / 2, spare: { min: Math.max(0, cr - 6), max: Math.max(0, cr - 3) }, limit: free };
}
