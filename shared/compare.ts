import { isDeep, rules, summarize, type Index } from "./plan.ts";
import { safeDraft } from "./safe.ts";
import { verify, type Rule } from "./verify.ts";
import { SEMS, type Item, type Roadmap } from "./types.ts";

export interface Scenario {
  ok: boolean; blocked: string[]; items: Item[]; rules: Rule[];
  /** 이미 들은 전공 과목 가운데 이 조합의 전공으로 인정되는 학점 */
  kept: number;
  /** 졸업까지 남은 학점, 남은 학기, 학기 평균, 18학점씩 들어도 더 필요한 학기 수 */
  left: number; terms: number; average: number; extra: number;
  credits: Record<string, number>;
  /** 새로 들을 전공 과목 */
  majors: Item[];
}
export type ScenarioInput = Pick<Roadmap, "track1" | "track2" | "career" | "items"> & { now: string; goals?: Record<string, string> };

/** 이 조합으로 바꾸면 졸업까지 어떻게 되는지 초안과 독립 검증까지 한 번에 돌려 본다. 지금 로드맵은 건드리지 않는다 */
export function scenario(ix: Index, d: ScenarioInput): Scenario {
  const skip = { skipGeneralReq: d.goals?.skipGeneralReq === "1", skipMajorBasic: d.goals?.skipMajorBasic === "1" };
  // 이전 트랙에 맞춰 손으로 정한 인정 영역은 새 조합에서는 다시 계산한다
  const keep = d.items.filter((i) => i.done || i.kind !== "course").map((i) => (i.zone === "t1" || i.zone === "t2" ? { ...i, zone: undefined } : i));
  const r = { track1: d.track1, track2: d.track2 }, done = summarize(ix, { ...r, items: keep });
  const left = Object.values(done.zones).reduce((a, z) => a + Math.max(0, z.need - z.done), 0), terms = Math.max(1, SEMS.length - Math.max(0, SEMS.indexOf(d.now)));
  const made = safeDraft(ix, { ...r, career: d.career, now: d.now, keep, ...skip });
  const items = made.ok ? made.items : keep, all = summarize(ix, { ...r, items });
  return {
    ok: made.ok, blocked: made.blocked, items, rules: verify(ix.catalog, { ...r, items, goals: d.goals ?? {} }),
    kept: done.zones.t1.done + done.zones.t2.done, left, terms, average: left / terms, extra: Math.max(0, Math.ceil((left - terms * rules.creditsPerSem) / rules.creditsPerSem)),
    credits: Object.fromEntries(SEMS.map((s) => [s, all.sems[s].credits])),
    majors: items.filter((i) => i.kind === "course" && !i.done && !i.open && ["t1", "t2"].includes(all.zoneOf.get(i.id)?.zone ?? "")),
  };
}

export interface Near { id: string; rate: number; count: number }
/** 과목이 많이 겹치는 트랙. 두 과목표 가운데 학점이 적은 쪽을 기준으로 겹치는 비율을 잰다 */
export function similar(ix: Index, id: string, n = 3, min = 0.1): Near[] {
  const t = ix.tracks.get(id);
  if (!t) return [];
  const sum = (codes: string[]) => codes.reduce((a, c) => a + ix.course(c).credits, 0), size = sum(t.courses.map((o) => o.code));
  return ix.catalog.tracks.filter((x) => x.id !== id).map((x) => {
    const both = t.courses.map((o) => o.code).filter((c) => ix.offer(x.id, c));
    return { id: x.id, rate: sum(both) / (Math.min(size, sum(x.courses.map((o) => o.code))) || 1), count: both.length };
  }).filter((x) => x.rate >= min).sort((a, b) => b.rate - a.rate || b.count - a.count).slice(0, n);
}

/** 두 조합의 차이를 문장으로. 어느 쪽이 낫다고 정하지 않고 계산한 사실만 적는다 */
export function differences(ix: Index, a: Scenario, b: Scenario, ra: Pick<Roadmap, "track1" | "track2">, rb: Pick<Roadmap, "track1" | "track2">): string[] {
  const out: string[] = [], more = (x: number, y: number) => (x > y ? "조합 1" : "조합 2");
  if (a.kept !== b.kept) out.push(`이미 들은 전공은 ${more(a.kept, b.kept)}에서 ${Math.abs(a.kept - b.kept)}학점 더 인정돼요.`);
  out.push(a.left === b.left ? `졸업까지 들을 학점은 ${a.left}학점으로 같아요.${a.kept !== b.kept ? " 전공으로 인정되지 않는 과목이 자유선택 자리에 들어가기 때문이에요." : ""}` : `졸업까지 들을 학점은 ${a.left > b.left ? "조합 1이" : "조합 2가"} ${Math.abs(a.left - b.left)}학점 더 많아요.`);
  if (a.extra && a.extra === b.extra) out.push(`두 조합 모두 한 학기 ${rules.creditsPerSem}학점씩 들어도 ${a.extra}학기가 더 필요해요. 계절학기를 함께 생각해 보세요.`);
  else for (const [n, s] of [["조합 1은", a], ["조합 2는", b]] as const) if (s.extra) out.push(`${n} 한 학기 ${rules.creditsPerSem}학점씩 들어도 ${s.extra}학기가 더 필요해요. 계절학기를 함께 생각해 보세요.`);
  const codes = new Set(a.majors.map((i) => i.code)), same = b.majors.filter((i) => i.code && codes.has(i.code)).length;
  out.push(same ? `새로 들을 전공 가운데 ${same}과목이 두 조합에 똑같이 들어가요.` : "새로 들을 전공이 서로 하나도 겹치지 않아요.");
  if (isDeep(ix, ra) !== isDeep(ix, rb)) out.push("한쪽은 한 전공을 깊게 듣는 심화전공이에요.");
  return out;
}
