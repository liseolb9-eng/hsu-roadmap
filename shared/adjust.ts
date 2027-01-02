import { optimize, type Moved } from "./optimize.ts";
import { rules, type Index } from "./plan.ts";
import { SEMS, credited, type Item, type Roadmap } from "./types.ts";
import { guard, type Rule } from "./verify.ts";

export interface Ask { /** 맞추려는 학기 */ from: string; /** 바꿀 수 있는 첫 학기. 비우면 from. from보다 앞이면 과목을 당겨 들을 수도 있다 */ since?: string; /** from 학기에 들을 수 있는 학점 */ cap?: number; /** from 학기에 못 듣게 된 과목 */ missed?: string[] }
export interface Adjusted { ok: boolean; reason?: string; items: Item[]; moved: Moved[]; rules: Rule[] }

/**
 * 다음 학기를 그대로 들을 수 없을 때, 과목은 그대로 두고 되도록 적게 옮겨 맞춘다.
 * since보다 앞 학기는 지났거나 듣는 중이므로 빼지도 넣지도 않는다.
 * 4학년을 줄일 때는 남은 4학년 학기로 미루기보다 앞 학년으로 당기는 쪽을 먼저 찾는다. 결과는 가드레일을 통과해야만 ok다.
 */
export function adjust(ix: Index, r: Pick<Roadmap, "track1" | "track2" | "items">, o: Ask): Adjusted {
  const first = SEMS.indexOf(o.since ?? o.from), at = (i: Item) => SEMS.indexOf(i.sem);
  const load = (list: Item[], s: string) => list.reduce((a, i) => a + (credited(i) && i.sem === s ? i.credits : 0), 0);
  const limit = o.cap === undefined ? {} : { [o.from]: o.cap };
  const asIs = (list: string[]) => Object.fromEntries(list.map((s) => [s, load(r.items, s)]));
  const run = (more: Record<string, number>) => optimize(ix, r, SEMS[0], {
    goal: "keep", ban: Object.fromEntries((o.missed ?? []).map((id) => [id, o.from])),
    caps: { ...more, ...limit, ...asIs(SEMS.slice(0, first)) },
    pins: r.items.filter((i) => at(i) >= 0 && at(i) < first).map((i) => i.id),
  });
  const pull = o.cap !== undefined && o.from[0] === "4" && SEMS[first] < "4" ? run(asIs(SEMS.filter((s) => s[0] === "4" && s !== o.from))) : null;
  const a = pull?.ok ? pull : run({});
  const stay = (reason: string): Adjusted => ({ ok: false, reason, items: r.items, moved: [], rules: [] });
  if (!a.ok) {
    const order = a.reason!.startsWith("선후"), full = /(\d+)학점이 들어갈 자리가 없어요/.exec(a.reason!);
    return stay(order ? `이어서 들어야 하는 과목의 순서 때문에 이만큼은 옮길 수 없어요.${o.cap === undefined ? "" : " 학점을 조금 늘려 보세요."}` : full ? `과목이 열리면서 학점도 남은 학기가 없어 ${full[1]}학점을 옮길 수 없어요. ${o.cap === undefined ? "뺄 과목이 있는지 보거나" : "학점을 조금 늘리거나"} 계절학기를 함께 생각해 보세요.` : a.reason!);
  }
  const g = guard(ix.catalog, r, { ...r, items: a.items }, { caps: limit, sameCourses: true });
  if (!g.ok) return stay(`자동 검사를 통과하지 못해 결과를 쓰지 않았어요: ${g.blocked.join(", ")}.`);
  return { ok: true, items: a.items, moved: a.moved, rules: g.rules };
}

/** from 학기를 줄일 때 고를 수 있는 학점. 현장실습처럼 옮기지 않는 학점보다 적게는 줄일 수 없다 */
export function lighter(items: Item[], sem: string): number[] {
  const here = items.filter((i) => i.sem === sem && credited(i)), sum = (l: Item[]) => l.reduce((a, i) => a + i.credits, 0);
  const all = sum(here), stuck = sum(here.filter((i) => i.done || i.kind === "system"));
  return [15, 12, 9, 6].filter((c) => c < Math.min(all, rules.creditsPerSem + 1) && c >= stuck);
}
