import rules from "../data/rules.json" with { type: "json" };
import { SEMS, credited, semName, type Catalog, type CourseType, type Item, type Offer, type Roadmap, type Track, type Zone } from "./types.ts";

import trackRules from "../data/track-rules.json" with { type: "json" };

export { rules };
const basicShared = (a: string, b: string) => trackRules.sameBasic.some((p) => p.includes(a) && p.includes(b));
export const GRADES = rules.grades as Record<string, number>;
const MAJOR: CourseType[] = ["전기", "전필", "전선"];
const GENERAL: CourseType[] = ["교필", "선필교", "일교"];

export class Index {
  catalog: Catalog;
  tracks: Map<string, Track>;
  general: Map<string, Offer>;
  private offers = new Map<string, Map<string, Offer>>();
  private anySlots = new Map<string, Set<string>>();
  constructor(catalog: Catalog) {
    this.catalog = catalog;
    this.tracks = new Map(catalog.tracks.map((t) => [t.id, t]));
    this.general = new Map(catalog.general.map((o) => [o.code, o]));
    for (const t of catalog.tracks) {
      this.offers.set(t.id, new Map(t.courses.map((o) => [o.code, o])));
      for (const o of t.courses) this.note(o);
    }
    for (const o of catalog.general) this.note(o);
  }
  private note(o: Offer) {
    const s = this.anySlots.get(o.code) ?? new Set<string>();
    o.slots.forEach((x) => s.add(x));
    this.anySlots.set(o.code, s);
  }
  offer(track: string, code?: string) { return code ? this.offers.get(track)?.get(code) : undefined; }
  /** 선택필수교양 영역. 학교 시간표에서 확인된 값이 먼저고, 없으면 학생이 고른 값 */
  area(i: Pick<Item, "code" | "area">) { return (i.code && this.general.get(i.code)?.area) || i.area; }
  /** 최근 2년 시간표에 한 번도 없던 과목인지. 시간표를 모르면 false */
  unseen(code?: string) { return !!code && !!this.catalog.timetable && !!this.course(code) && !this.course(code).open?.length; }
  course(code: string) { return this.catalog.courses[code]; }
  /** 이 과목이 열리는 학기(1 또는 2). 모르면 빈 배열 */
  terms(code?: string) { return code ? [...new Set([...(this.anySlots.get(code) ?? [])].map((s) => s[2]))].sort() : []; }
  slots(code?: string) { return code ? [...(this.anySlots.get(code) ?? [])].sort() : []; }
  isOpen(code: string | undefined, sem: string) { const t = this.terms(code); return !t.length || t.includes(sem[2]); }
}

export interface Bucket { need: number; done: number; plan: number }
export interface ZoneSum extends Bucket { parts: Partial<Record<CourseType, Bucket>> }
export interface Summary {
  deep: boolean;
  zones: Record<Zone, ZoneSum>;
  zoneOf: Map<string, { zone: Zone; type?: CourseType }>;
  total: Bucket;
  points: Bucket;
  sems: Record<string, { credits: number; done: number; points: number; donePoints: number }>;
  gpa: number | null;
  gradedCredits: number;
}

export const isDept = (t?: Track) => !!t && !t.name.endsWith("트랙");
/** 제2트랙 없이 학과·전공 하나를 깊게 이수하는 심화전공인지 */
export const isDeep = (ix: Index, r: Pick<Roadmap, "track1" | "track2">) => !r.track2 && isDept(ix.tracks.get(r.track1));

export function majorNeed(ix: Index, r: Pick<Roadmap, "track1" | "track2">): Record<string, number> {
  if (!isDeep(ix, r)) return rules.track;
  return ix.tracks.get(r.track1)!.college === "CRE" ? rules.deep.CRE : rules.deep.default;
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
export const trunc2 = (n: number) => Math.floor(n * 100 + 1e-7) / 100;
const semOrder = (s: string) => { const i = SEMS.indexOf(s); return i < 0 ? 99 : i; };

export function summarize(ix: Index, r: Pick<Roadmap, "track1" | "track2" | "items">): Summary {
  const deep = isDeep(ix, r);
  const need = majorNeed(ix, r);
  const bucket = (n: number): Bucket => ({ need: n, done: 0, plan: 0 });
  const zone = (parts: Record<string, number>, total = sum(parts)): ZoneSum => ({ ...bucket(total), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, bucket(v)])) });
  const majorTotal = deep ? sum(need) : sum(need) * 2;
  const zones: Record<Zone, ZoneSum> = {
    t1: zone(need),
    t2: deep ? zone({}, 0) : zone(rules.track),
    gen: zone(rules.general),
    free: zone({}, rules.total - majorTotal - sum(rules.general)),
  };
  const zoneOf: Summary["zoneOf"] = new Map();
  const sems: Summary["sems"] = Object.fromEntries(SEMS.map((s) => [s, { credits: 0, done: 0, points: 0, donePoints: 0 }]));
  const courses = r.items.filter(credited);
  let gp = 0, gc = 0;

  // 같은 과목을 다시 들으면 학점은 한 번만 인정한다(마지막에 이수한 것 우선)
  const winner = new Map<string, Item>();
  for (const i of [...courses].sort((a, b) => semOrder(a.sem) - semOrder(b.sem))) {
    if (!i.code) continue;
    const w = winner.get(i.code);
    if (!w || (i.done && i.grade !== "F") || !w.done || w.grade === "F") winner.set(i.code, i);
  }
  const counts = (i: Item) => i.grade !== "F" && (!i.code || winner.get(i.code) === i);

  const put = (i: Item, z: Zone, type?: CourseType) => {
    const b = zones[z];
    let rest = i.credits;
    const k = i.done ? "done" : "plan";
    const room = Math.max(0, b.need - b.done - b.plan);
    const fit = z === "free" ? rest : Math.min(rest, room);
    if (type && b.parts[type]) b.parts[type]![k] += i.credits;
    b[k] += fit;
    rest -= fit;
    if (rest > 0) zones.free[k] += rest;
    zoneOf.set(i.id, { zone: fit === 0 && z !== "free" ? "free" : z, type });
  };

  const both: { i: Item; a: Offer; b: Offer }[] = [];
  const order = [...courses].sort((a, b) => Number(!!b.done) - Number(!!a.done) || semOrder(a.sem) - semOrder(b.sem));
  for (const i of order) {
    if (sems[i.sem]) { sems[i.sem].credits += i.credits; if (i.done) sems[i.sem].done += i.credits; }
    if (i.done && i.grade && i.grade in GRADES && (!i.code || winner.get(i.code) === i)) { gp += GRADES[i.grade] * i.credits; gc += i.credits; }
    if (!counts(i)) { zoneOf.set(i.id, { zone: i.zone ?? "free" }); continue; }
    const a = ix.offer(r.track1, i.code);
    const b = deep ? undefined : ix.offer(r.track2, i.code);
    const g = i.code ? ix.general.get(i.code) : undefined;
    if (i.zone) {
      const type = i.zone === "t1" ? a?.type ?? i.major ?? "전선" : i.zone === "t2" ? b?.type ?? i.major ?? "전선" : i.zone === "gen" ? g?.type ?? "선필교" : undefined;
      put(i, i.zone, type);
    } else if (a && b) both.push({ i, a, b });
    else if (a) put(i, "t1", a.type);
    else if (b) put(i, "t2", b.type);
    else if (g) put(i, "gen", g.type);
    else put(i, "free");
  }
  // 두 트랙에 모두 있는 과목은 한쪽에만 센다. 필수인 쪽을 먼저, 아니면 더 모자란 쪽에 넣는다
  const rank = (t: CourseType) => (t === "전선" ? 0 : 1);
  // 양쪽 모두 필수인 과목은 필수 학점이 더 모자란 쪽에 넣는다. 전공선택보다 먼저 정해야 나머지로 균형을 맞출 수 있다
  const turn = (x: { a: Offer; b: Offer }) => (rank(x.a.type) !== rank(x.b.type) ? 0 : rank(x.a.type) ? 1 : 2);
  const lack = (z: Zone, t: CourseType) => { const p = zones[z].parts[t]; return p ? p.need - p.done - p.plan : 0; };
  both.sort((x, y) => turn(x) - turn(y));
  for (const { i, a, b } of both) {
    const left = (z: Zone) => zones[z].need - zones[z].done - zones[z].plan;
    const gap = rank(a.type) && rank(b.type) ? Math.max(0, lack("t1", a.type)) - Math.max(0, lack("t2", b.type)) : 0;
    let first = rank(a.type) !== rank(b.type) ? rank(a.type) > rank(b.type) : gap ? gap > 0 : left("t1") >= left("t2");
    if (left(first ? "t1" : "t2") <= 0 && left(first ? "t2" : "t1") > 0) first = !first;
    put(i, first ? "t1" : "t2", first ? a.type : b.type);
  }

  let pDone = 0, pPlan = 0;
  for (const i of r.items) if (i.points && sems[i.sem]) { sems[i.sem].points += i.points; if (i.done) sems[i.sem].donePoints += i.points; }
  for (const s of SEMS) {
    const d = Math.min(rules.pointsPerSem, sems[s].donePoints);
    pDone += d;
    pPlan += Math.min(rules.pointsPerSem, sems[s].points) - d;
  }
  const total = bucket(rules.total);
  for (const z of Object.values(zones)) { total.done += z.done; total.plan += z.plan; }
  return { deep, zones, zoneOf, total, points: { need: rules.points, done: pDone, plan: pPlan }, sems, gpa: gc ? trunc2(gp / gc) : null, gradedCredits: gc };
}

export interface Fix { label: string; move: { id: string; sem: string }[] }
export interface Check { id: string; level: "error" | "warn" | "info"; text: string; sem?: string; items?: string[]; fix?: Fix; codes?: string[]; done?: string[] }

const STEP = /^(.*?)\s*(Ⅰ|Ⅱ|Ⅲ|1|2|3|\(1\)|\(2\))$/;
const STEPS: Record<string, number> = { "Ⅰ": 1, "Ⅱ": 2, "Ⅲ": 3, "1": 1, "2": 2, "3": 3, "(1)": 1, "(2)": 2 };
export function step(name: string): [string, number] | null {
  const m = STEP.exec(name.trim());
  return m && m[1] && !m[1].startsWith("영어커뮤니케이션") ? [m[1], STEPS[m[2]]] : null;
}
export function nextOpen(ix: Index, code: string | undefined, after: string): string | null {
  return SEMS.slice(SEMS.indexOf(after) + 1).find((s) => ix.isOpen(code, s)) ?? null;
}
const eul = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "을" : "를"; };

export function check(ix: Index, r: Roadmap, now: string, s = summarize(ix, r)): Check[] {
  const out: Check[] = [];
  const courses = r.items.filter((i) => i.kind === "course");
  const nowIx = SEMS.indexOf(now);

  const late = courses.filter((i) => !i.done && SEMS.indexOf(i.sem) >= 0 && SEMS.indexOf(i.sem) < nowIx);
  if (late.length) {
    const move = late.map((i) => ({ id: i.id, sem: SEMS.slice(nowIx).find((x) => ix.isOpen(i.code, x)) })).filter((m): m is { id: string; sem: string } => !!m.sem);
    out.push({ id: "late", level: "warn", text: `지난 학기에 이수 표시가 없는 과목이 ${late.length}개 있어요. 들었다면 이수로 표시하고, 아니면 다음 학기로 보내세요.`, items: late.map((i) => i.id), done: late.filter((i) => !i.open).map((i) => i.id), fix: move.length ? { label: "열리는 학기로 보내기", move } : undefined });
  }
  for (const sem of SEMS) {
    const c = s.sems[sem];
    if (c.credits > rules.creditsPerSem && c.done < c.credits) out.push({ id: "over" + sem, level: "error", sem, text: `${semName(sem)} ${c.credits}학점: 한 학기 ${rules.creditsPerSem}학점을 넘었어요.` });
    if (c.points > rules.pointsPerSem) out.push({ id: "pt" + sem, level: "warn", sem, text: `${semName(sem)} 비교과 ${c.points}pt 중 ${rules.pointsPerSem}pt까지만 인정돼요.` });
  }
  for (const i of courses) {
    if (i.done || !i.sem || ix.isOpen(i.code, i.sem)) continue;
    const from = Math.max(nowIx - 1, SEMS.indexOf(i.sem) - 2);
    const to = SEMS.slice(from + 1).find((x) => ix.isOpen(i.code, x));
    out.push({ id: "term" + i.id, level: "error", sem: i.sem, items: [i.id], text: `${i.title}: ${ix.terms(i.code).join("·")}학기에만 열려요.`, fix: to ? { label: `${semName(to)}로 옮기기`, move: [{ id: i.id, sem: to }] } : undefined });
  }
  const steps = courses.map((i) => ({ i, st: step(i.title) })).filter((x) => x.st);
  for (const a of steps) for (const b of steps) {
    if (a.st![0] === b.st![0] && b.st![1] === a.st![1] + 1 && !b.i.done && SEMS.indexOf(b.i.sem) <= SEMS.indexOf(a.i.sem))
      out.push({ id: `step${a.i.id}${b.i.id}`, level: "warn", sem: b.i.sem, items: [a.i.id, b.i.id], text: `${b.i.title}보다 ${a.i.title}${eul(a.i.title)} 먼저 듣는 순서가 맞아요.` });
  }
  const seen = new Map<string, Item>();
  for (const i of courses) {
    if (!i.code) continue;
    const p = seen.get(i.code);
    if (p && !(p.done || i.done)) out.push({ id: "dup" + i.id, level: "warn", items: [p.id, i.id], text: `${i.title}${josa(i.title)} 두 번 들어 있어요. 학점은 한 번만 인정돼요.` });
    seen.set(i.code, i);
  }
  const skipBasic = r.goals?.skipMajorBasic === "1";
  const skipGeneral = r.goals?.skipGeneralReq === "1";
  const have = new Set(courses.filter((i) => i.grade !== "F").map((i) => i.code));
  for (const z of ["t1", "t2"] as const) {
    const t = ix.tracks.get(z === "t1" ? r.track1 : r.track2);
    if (!t) continue;
    if (t.source === "none") { out.push({ id: "none" + z, level: "info", text: `${t.name}은 학교 홈페이지에 과목표가 올라와 있지 않아요. 과목을 직접 추가해 주세요.` }); continue; }
    for (const ty of ["전기", "전필"] as const) {
      const b = s.zones[z].parts[ty]!;
      const short = b.need - b.done - b.plan;
      if (short <= 0) continue;
      if (ty === "전기" && skipBasic) {
        out.push({ id: z + ty, level: "info", text: `${t.name} 전공기초: 구 교육과정 이수·면제로 자동 검사에서 뺐어요. 가사정표에서 확인하세요.` });
        continue;
      }
      const kind = ty === "전기" ? "전공기초" : "전공필수";
      const codes = t.courses.filter((o) => o.type === ty && !have.has(o.code)).map((o) => o.code);
      if (codes.length) out.push({ id: z + ty, level: "error", text: `${t.name} ${kind} ${short}학점이 모자라요.`, codes });
      // 목록에 있는 과목을 모두 담아도 모자라는 경우: 두 트랙의 기초가 같은 과목이거나 학교 표에 과목이 덜 올라온 트랙
      else out.push({ id: z + ty, level: "info", text: ty === "전기" && basicShared(r.track1, r.track2) ? `${t.name}은 다른 트랙과 전공기초가 같아 0학점이어도 정상이에요. 전공 합계 78학점은 그대로 채워야 해요.` : `${t.name} ${kind} 과목을 모두 담았지만 ${short}학점이 비어요. ${t.courses.some((o) => o.type === ty && s.zoneOf.size && r.items.some((i) => i.code === o.code && s.zoneOf.get(i.id)?.zone !== z)) ? "다른 트랙과 같은 과목이라 한 번만 세었어요." : "학교 과목표에 올라온 과목이 적어요."} 대체 과목은 학과에 확인하세요.` });
    }
  }
  if (!r.track2 && !s.deep) out.push({ id: "t2", level: "info", text: "제2트랙을 아직 고르지 않았어요. 트랙 찾기에서 조합을 비교해 보세요." });
  if (skipGeneral) {
    out.push({ id: "gen-skip", level: "info", text: "2024학번 이후 교양필수: 구 교육과정 이수·면제로 자동 검사에서 뺐어요. 가사정표에서 확인하세요." });
  } else {
    for (const [name, codes] of rules.requiredGeneral as [string, string[]][])
      if (!codes.some((c) => have.has(c))) out.push({ id: "gen" + name, level: "warn", text: `교양필수 '${name}'${josa(name)} 빠졌어요.`, codes });
  }
  const areas = new Set(courses.filter((i) => i.grade !== "F").map((i) => ix.area(i)).filter(Boolean));
  const sel = courses.filter((i) => s.zoneOf.get(i.id)?.type === "선필교" && !i.open);
  if (sel.length >= 4 && areas.size < rules.areasNeeded) out.push({ id: "area", level: "info", text: `선택필수교양은 5개 영역 중 4개 영역 이상을 들어야 해요. 지금 표시된 영역은 ${areas.size}개예요.`, items: sel.map((i) => i.id) });
  const left = s.total.need - s.total.done - s.total.plan;
  if (left > 0) out.push({ id: "total", level: "warn", text: `졸업 130학점까지 ${left}학점을 더 담아야 해요.${SEMS.slice(nowIx).every((x) => s.sems[x].credits >= rules.creditsPerSem - 1) ? " 남은 학기가 거의 찼으니 계절학기도 생각해 보세요." : ""}` });
  const pLeft = s.points.need - s.points.done - s.points.plan;
  if (pLeft > 0) out.push({ id: "points", level: "info", text: `비교과 800pt까지 ${pLeft}pt를 더 계획해야 해요.` });
  if (s.gpa !== null && s.gpa < rules.gpa) out.push({ id: "gpa", level: "error", text: `평점 ${s.gpa.toFixed(2)}: 졸업하려면 2.0 이상이어야 해요.` });
  const w = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => w[a.level] - w[b.level]);
}
export function josa(w: string) { const c = w.replace(/[)\]]+$/, "").charCodeAt(w.replace(/[)\]]+$/, "").length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "이" : "가"; }
export { MAJOR, GENERAL };

/** 제도로 받을 학점만큼 필요 없어지는 자유선택 빈자리. 같은 학기의 자리를 먼저, 그다음은 뒤 학기의 자리를 고른다 */
export function spareSlots(items: Item[], sem: string, credits: number): Item[] {
  let left = credits;
  return items.filter((i) => i.open && !i.done && i.zone === "free" && i.sem >= sem).sort((a, b) => Number(b.sem === sem) - Number(a.sem === sem) || b.sem.localeCompare(a.sem)).filter((i) => i.credits <= left && (left -= i.credits, true));
}
