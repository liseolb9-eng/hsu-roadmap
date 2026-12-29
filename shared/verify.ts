import rules from "../data/rules.json" with { type: "json" };
import { SEMS, type Catalog, type Item, type Roadmap } from "./types.ts";

/**
 * 가드레일: 초안·최적화 결과를 학생에게 보여 주기 전에 다시 검사한다.
 * 같은 실수를 되풀이하지 않도록 plan.ts, draft.ts, optimize.ts의 계산을 가져다 쓰지 않고
 * 교육과정 원자료(catalog.json)와 규정(rules.json)만 보고 처음부터 다시 센다.
 */
export type Status = "pass" | "fail" | "ask";
export interface Rule { id: string; name: string; status: Status; detail: string; source?: [string, string]; hard?: boolean }
type Plan = Pick<Roadmap, "track1" | "track2" | "items"> & Partial<Pick<Roadmap, "goals">>;
const [GRAD, MAJOR, GENERAL] = rules.sources as [string, string][];
const LAST: Record<string, number> = { "Ⅰ": 1, "Ⅱ": 2, "Ⅲ": 3, "1": 1, "2": 2, "3": 3 };
const names = (l: string[]) => [...new Set(l)].slice(0, 3).join(", ") + (new Set(l).size > 3 ? ` 외 ${new Set(l).size - 3}개` : "");

export interface VerifyOpts { skipGeneralReq?: boolean; skipMajorBasic?: boolean }
export function verify(cat: Catalog, r: Plan, caps: Record<string, number> = {}, today = Date.now(), opts: VerifyOpts = {}): Rule[] {
  const skipBasic = opts.skipMajorBasic ?? r.goals?.skipMajorBasic === "1";
  const skipGeneral = opts.skipGeneralReq ?? r.goals?.skipGeneralReq === "1";
  const out: Rule[] = [];
  const rule = (id: string, name: string, bad: string[], good: string, source?: [string, string], hard = false) => out.push({ id, name, status: bad.length ? "fail" : "pass", detail: bad.length ? names(bad) : good, source, hard });
  const t1 = cat.tracks.find((t) => t.id === r.track1), t2 = cat.tracks.find((t) => t.id === r.track2);
  const all = r.items.filter((i) => i.kind === "course"), plan = all.filter((i) => !i.done);
  const table: [string, string] | undefined = t1 && [`${t1.name} 교육과정`, t1.url];

  rule("exist", "학교 교육과정에 있는 과목인가", plan.filter((i) => i.code && (!cat.courses[i.code] || cat.courses[i.code].credits !== i.credits)).map((i) => i.title), `계획한 과목 ${plan.filter((i) => i.code).length}개의 코드와 학점이 학교 표와 같아요.`, table, true);

  const terms = new Map<string, Set<string>>();
  for (const o of [...cat.tracks.flatMap((t) => t.courses), ...cat.general]) for (const s of o.slots) terms.set(o.code, (terms.get(o.code) ?? new Set()).add(s.slice(2)));
  rule("term", "열리는 학기에 넣었나", plan.filter((i) => i.code && terms.has(i.code) && !terms.get(i.code)!.has(i.sem.slice(2))).map((i) => `${i.title}(${i.sem})`), "1학기 과목은 1학기에, 2학기 과목은 2학기에 있어요.", table, true);

  const over = SEMS.filter((s) => plan.some((i) => i.sem === s)).map((s) => ({ s, n: all.filter((i) => i.sem === s).reduce((a, i) => a + i.credits, 0), max: Math.min(rules.creditsPerSem, caps[s] ?? 99) })).filter((x) => x.n > x.max);
  rule("cap", "학기마다 들을 수 있는 학점인가", over.map((x) => `${x.s} ${x.n}학점(최대 ${x.max})`), `모든 학기가 ${rules.creditsPerSem}학점 이하예요.`, GRAD, true);

  const chain = all.map((i) => ({ i, m: /^(.+?)\s*\(?(Ⅰ|Ⅱ|Ⅲ|[123])\)?$/.exec(i.title.trim()) })).filter((x) => x.m && !x.m[1].startsWith("영어커뮤니케이션"));
  const wrong: string[] = [];
  for (const a of chain) for (const b of chain) if (!b.i.done && a.m![1] === b.m![1] && LAST[b.m![2]] - LAST[a.m![2]] === 1 && b.i.sem <= a.i.sem) wrong.push(`${b.i.title}이 ${a.i.title}보다 빨라요`);
  rule("order", "번호가 있는 과목을 순서대로 듣나", wrong, "Ⅰ·Ⅱ, 1·2로 이어지는 과목의 순서가 맞아요.", table, true);

  const count = new Map<string, number>();
  for (const i of all) if (i.code && i.grade !== "F") count.set(i.code, (count.get(i.code) ?? 0) + 1);
  rule("dup", "같은 과목이 두 번 들어 있지 않나", plan.filter((i) => i.code && count.get(i.code)! > 1 && !all.some((x) => x.done && x.code === i.code)).map((i) => i.title), "겹치는 과목이 없어요.", undefined, true);

  const uniq = new Map<string, Item>();
  for (const i of all) if (i.grade !== "F") uniq.set(i.code || i.id, i);
  const valid = [...uniq.values()], sum = (l: Item[]) => l.reduce((a, i) => a + i.credits, 0);
  const total = sum(valid);
  rule("total", `졸업 ${rules.total}학점을 채우나`, total < rules.total ? [`${rules.total - total}학점이 모자라요`] : [], `모두 ${total}학점이에요.`, GRAD);

  // 전공: 두 트랙에 겹치는 과목은 한쪽에만 쓸 수 있으므로, 각자 모자란 학점의 합이 겹치는 학점 안에 들어오는지 본다
  if (t1 && t1.source !== "none" && t2?.source !== "none") {
    const deep = !t2 && !t1.name.endsWith("트랙");
    const need = (deep ? (t1.college === "CRE" ? rules.deep.CRE : rules.deep.default) : rules.track) as Record<string, number>;
    for (const [ty, label] of [["전기", "전공기초"], ["전필", "전공필수"], ["", "전공 합계"]] as const) {
      if (ty === "전기" && skipBasic) {
        out.push({ id: "major전기", name: "전공기초 학점을 채우나", status: "ask", detail: "구 교육과정(이전 학번) 이수·면제로 자동 배치를 건너뛰었어요. 종합정보시스템 가사정표에서 본인 학번 기준 전공기초를 확인하세요.", source: MAJOR });
        continue;
      }
      const fit = (t: typeof t1 | undefined, i: Item) => { const o = i.code ? t?.courses.find((c) => c.code === i.code) : undefined; return !!o && (!ty || o.type === ty); };
      const want = ty ? need[ty] : Object.values(need).reduce((a, b) => a + b, 0);
      const manual = (z: string) => (ty ? 0 : sum(valid.filter((i) => i.zone === z && !fit(z === "t1" ? t1 : t2, i))));
      const both = t2 ? sum(valid.filter((i) => fit(t1, i) && fit(t2, i))) : 0;
      const lack = (t: typeof t1 | undefined, z: string) => (t ? Math.max(0, want - manual(z) - (sum(valid.filter((i) => fit(t, i))) - both)) : 0);
      const short = { t1: lack(t1, "t1"), t2: lack(t2, "t2") }, miss = short.t1 + short.t2 - both;
      // 모자란 트랙에 아직 담지 않은 과목이 있을 때만 계획의 잘못이다. 다른 트랙에 남은 과목으로는 채울 수 없다
      const left = [short.t1 > 0 ? t1 : undefined, short.t2 > 0 ? t2 : undefined].some((t) => t?.courses.some((o) => (!ty || o.type === ty) && !uniq.has(o.code)));
      if (miss > 0 && !left) out.push({ id: "major" + ty, name: `${label} 학점을 채우나`, status: "ask", detail: `학교 표에 있는 과목을 모두 담아도 ${miss}학점이 비어요. 대체 과목을 학과에 물어보세요.`, source: MAJOR });
      else rule("major" + ty, `${label} 학점을 채우나`, miss > 0 ? [`${miss}학점이 모자라요`] : [], t2 ? `트랙마다 ${want}학점을 채워요.` : `${want}학점을 채워요.`, MAJOR);
    }
  } else out.push({ id: "major", name: "전공 학점을 채우나", status: "ask", detail: t1 ? "학교 홈페이지에 과목표가 없는 트랙이 있어 확인하지 못했어요. 학과에 물어보세요." : "트랙을 고르면 확인할 수 있어요.", source: MAJOR });

  if (skipGeneral) {
    out.push({ id: "general", name: "교양필수를 모두 넣었나", status: "ask", detail: "구 교육과정(이전 학번) 이수·면제로 2024학번 이후 교필 자동 배치를 건너뛰었어요. 종합정보시스템 가사정표에서 본인 학번 기준 교필을 확인하세요.", source: GENERAL });
  } else {
    rule("general", "교양필수를 모두 넣었나", (rules.requiredGeneral as [string, string[]][]).filter(([, codes]) => !codes.some((c) => uniq.has(c))).map(([n]) => n), "교양필수 5개 영역이 모두 있어요.", GENERAL);
  }

  // 앱이 스스로 확인할 수 없는 것은 통과로 꾸미지 않고 따로 알린다
  const ask = (id: string, name: string, detail: string, source?: [string, string]) => out.push({ id, name, status: "ask", detail, source });
  const days = Math.floor((today - Date.parse(cat.updated)) / 86400_000);
  ask("fresh", "실제 시간표", days > 180 ? `교육과정 자료가 ${days}일 전(${cat.updated}) 것이에요. 바뀌었을 수 있으니 수강신청 전에 꼭 확인하세요.` : `${cat.updated}에 받은 교육과정 기준이에요. 그 학기에 실제로 열리는지는 수강신청 때 확인하세요.`, table);
  const photo = [t1, t2].filter((t) => t?.source === "image").map((t) => t!.name);
  if (photo.length) ask("image", "과목표 옮긴 방식", `${photo.join(", ")}은 학교가 그림으로 올린 표를 보고 옮겼어요. 과목 이름과 학기를 한 번 더 확인하세요.`, table);
  const loose = plan.filter((i) => !i.open && !i.code);
  if (loose.length) ask("custom", "직접 넣은 과목", `${names(loose.map((i) => i.title))}: 학교 표에 없어 개설 학기와 이수구분을 확인하지 못했어요.`);
  const blank = plan.filter((i) => i.open);
  if (blank.length) ask("open", "아직 고르지 않은 자리", `${blank.length}자리는 과목이 정해지지 않았어요. 선택필수교양 4개 영역은 과목을 고른 뒤 확인하세요.`, GENERAL);
  return out;
}

/** 자동으로 만든 결과를 적용해도 되는지 판단한다. 이수 기록을 건드렸거나 원래 없던 오류가 생겼으면 막는다 */
export function guard(cat: Catalog, before: Plan, after: Plan, o: { caps?: Record<string, number>; sameCourses?: boolean; skipGeneralReq?: boolean; skipMajorBasic?: boolean } = {}): { ok: boolean; rules: Rule[]; blocked: string[] } {
  const sign = (l: Item[]) => JSON.stringify(l.map((i) => [i.id, i.kind, i.code ?? "", i.title, i.credits, i.sem, i.grade ?? "", i.points ?? 0]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const kept = sign(before.items.filter((i) => i.done || i.kind !== "course")) === sign(after.items.filter((i) => i.done || i.kind !== "course"));
  const list: Rule[] = [{ id: "record", name: "이수 기록과 활동을 그대로 두었나", status: kept ? "pass" : "fail", detail: kept ? "이수한 과목, 성적, 비교과와 활동이 바뀌지 않았어요." : "이수 기록이 바뀌었어요.", hard: true }];
  if (o.sameCourses) {
    const ids = (l: Item[]) => l.map((i) => i.id + (i.code ?? "") + i.credits).sort().join();
    const same = ids(before.items) === ids(after.items);
    list.push({ id: "same", name: "담은 과목이 그대로인가", status: same ? "pass" : "fail", detail: same ? "빠지거나 늘어난 과목 없이 학기만 바뀌었어요." : "과목이 빠지거나 늘었어요.", hard: true });
  }
  const vOpts = { skipGeneralReq: o.skipGeneralReq, skipMajorBasic: o.skipMajorBasic };
  const old = new Set(verify(cat, before, {}, undefined, vOpts).filter((r) => r.status === "fail").map((r) => r.id));
  const now = verify(cat, after, o.caps, undefined, vOpts);
  const blocked = [...list, ...now].filter((r) => r.status === "fail" && r.hard && !(old.has(r.id) && r.id !== "cap")).map((r) => r.name);
  return { ok: !blocked.length, rules: [...list, ...now], blocked };
}
