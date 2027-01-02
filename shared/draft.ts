import { Index, isDeep, majorNeed, rules, step, summarize } from "./plan.ts";
import { SEMS, credited, type CourseType, type Item, type Offer, type Roadmap, type Track } from "./types.ts";

export type CreditFocus = "major" | "general" | "md" | "balance";
export interface DraftInput { track1: string; track2: string; career: string; now: string; path1?: string; path2?: string; keep?: Item[]; focus?: CreditFocus; areas?: string[]; skipGeneralReq?: boolean; skipMajorBasic?: boolean }
let seq = 0;
export const newId = () => (globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Date.now().toString(36)) + (seq++).toString(36);

/** 한 트랙에서 들을 과목을 고른다: 전공기초 → 전공필수 → 진로 핵심 모듈 → 보완 모듈 → 나머지 */
export function pickCourses(ix: Index, t: Track, need: Record<string, number>, career: string, pathName: string | undefined, taken: Set<string>, skipBasic = false, old: Item[] = []): Offer[] {
  const path = t.paths.find((p) => p.career === pathName);
  const inMods = (ids: string[]) => new Set(t.modules.filter((m) => ids.includes(m.id)).flatMap((m) => m.courses));
  const core = inMods(path?.core ?? []), plus = inMods(path?.plus ?? []);
  const words = career.split(/[\s,·/()]+/).filter((w) => w.length >= 2);
  const total = Object.values(need).reduce((a, b) => a + b, 0);
  const cr = (o: Offer) => ix.course(o.code).credits;
  const picked: Offer[] = [];
  const has = new Set<string>();
  let sum = 0;
  const got: Record<string, number> = { 전기: 0, 전필: 0, 전선: 0 };
  for (const o of t.courses) if (taken.has(o.code)) { has.add(o.code); sum += cr(o); got[o.type] += cr(o); }
  // 과목표에서 사라진 옛 전공 과목도 이미 들은 학점으로 센다
  for (const i of old) { sum += i.credits; got[i.major ?? "전선"] += i.credits; }
  // 겹치는 과목을 이미 들어 합계가 찼어도, 모자란 필수(must)는 담는다. 겹치는 과목은 다른 트랙으로 셀 수 있다
  const add = (o: Offer, must = false) => {
    if (has.has(o.code) || (!must && sum + cr(o) > total)) return;
    if (skipBasic && o.type === "전기") return;
    // 필수 학점 몫을 남겨 둔다
    const reserve = (["전기", "전필"] as CourseType[]).reduce((a, ty) => a + (skipBasic && ty === "전기" ? 0 : Math.max(0, need[ty] - got[ty] - (o.type === ty ? cr(o) : 0))), 0);
    if (!must && sum + cr(o) + reserve > total) return;
    picked.push(o); has.add(o.code); sum += cr(o); got[o.type] += cr(o);
  };
  // 교직 이수자용·장기현장실습(IPP) 참여자용 과목은 해당하는 학생만 듣는 과목이라 초안에서는 맨 뒤로 보낸다
  const special = (o: Offer) => /교재연구|교육론|논리 및 논술|논리 논술|\(IPP\)|교직/.test(ix.course(o.code).name) && !core.has(o.code);
  // 최근 2년 동안 열린 기록이 없는 전공선택은 없어졌을 수 있어 되도록 고르지 않는다. 필수는 새 교육과정일 수 있어 그대로 둔다
  const score = (o: Offer) => (special(o) ? -5 : 0) - (o.type === "전선" && ix.unseen(o.code) ? 6 : 0) + (core.has(o.code) ? 4 : 0) + (plus.has(o.code) ? 2 : 0) + (words.some((w) => ix.course(o.code).name.includes(w)) ? 1 : 0);
  const byScore = (a: Offer, b: Offer) => score(b) - score(a) || a.slots[0].localeCompare(b.slots[0]);
  const of = (ty: CourseType) => t.courses.filter((o) => o.type === ty).sort(byScore);
  for (const o of of("전기")) if (got.전기 < need.전기) add(o, true);
  for (const o of of("전필")) if (got.전필 < need.전필) add(o, true);
  for (const o of t.courses.filter((o) => core.has(o.code)).sort(byScore)) add(o);
  for (const o of t.courses.filter((o) => plus.has(o.code)).sort(byScore)) add(o);
  for (const o of of("전필")) if (!special(o)) add(o);
  // 남은 전공선택은 권장 학기가 덜 찬 쪽부터 골라 한 학기에 몰리지 않게 한다
  const load: Record<string, number> = {};
  for (const o of picked) load[o.slots[0]] = (load[o.slots[0]] ?? 0) + 1;
  const rest = of("전선").filter((o) => o.slots[0][0] !== "1");
  while (sum < total && rest.length) {
    rest.sort((a, b) => score(b) - score(a) || (load[a.slots[0]] ?? 0) - (load[b.slots[0]] ?? 0));
    const o = rest.shift()!;
    const before = sum;
    add(o);
    if (sum > before) load[o.slots[0]] = (load[o.slots[0]] ?? 0) + 1;
  }
  for (const o of of("전선")) add(o);
  return picked;
}

/** 이수한 항목은 그대로 두고, 지금 학기부터 4학년 2학기까지 졸업요건에 맞춘 초안을 만든다 */
export function draft(ix: Index, d: DraftInput): Item[] {
  const items: Item[] = (d.keep ?? []).filter((i) => i.done || i.kind !== "course").map((i) => ({ ...i }));
  const start = Math.max(0, SEMS.indexOf(d.now));
  const sems = SEMS.slice(start);
  const load: Record<string, number> = Object.fromEntries(SEMS.map((s) => [s, 0]));
  for (const i of items) if (credited(i) && i.sem in load) load[i.sem] += i.credits;
  const taken = new Set(items.filter((i) => i.kind === "course" && i.code && i.grade !== "F").map((i) => i.code!));
  const doneTotal = summarize(ix, { track1: d.track1, track2: d.track2, items }).total.done;
  const target = Math.min(rules.creditsPerSem, Math.max(16, Math.ceil((rules.total - doneTotal) / sems.length)));
  const at = new Map<string, number>();
  for (const i of items) { const s = step(i.title); if (s) at.set(s.join("|"), SEMS.indexOf(i.sem)); }

  const place = (code: string, slots: string[], cap: number) => {
    const { name, credits } = ix.course(code);
    const st = step(name);
    const min = st ? at.get(`${st[0]}|${st[1] - 1}`) ?? -1 : -1;
    const max = st ? at.get(`${st[0]}|${st[1] + 1}`) ?? 99 : 99;
    const ok = (s: string) => load[s] + credits <= cap && SEMS.indexOf(s) > min && SEMS.indexOf(s) < max;
    const terms = new Set(slots.map((s) => s[2]));
    const first = slots[0][0];
    const pool = [
      ...slots.filter((s) => sems.includes(s)).sort((a, b) => load[a] - load[b]),
      ...sems.filter((s) => terms.has(s[2]) && s[0] >= first),
    ];
    const s = pool.find(ok);
    if (!s) return false;
    load[s] += credits;
    if (st) at.set(st.join("|"), SEMS.indexOf(s));
    taken.add(code);
    items.push({ id: newId(), kind: "course", sem: s, title: name, credits, code });
    return true;
  };
  const queue: { code: string; slots: string[] }[] = [];
  if (!d.skipGeneralReq) {
    for (const [, codes] of rules.requiredGeneral as [string, string[]][]) {
      const code = codes[0];
      if (!codes.some((c) => taken.has(c)) && ix.general.has(code)) queue.push({ code, slots: ix.general.get(code)!.slots });
    }
  }
  const majors: { code: string; slots: string[]; must: boolean }[] = [];
  const all = new Set(taken);
  const pairs: [string, string | undefined][] = [[d.track1, d.path1], ...(d.track2 ? [[d.track2, d.path2] as [string, string | undefined]] : [])];
  for (const [id, path] of pairs) {
    const t = ix.tracks.get(id);
    if (!t) continue;
    // 두 트랙에 모두 있는 과목은 한 번만 인정되므로, 앞 트랙이 가져갔거나 이미 들은 과목은 뒤 트랙에서 빼고 고른다
    const own = { ...t, courses: t.courses.filter((o) => !all.has(o.code) || (taken.has(o.code) && (id === d.track1 || !ix.offer(d.track1, o.code)))) };
    const got = pickCourses(ix, own, isDeep(ix, d) ? majorNeed(ix, d) : rules.track, d.career, path, id === d.track1 ? taken : new Set([...taken].filter((c) => !ix.offer(d.track1, c))), !!d.skipMajorBasic, items.filter((i) => i.done && i.grade !== "F" && i.kind === "course" && i.zone === (id === d.track1 ? "t1" : "t2") && !ix.offer(id, i.code)));
    got.forEach((o) => { all.add(o.code); majors.push({ code: o.code, slots: o.slots, must: o.type !== "전선" }); });
  }
  const stepOf = (c: string) => step(ix.course(c).name)?.[1] ?? 0;
  // 중간 학기부터 짤 때는 남은 자리가 적어, 필수 과목의 자리를 전공선택보다 먼저 잡는다
  const first = (m: { must: boolean }) => (start && m.must ? 0 : 1);
  queue.push(...majors.map((m, i) => ({ m, i })).sort((a, b) => first(a.m) - first(b.m) || a.m.slots[0].localeCompare(b.m.slots[0]) || stepOf(a.m.code) - stepOf(b.m.code) || a.i - b.i).map((x) => x.m));
  for (const q of queue) if (!place(q.code, q.slots, target)) place(q.code, q.slots, rules.creditsPerSem);

  // 교양과 자유선택은 과목을 정하지 않고 자리만 잡아 둔다
  const open = (title: string, zone: "gen" | "free" | "t1" | "t2", credits: number, area?: string) => {
    const roomy = [...sems].sort((a, b) => load[a] - load[b] || a.localeCompare(b));
    // 교양은 앞 학기부터, 나머지는 가장 여유 있는 학기부터 채운다
    const s = (zone === "gen" ? sems.find((x) => load[x] + credits <= target) : undefined) ?? roomy.find((x) => load[x] + credits <= rules.creditsPerSem);
    if (!s) return false;
    load[s] += credits;
    items.push({ id: newId(), kind: "course", sem: s, title, credits, zone, open: true, ...(area ? { area } : {}) });
    return true;
  };
  const fill = (title: string, zone: "gen" | "free" | "t1" | "t2", left: number, labelAt?: (i: number) => { title: string; area?: string }) => {
    let i = 0;
    while (left > 0) {
      const c = Math.min(3, left);
      const next = labelAt ? labelAt(i++) : { title };
      if (!open(next.title, zone, c, next.area)) break;
      left -= c;
    }
  };
  const short = (z: "gen" | "free" | "t1" | "t2") => { const x = summarize(ix, { track1: d.track1, track2: d.track2, items }).zones[z]; return x.need - x.done - x.plan; };
  // 두 트랙에 겹치는 과목은 자리를 채울 때마다 다시 나뉘므로 모자란 학점이 없어질 때까지 본다
  for (let n = 0; n < 4 && (short("t1") > 0 || short("t2") > 0); n++) {
    if (d.track1) fill("전공 과목 고르기", "t1", short("t1"));
    if (!isDeep(ix, d)) fill(d.track2 ? "전공 과목 고르기" : "제2트랙 과목 고르기", "t2", short("t2"));
  }
  const areas = (d.areas ?? []).filter((x) => rules.areas.includes(x));
  fill("교양 고르기", "gen", short("gen"), areas.length ? (i) => { const area = areas[i % areas.length]; return { title: `${area} 교양 고르기`, area }; } : undefined);
  const freeLeft = short("free");
  if (d.focus === "major") {
    fill("전공 심화·실습 고르기", "free", freeLeft);
  } else if (d.focus === "general") {
    fill("교양·타분야 폭넓게", "free", freeLeft, areas.length ? (i) => { const area = areas[i % areas.length]; return { title: `${area} 교양·타분야`, area }; } : undefined);
  } else if (d.focus === "md") {
    const mdCredits = Math.min(9, freeLeft);
    fill("마이크로디그리(MD) 과목", "free", mdCredits);
    fill("진로탐색·자격·여유 학점", "free", freeLeft - mdCredits);
  } else {
    fill("자유롭게 고르기", "free", freeLeft);
  }
  return items;
}

export interface Change { id: string; title: string; credits: number; done: boolean; from: string; to: string }
/** 트랙을 바꿨을 때 이미 들은 과목이 어디로 인정되는지 비교한다 */
export function whatIf(ix: Index, r: Roadmap, track1: string, track2: string) {
  const done = { ...r, items: r.items.filter((i) => i.kind !== "course" || i.done).map((i) => (i.zone === "t1" || i.zone === "t2" ? { ...i, zone: undefined } : i)) };
  const before = summarize(ix, { ...done, items: r.items.filter((i) => i.kind !== "course" || i.done) });
  const next = { ...done, track1, track2 };
  const after = summarize(ix, next);
  const name = (s: typeof before, t1: string, t2: string, id: string) => {
    const z = s.zoneOf.get(id)?.zone ?? "free";
    return z === "gen" ? "교양" : z === "free" ? "일반선택" : ix.tracks.get(z === "t1" ? t1 : t2)?.name ?? "전공";
  };
  const moved: Change[] = done.items.filter((i) => i.kind === "course").map((i) => ({ id: i.id, title: i.title, credits: i.credits, done: true, from: name(before, r.track1, r.track2, i.id), to: name(after, track1, track2, i.id) })).filter((c) => c.from !== c.to);
  const left = (s: typeof before) => Object.values(s.zones).reduce((a, z) => a + Math.max(0, z.need - z.done), 0);
  const have = new Set(done.items.map((i) => i.code));
  const required = [track1, track2].flatMap((t) => (ix.tracks.get(t)?.courses ?? []).filter((o) => o.type === "전기" && !have.has(o.code)).map((o) => ix.course(o.code).name));
  return { before, after, moved, leftBefore: left(before), leftAfter: left(after), required: [...new Set(required)] };
}
