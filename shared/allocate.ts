import { GRADES, isDeep, rules, type Index } from "./plan.ts";
import type { CourseType, Item } from "./types.ts";

export type Side = "t1" | "t2";
export interface Shared { id: string; code: string; title: string; credits: number; type: Record<Side, CourseType>; now: Side; best: Side }
export interface SideSum { 전기: number; 전필: number; total: number; left: number }
export interface Allocation { shared: Shared[]; moves: Shared[]; before: Record<Side, SideSum>; after: Record<Side, SideSum>; saved: number; tried: number }
const NEED = { 전기: rules.track.전기, 전필: rules.track.전필, total: rules.track.전기 + rules.track.전필 + rules.track.전선 };
type State = [number, number, number, number, number, number];

/** 한 트랙에 앞으로 더 들어야 하는 학점. 필수를 채우는 과목도 합계 39학점에 들어가므로 둘 가운데 큰 쪽이다 */
export const leftOf = (basic: number, must: number, total: number, needBasic: number = NEED.전기) => Math.max(NEED.total - total, Math.max(0, needBasic - basic) + Math.max(0, NEED.전필 - must), 0);

/**
 * 두 트랙이 모두 전공으로 인정하는 이수 과목을 어느 트랙에 두어야 남은 전공 학점이 가장 적은지 찾는다.
 * 학점은 넘쳐도 더 쳐주지 않으므로 필요한 만큼에서 자르면 상태 수가 적어, 모든 경우를 빠짐없이 따질 수 있다(동적 계획법).
 * 남은 학점이 같으면 옮기는 과목이 적은 쪽을 고른다. 신청은 과목마다 해야 하기 때문이다.
 */
export function allocate(ix: Index, r: { track1: string; track2: string; items: Item[] }, now: Record<string, Side> = {}, same = false): Allocation | null {
  if (!r.track1 || !r.track2 || r.track1 === r.track2 || isDeep(ix, r)) return null;
  const last = new Map<string, Item>();
  // 성적이 나온 과목만 신청할 수 있다. F는 이수가 아니고, 다시 들은 과목은 뒤의 것만 본다
  for (const i of [...r.items].sort((a, b) => a.sem.localeCompare(b.sem))) if (i.kind === "course" && i.done && i.code && i.grade && (i.grade === "P" || i.grade in GRADES)) last.set(i.code, i);
  const shared: Shared[] = [], own: State = [0, 0, 0, 0, 0, 0];
  const put = (s: State, side: Side, type: CourseType, cr: number): State => { const n = [...s] as State, k = side === "t1" ? 0 : 3; if (type === "전기") n[k] += cr; if (type === "전필") n[k + 1] += cr; n[k + 2] += cr; return n; };
  let base = own;
  for (const i of r.items.filter((x) => x.kind === "course" && x.done && x.grade !== "F" && (!x.code || !last.has(x.code) || last.get(x.code) === x))) {
    const a = ix.offer(r.track1, i.code), b = ix.offer(r.track2, i.code);
    if (a && b && i.code && last.get(i.code) === i) shared.push({ id: i.id, code: i.code, title: i.title, credits: i.credits, type: { t1: a.type, t2: b.type }, now: now[i.id] ?? (i.zone === "t2" ? "t2" : "t1"), best: "t1" });
    else if (a && !b) base = put(base, "t1", a.type, i.credits);
    else if (b && !a) base = put(base, "t2", b.type, i.credits);
    else if (a && b) base = put(base, i.zone === "t2" ? "t2" : "t1", (i.zone === "t2" ? b : a).type, i.credits);
    else if (i.zone === "t1" || i.zone === "t2") base = put(base, i.zone, "전선", i.credits);
  }
  const needBasic = { t1: NEED.전기, t2: NEED.전기 };
  const left = (s: State) => {
    // 두 트랙의 전공기초가 같은 과목이면 한쪽이 0학점이어도 된다
    const [x, y] = same ? (s[0] >= NEED.전기 || s[3] >= NEED.전기 ? [0, 0] : [NEED.전기, 0]) : [needBasic.t1, needBasic.t2];
    return [leftOf(s[0], s[1], s[2], x), leftOf(s[3], s[4], s[5], y)];
  };
  const sums = (s: State): Record<Side, SideSum> => { const l = left(s); return { t1: { 전기: s[0], 전필: s[1], total: s[2], left: l[0] }, t2: { 전기: s[3], 전필: s[4], total: s[5], left: l[1] } }; };
  const cut = (s: State) => s.map((v, k) => Math.min(v, [NEED.전기, NEED.전필, NEED.total][k % 3])).join();
  let layer = new Map<string, { s: State; moves: number; pick: Side[] }>([[cut(base), { s: base, moves: 0, pick: [] }]]), tried = 0;
  for (const c of shared) {
    const next: typeof layer = new Map();
    for (const { s, moves, pick } of layer.values()) for (const side of ["t1", "t2"] as const) {
      tried++;
      const n = put(s, side, c.type[side], c.credits), m = moves + Number(side !== c.now), k = cut(n), old = next.get(k);
      if (!old || m < old.moves) next.set(k, { s: n, moves: m, pick: [...pick, side] });
    }
    layer = next;
  }
  const best = [...layer.values()].map((x) => ({ ...x, left: left(x.s).reduce((a, b) => a + b, 0) })).sort((a, b) => a.left - b.left || a.moves - b.moves)[0];
  shared.forEach((c, k) => { c.best = best.pick[k]; });
  const cur = shared.reduce((s, c) => put(s, c.now, c.type[c.now], c.credits), base), opt = shared.reduce((s, c) => put(s, c.best, c.type[c.best], c.credits), base);
  const total = (s: State) => left(s).reduce((a, b) => a + b, 0);
  return { shared, moves: shared.filter((c) => c.best !== c.now), before: sums(cur), after: sums(opt), saved: total(cur) - total(opt), tried };
}
