import rules from "../data/rules.json" with { type: "json" };
import trackRules from "../data/track-rules.json" with { type: "json" };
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
  const all = r.items.filter((i) => i.kind === "course" || (i.kind === "system" && i.credits > 0)), plan = all.filter((i) => !i.done);
  const TIME: [string, string] | undefined = cat.timetable && ["학교 시간표 조회", cat.timetable.url];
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
      const manual = (z: string) => sum(valid.filter((i) => i.zone === z && (!ty || i.major === ty) && !fit(z === "t1" ? t1 : t2, i)));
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

  // 트랙제 규칙: 제1트랙은 입학한 모집단위 안에서 고른다
  const TRACK = trackRules.sources.track as [string, string], GUIDE = trackRules.sources.guide as [string, string];
  if (t1) {
    const unit = trackRules.units.find((u) => u.id === r.goals?.unit);
    if (unit) rule("unit", "제1트랙을 고를 수 있는 곳에서 골랐나", unit.first.includes(t1.id) ? [] : [`${unit.name} 입학생은 ${t1.name}을 제1트랙으로 바로 고를 수 없어요`], `${t1.name}은 ${unit.name}에서 고를 수 있어요.`, TRACK);
    else out.push({ id: "unit", name: "제1트랙을 고를 수 있는 곳에서 골랐나", status: "ask", detail: "제1트랙은 입학한 모집단위 안에서 골라야 해요. ‘진로·트랙 바꾸기’에서 입학한 곳을 고르면 확인해 드려요.", source: TRACK });
    const gate = new Map(Object.entries(trackRules.entry.tracks).filter(([t]) => t === r.track1 || t === r.track2).map(([, code]) => [code, cat.courses[code].name]));
    if (gate.size) {
      const ok = (c: string) => all.some((i) => i.done && i.code === c && (rules.grades as Record<string, number>)[i.grade ?? ""] >= (rules.grades as Record<string, number>)[trackRules.entry.grade]);
      const no = [...gate].filter(([c]) => !ok(c)).map(([, n]) => n);
      if (no.length) out.push({ id: "entry", name: "트랙에 들어갈 성적이 되나", status: "ask", detail: `${no.join(", ")} ${trackRules.entry.grade} 이상이 필요해요(${trackRules.entry.since}학번부터).`, source: GUIDE });
      else out.push({ id: "entry", name: "트랙에 들어갈 성적이 되나", status: "pass", detail: `${[...gate.values()].join(", ")} 성적이 ${trackRules.entry.grade} 이상이에요.`, source: GUIDE });
    }
    if (t2 && trackRules.limited.tracks.includes(t2.id)) out.push({ id: "limited", name: "제2트랙 선발", status: "ask", detail: `${t2.name}은 모집인원의 ${trackRules.limited.rate}% 안에서 따로 뽑아요. 학사공지에서 일정을 확인하세요.`, source: GUIDE });
  }

  // 앱이 스스로 확인할 수 없는 것은 통과로 꾸미지 않고 따로 알린다
  const ask = (id: string, name: string, detail: string, source?: [string, string]) => out.push({ id, name, status: "ask", detail, source });
  const days = Math.floor((today - Date.parse(cat.updated)) / 86400_000);
  ask("fresh", "실제 시간표", days > 180 ? `교육과정 자료가 ${days}일 전(${cat.updated}) 것이에요. 바뀌었을 수 있으니 수강신청 전에 꼭 확인하세요.` : `${cat.updated}에 받은 교육과정 기준이에요. 그 학기에 실제로 열리는지는 수강신청 때 확인하세요.`, table);
  const photo = [t1, t2].filter((t) => t?.source === "image").map((t) => t!.name);
  if (photo.length) ask("image", "과목표 옮긴 방식", `${photo.join(", ")}은 학교가 그림으로 올린 표를 보고 옮겼어요. 과목 이름과 학기를 한 번 더 확인하세요.`, table);
  const filled = [t1, t2].filter((t) => t?.source === "timetable").map((t) => t!.name);
  if (filled.length) ask("timetable", "과목표가 없는 트랙", `${filled.join(", ")}은 학교 홈페이지에 과목표가 없어 ${cat.timetable?.collected.slice(0, 4) ?? ""}년에 실제로 열린 과목으로 만들었어요. 권장 학기는 학과에 확인하세요.`, TIME);
  // 실제 시간표에서 열린 기록이 있는지 본다. 새로 생긴 과목일 수도 있어 틀렸다고 하지는 않는다
  if (cat.timetable) {
    const coded = plan.filter((i) => i.code && cat.courses[i.code]), never = coded.filter((i) => !cat.courses[i.code!].open?.length);
    if (never.length) ask("opened", "최근에 열린 적이 있나", `${names(never.map((i) => i.title))}: 최근 2년 시간표에 없어요. 새 교육과정 과목이거나 없어진 과목일 수 있으니 학과에 확인하세요.`, TIME);
    else if (coded.length) out.push({ id: "opened", name: "최근에 열린 적이 있나", status: "pass", detail: `계획한 과목 ${coded.length}개가 모두 최근 2년 시간표에 있어요.`, source: TIME });
  }
  // 선택필수교양: 자리를 모두 과목으로 채웠을 때만 판단한다
  const select = new Map(cat.general.filter((o) => o.type === "선필교").map((o) => [o.code, o.area]));
  const chosen = valid.filter((i) => i.code && select.has(i.code)), areas = new Set(chosen.map((i) => select.get(i.code!) ?? i.area).filter(Boolean));
  if (sum(chosen) >= rules.general.선필교) {
    if (areas.size >= rules.areasNeeded) out.push({ id: "areas", name: `선택필수교양 ${rules.areasNeeded}개 영역을 듣나`, status: "pass", detail: `${[...areas].join(", ")} 영역이 있어요.`, source: GENERAL });
    else ask("areas", `선택필수교양 ${rules.areasNeeded}개 영역을 듣나`, `지금은 ${[...areas].join(", ") || "확인된 영역이 없고"} ${areas.size}개 영역이에요. ${rules.areasNeeded}개 영역 이상이 필요해요.`, GENERAL);
  }
  const loose = plan.filter((i) => !i.open && !i.code);
  if (loose.length) ask("custom", "직접 넣은 과목", `${names(loose.map((i) => i.title))}: 학교 표에 없어 개설 학기와 이수구분을 확인하지 못했어요.`);
  const blank = plan.filter((i) => i.open);
  if (blank.length) ask("open", "아직 고르지 않은 자리", `${blank.length}자리는 과목이 정해지지 않았어요. 선택필수교양 4개 영역은 과목을 고르면 자동으로 확인해요.`, GENERAL);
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

/** 비교과 계획도 activity.ts의 계산을 가져다 쓰지 않고 학교 자료와 규정만 보고 다시 센다 */
type RawActivity = { name: string; points?: number; terms?: number[]; again?: boolean };
export function guardActivities(raw: { source: string; extras: RawActivity[]; portal: { url: string; checked: string } }, before: Item[], after: Item[], now: string): { ok: boolean; rules: Rule[]; blocked: string[] } {
  const POINT: [string, string] = ["비교과 포인트 안내", raw.source], PORTAL: [string, string] = ["스마트자기관리시스템", raw.portal.url];
  const out: Rule[] = [];
  const rule = (id: string, name: string, bad: string[], good: string, source?: [string, string], hard = true) => out.push({ id, name, status: bad.length ? "fail" : "pass", detail: bad.length ? names(bad) : good, source, hard });
  const old = new Map(before.map((i) => [i.id, JSON.stringify(i)])), added = after.filter((i) => !old.has(i.id));
  const table = new Map(raw.extras.map((e) => [e.name, e])), bare = (s: string) => s.replace(/\s*\(.*?\)/g, "").replace(/\s/g, "");
  rule("record", "담아 둔 항목을 그대로 두었나", before.filter((i) => { const a = after.find((x) => x.id === i.id); return !a || JSON.stringify(a) !== old.get(i.id); }).map((i) => i.title), "과목, 성적, 이미 담은 활동이 바뀌지 않았어요.");
  rule("actExist", "학교 목록에 있는 활동과 포인트인가", added.filter((i) => i.kind !== "extra" || !table.get(i.title)?.points || table.get(i.title)!.points !== i.points).map((i) => i.title), `새로 넣은 ${added.length}개의 포인트가 학교 자료와 같아요.`, PORTAL);
  rule("actTerm", "열리는 학기에 넣었나", added.filter((i) => !table.get(i.title)?.terms?.includes(Number(i.sem.split("-")[1])) || i.sem < now).map((i) => `${i.title}(${i.sem})`), "지난 회차가 열렸던 학기에 맞춰 넣었어요. 여름방학은 1학기, 겨울방학은 2학기예요.", PORTAL);
  const pts = (l: Item[], s: string) => l.reduce((n, i) => n + (i.sem === s ? i.points ?? 0 : 0), 0);
  rule("actCap", `한 학기 ${rules.pointsPerSem}pt를 넘지 않나`, SEMS.filter((s) => added.some((i) => i.sem === s) && pts(after, s) > rules.pointsPerSem).map((s) => `${s} ${pts(after, s)}pt`), "새로 넣은 학기가 모두 인정 한도 안에 있어요.", POINT);
  rule("actDup", "같은 활동을 되풀이하지 않나", added.filter((i) => { const same = after.filter((x) => x.kind === "extra" && bare(x.title) === bare(i.title)); return same.length > 1 && (!table.get(i.title)?.again || new Set(same.map((x) => x.sem)).size < same.length); }).map((i) => i.title), "같은 내용은 한 번만 넣었어요. 상담과 학습법 컨설팅은 여러 번 인정돼요.", POINT);
  const total = SEMS.reduce((n, s) => n + Math.min(rules.pointsPerSem, pts(after, s)), 0);
  rule("actTotal", `졸업 ${rules.points}pt를 채우나`, total < rules.points ? [`${rules.points - total}pt가 모자라요`] : [], `모두 ${total}pt예요.`, POINT, false);
  out.push({ id: "actFresh", name: "다음 회차의 포인트와 일정", status: "ask", detail: `${raw.portal.checked}에 확인한 최근 회차 기준이에요. 포인트, 신청 기간, 대상이 바뀔 수 있으니 신청 전에 확인하세요.`, source: PORTAL });
  const blocked = out.filter((r) => r.status === "fail" && r.hard).map((r) => r.name);
  return { ok: !blocked.length, rules: out, blocked };
}

/** 학점 배분 제안도 allocate.ts의 계산을 가져다 쓰지 않고 원자료로 다시 센다 */
export function guardAllocation(cat: Catalog, r: Plan, from: Record<string, "t1" | "t2">, to: Record<string, "t1" | "t2">): { ok: boolean; rules: Rule[]; blocked: string[]; left: { before: number; after: number } } {
  const SWAP = trackRules.sources.swap as [string, string], CSE = trackRules.sources.cse as [string, string];
  const type = (t: string, code?: string) => cat.tracks.find((x) => x.id === t)?.courses.find((o) => o.code === code)?.type;
  const out: Rule[] = [], ids = Object.keys(to), item = (id: string) => r.items.find((i) => i.id === id);
  const rule = (id: string, name: string, bad: string[], good: string, source?: [string, string]) => out.push({ id, name, status: bad.length ? "fail" : "pass", detail: bad.length ? names(bad) : good, source, hard: true });
  const title = (id: string) => item(id)?.title ?? id;
  rule("swapBoth", "두 트랙이 모두 인정하는 과목인가", ids.filter((id) => !type(r.track1, item(id)?.code) || !type(r.track2, item(id)?.code)).map(title), "옮기는 과목이 모두 두 트랙의 전공 과목이에요.", SWAP);
  rule("swapGraded", "성적이 나온 과목인가", ids.filter((id) => !item(id)?.done || !item(id)?.grade || item(id)?.grade === "F").map(title), "성적이 나온 과목만 있어요. 지금 듣는 과목은 넣지 않았어요.", SWAP);
  const codes = ids.map((id) => item(id)?.code);
  rule("swapOnce", "한 과목을 한 번만 세나", codes.filter((c, k) => codes.indexOf(c) !== k).map((c) => cat.courses[c!]?.name ?? ""), "같은 과목을 두 트랙에 겹쳐 세지 않았어요.", SWAP);
  const same = trackRules.sameBasic.some((p) => p.includes(r.track1) && p.includes(r.track2));
  const left = (at: Record<string, "t1" | "t2">) => {
    const sum = { t1: { b: 0, m: 0, all: 0 }, t2: { b: 0, m: 0, all: 0 } }, seen = new Set<string>();
    for (const i of [...r.items].reverse().sort((a, b) => b.sem.localeCompare(a.sem))) {
      if (i.kind !== "course" || !i.done || i.grade === "F" || (i.code && seen.has(i.code))) continue;
      if (i.code) seen.add(i.code);
      const a = type(r.track1, i.code), b = type(r.track2, i.code), side = at[i.id] ?? (a && b ? (i.zone === "t2" ? "t2" : "t1") : a ? "t1" : b ? "t2" : i.zone === "t1" || i.zone === "t2" ? i.zone : undefined);
      if (!side) continue;
      const ty = side === "t1" ? a : b;
      if (ty === "전기") sum[side].b += i.credits; else if (ty === "전필") sum[side].m += i.credits;
      sum[side].all += i.credits;
    }
    const n = rules.track, goal = n.전기 + n.전필 + n.전선, basic = (k: "t1" | "t2") => (same ? (k === "t1" && !sum.t1.b && !sum.t2.b ? n.전기 : 0) : Math.max(0, n.전기 - sum[k].b));
    return (["t1", "t2"] as const).reduce((x, k) => x + Math.max(goal - sum[k].all, basic(k) + Math.max(0, n.전필 - sum[k].m), 0), 0);
  };
  const before = left(from), after = left(to);
  rule("swapLess", "남은 전공 학점이 늘지 않나", after > before ? [`${after - before}학점이 늘어요`] : [], before === after ? `옮기기 전과 같은 ${after}학점이에요.` : `${before}학점에서 ${after}학점으로 줄어요.`, SWAP);
  if (same) out.push({ id: "swapBasic", name: "전공기초가 같은 조합인가", status: "pass", detail: "전공기초가 3학점과 0학점으로 나와도 정상인 조합이에요.", source: CSE });
  out.push({ id: "swapAsk", name: "신청 기간과 실제 인정 여부", status: "ask", detail: "매 학기 정해진 기간에만 신청할 수 있고 휴학 중에는 할 수 없어요. 과목마다 실제로 바꿀 수 있는지는 종합정보시스템 성적조회(누적)에서 하늘색으로 표시되는지 확인하세요.", source: SWAP });
  const blocked = out.filter((x) => x.status === "fail").map((x) => x.name);
  return { ok: !blocked.length, rules: out, blocked, left: { before, after } };
}
