import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, check, summarize, step } from "../shared/plan.ts";
import { draft, whatIf } from "../shared/draft.ts";
import { parsePaste } from "../shared/paste.ts";
import { comboSynergy, recommend, recommendSecondTrack, relevantInterests, suggestCareersFromHistory, unitInterests } from "../shared/recommend.ts";
import { SEMS, type Item, type Roadmap } from "../shared/types.ts";
import { verify } from "../shared/verify.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const tags = JSON.parse(readFileSync(new URL("../data/interests.json", import.meta.url), "utf8"));
const id = (n: string) => ix.catalog.tracks.find((t) => t.name === n)!.id;
const BIG = id("빅데이터트랙"), WEB = id("웹공학트랙"), LAW = id("법&정책트랙"), PUB = id("공공행정트랙");
let n = 0;
const course = (code: string, sem: string, o: Partial<Item> = {}): Item => ({ id: `c${n++}`, kind: "course", sem, code, title: ix.course(code).name, credits: ix.course(code).credits, ...o });
const map = (items: Item[], track1 = BIG, track2 = WEB): Roadmap => ({ id: "r", title: "", career: "", track1, track2, items, after: "", goals: {} });

test("졸업요건 합계는 어떤 전공 구조에서도 130학점이다", () => {
  for (const t of ix.catalog.tracks) for (const t2 of [WEB, ""]) {
    const s = summarize(ix, map([], t.id, t2));
    assert.equal(Object.values(s.zones).reduce((a, z) => a + z.need, 0), 130, t.name);
  }
});

test("두 트랙에 모두 있는 과목은 한 번만 센다", () => {
  const s = summarize(ix, map([course("CTE0001", "1-1", { done: true })]));
  assert.equal(s.total.done, 3);
  assert.equal(s.zones.t1.done + s.zones.t2.done, 3);
});

test("F는 학점에서 빠지고 평점에는 들어가며, 재수강하면 나중 성적으로 바뀐다", () => {
  const f = course("V020002", "2-1", { done: true, grade: "F" });
  const a = course("V020005", "2-1", { done: true, grade: "A+" });
  let s = summarize(ix, map([f, a]));
  assert.equal(s.total.done, 3);
  assert.equal(s.gpa, 2.25);
  s = summarize(ix, map([f, a, course("V020002", "3-1", { done: true, grade: "A0" })]));
  assert.equal(s.total.done, 6);
  assert.equal(s.gpa, 4.25);
});

test("평점은 소수 둘째 자리까지 버린다", () => {
  const g = ["V020001", "V020002", "V020003"].map((c, i) => course(c, "2-1", { done: true, grade: ["A+", "A+", "A0"][i] }));
  assert.equal(summarize(ix, map(g)).gpa, 4.33);
});

test("39학점을 넘긴 전공은 자유선택으로 넘어간다", () => {
  const t = ix.tracks.get(BIG)!;
  const items = t.courses.slice(0, 16).map((o) => course(o.code, o.slots[0], { zone: "t1" }));
  const s = summarize(ix, map(items));
  assert.equal(s.zones.t1.plan, 39);
  assert.equal(s.zones.free.plan, 9);
});

test("비교과는 한 학기 200pt까지만 인정한다", () => {
  const e = (sem: string, points: number, done = true): Item => ({ id: `e${n++}`, kind: "extra", sem, title: "x", credits: 0, points, done });
  const s = summarize(ix, map([e("1-1", 300), e("1-2", 100), e("1-2", 150, false)]));
  assert.deepEqual([s.points.done, s.points.plan], [300, 100]);
});

test("모든 트랙 조합의 초안: 130학점, 학기 18학점 이하, 개설 학기·순서·필수 학점 충족", () => {
  const bad: string[] = [];
  const list = ix.catalog.tracks.filter((t) => t.source !== "none");
  let count = 0;
  for (const a of list) for (const b of [...list, null]) {
    if (a === b) continue;
    if (!b && a.name.endsWith("트랙")) continue;
    const r = map([], a.id, b?.id ?? "");
    r.items = draft(ix, { track1: a.id, track2: r.track2, career: "", now: "1-1", path1: a.paths[0]?.career, path2: b?.paths[0]?.career });
    const s = summarize(ix, r);
    count++;
    const errs = check(ix, r, "1-1", s).filter((c) => c.level !== "info" || c.id === "total").map((c) => c.text);
    if (s.total.plan < 130 || errs.length) bad.push(`${a.name}+${b?.name ?? "심화"} ${s.total.plan} ${errs.join(" / ")}`);
  }
  console.log(`조합 ${count}개 중 문제 ${bad.length}개`);
  assert.equal(bad.length, 0, bad.slice(0, 25).join("\n"));
});

test("중간 학기부터 초안을 만들면 이수한 과목을 그대로 두고 지난 학기에는 넣지 않는다", () => {
  const done = [course("CTE0001", "1-1", { done: true, grade: "B0" }), course("GEN0925", "1-1", { done: true, grade: "A0" })];
  const items = draft(ix, { track1: BIG, track2: WEB, career: "", now: "2-1", keep: done });
  assert.ok(done.every((d) => items.some((i) => i.id === d.id && i.done)));
  assert.ok(items.filter((i) => !i.done).every((i) => SEMS.indexOf(i.sem) >= 2));
  assert.equal(items.filter((i) => i.code === "CTE0001").length, 1);
});

test("열리지 않는 학기에 두면 알려 주고, 고치기는 열리는 학기로 옮긴다", () => {
  const code = ix.tracks.get(BIG)!.courses.find((o) => ix.terms(o.code).join() === "1" && o.slots[0] === "3-1")!.code;
  const c = check(ix, map([course(code, "3-2")]), "1-1").find((x) => x.id.startsWith("term"))!;
  assert.ok(c.fix?.move?.[0].sem.endsWith("-1"));
});

test("이름 끝 숫자로 선후 과목을 알아본다", () => {
  assert.deepEqual(step("객체지향언어2"), ["객체지향언어", 2]);
  assert.equal(step("영어커뮤니케이션 독해/작문 Ⅱ"), null);
  const r = map([course("V020007", "2-2"), course("V020001", "3-1")]);
  assert.ok(check(ix, r, "1-1").some((c) => c.id.startsWith("step")));
});

test("트랙을 바꾸면 겹치지 않는 전공학점이 일반선택으로 바뀐다", () => {
  const only = ix.tracks.get(LAW)!.courses.filter((o) => !ix.offer(PUB, o.code) && !ix.offer(WEB, o.code)).slice(0, 2);
  const shared = ix.tracks.get(LAW)!.courses.find((o) => ix.offer(PUB, o.code))!;
  const r = map([...only, shared].map((o) => course(o.code, o.slots[0], { done: true })), LAW, WEB);
  const w = whatIf(ix, r, PUB, WEB);
  assert.equal(w.moved.filter((m) => m.to === "일반선택").length, 2);
  assert.equal(w.after.total.done, w.before.total.done);
  assert.equal(w.after.zones.t1.done, 3);
});

test("붙여넣은 성적표에서 과목·성적·학기를 읽는다", () => {
  const { rows, missed } = parsePaste(ix, "2025학년도 1학기\nCTE0001\t컴퓨터프로그래밍\t전기\t3\tA+\nGEN0925 사고와 표현 교필 3 B0\n2025학년도 2학기\nV020004 프로그래밍랩 전선 3 F\nABC1234 없는과목 3 A0", [BIG, WEB]);
  assert.deepEqual(rows.map((r) => [r.code, r.grade, r.sem]), [["CTE0001", "A+", "1-1"], ["GEN0925", "B0", "1-1"], ["V020004", "F", "1-2"]]);
  assert.equal(missed.length, 1);
});

test("트랙 추천은 근거를 함께 준다", () => {
  const m = recommend(ix, tags, ["data"], "데이터", ["CTE0001"]);
  assert.ok(m.length && m[0].reasons.length);
  assert.ok(["빅데이터트랙", "응용산업데이터공학트랙"].includes(m[0].track.name), m[0].track.name);
  assert.equal(recommend(ix, tags, [], "", []).length, 0);
});

test("고용24 흥미 유형만 골라도 근거와 함께 추천한다", () => {
  for (const [c] of tags.types) { const r = recommend(ix, tags, [], "", [], [c]); assert.ok(r.length >= 3, c); assert.match(r[0].reasons[0], /흥미 유형/); }
  assert.equal(recommend(ix, tags, [], "", [], []).length, 0);
});

test("희망 진로는 '개발자' 같은 흔한 말보다 분야를 먼저 본다", () => {
  const top = (career: string) => recommend(ix, tags, [], career, []).map((m) => m.track.name);
  assert.equal(top("앱 개발자")[0], "모바일소프트웨어트랙");
  assert.equal(top("게임 디자이너")[0], "게임그래픽디자인트랙");
  assert.equal(top("UX 디자이너")[0], "UX/UI디자인트랙");
  assert.equal(top("한국어 교사")[0], "한국어교육트랙");
  assert.ok(top("데이터 분석가").slice(0, 4).includes("빅데이터트랙"));
});

test("희망 진로에 따라 관련 관심사만 추리고, 비어 있으면 전체를 보여 준다", () => {
  const empty = relevantInterests(ix, tags, "");
  assert.equal(empty.narrowed, false);
  assert.equal(empty.items.length, tags.interests.length);

  const sec = relevantInterests(ix, tags, "보안 엔지니어");
  assert.equal(sec.narrowed, true);
  assert.ok(sec.items.length <= 6 && sec.items.some((i) => i.id === "security"));

  const data = relevantInterests(ix, tags, "데이터 분석가");
  assert.equal(data.narrowed, true);
  assert.ok(data.items.some((i) => i.id === "data"));
});

test("트랙 조합은 같은 단과대면 심화, 다른 단과대면 융합으로 구분한다", () => {
  const deep = comboSynergy(ix.tracks.get(BIG), ix.tracks.get(WEB));
  assert.equal(deep?.kind, "심화 조합");
  const fuse = comboSynergy(ix.tracks.get(BIG), ix.tracks.get(id("UX/UI디자인트랙")));
  assert.equal(fuse?.kind, "융합 조합");
});

test("남은 21학점 방향과 관심 교양 영역이 초안 슬롯에 반영된다", () => {
  const md = draft(ix, { track1: BIG, track2: WEB, career: "데이터 분석가", now: "1-1", focus: "md" });
  assert.equal(md.filter((i) => i.title === "마이크로디그리(MD) 과목").reduce((a, i) => a + i.credits, 0), 9);

  const gen = draft(ix, { track1: BIG, track2: WEB, career: "데이터 분석가", now: "1-1", focus: "general", areas: ["인문", "과학기술"] });
  assert.ok(gen.some((i) => i.area === "인문" && i.open));
  assert.ok(gen.some((i) => i.area === "과학기술" && i.open));
});

test("이미 들은 수업과 대외활동으로 추천 트랙·진로 피드백을 만든다", () => {
  const sample = ix.tracks.get(BIG)!.courses.slice(0, 3).map((o) => o.code);
  const fb = suggestCareersFromHistory(ix, tags, sample, ["인턴십", "공모전"]);
  assert.ok(fb.tracks.length >= 1);
  assert.ok(fb.tracks.some((t) => t.track.id === BIG));
  assert.ok(fb.careerIdeas.length >= 1);
  assert.equal(fb.activityTips.length, 2);
});

test("복학생·이전 학번 옵션으로 1학년 교필·전기 자동 배치를 건너뛰고 확인 필요로 표시한다", () => {
  const items = draft(ix, { track1: BIG, track2: WEB, career: "데이터 분석가", now: "3-1", skipGeneralReq: true, skipMajorBasic: true });
  const allReq = new Set(["GEN0924", "GEN1041", "GEN0925", "GEN0926", "REQ0311", "REQ0312", "REQ0313", "REQ0421", "REQ0422", "REQ0423"]);
  assert.equal(items.some((i) => i.code && allReq.has(i.code)), false);
  const basicCodes = new Set([...ix.tracks.get(BIG)!.courses, ...ix.tracks.get(WEB)!.courses].filter((o) => o.type === "전기").map((o) => o.code));
  assert.equal(items.some((i) => i.code && basicCodes.has(i.code)), false);
  const checked = verify(ix.catalog, { track1: BIG, track2: WEB, items }, {}, undefined, { skipGeneralReq: true, skipMajorBasic: true });
  assert.equal(checked.find((r) => r.id === "general")?.status, "ask");
  assert.equal(checked.find((r) => r.id === "major전기")?.status, "ask");

  // 저장된 로드맵(goals)에 옵션이 들어가면 check()와 verify()가 별도 opts 없이도 제외 처리한다
  const savedMap: Roadmap = { id: "s", title: "", career: "", track1: BIG, track2: WEB, items, after: "", goals: { skipGeneralReq: "1", skipMajorBasic: "1" } };
  const c = check(ix, savedMap, "3-1");
  assert.equal(c.some((x) => x.id.startsWith("gen") && x.level === "warn"), false);
  assert.equal(c.some((x) => x.id.endsWith("전기") && x.level === "error"), false);
  const v = verify(ix.catalog, savedMap);
  assert.equal(v.find((r) => r.id === "general")?.status, "ask");
  assert.equal(v.find((r) => r.id === "major전기")?.status, "ask");
});

test("종정시 실제 성적표(역순·헤더 공백·카탈로그 외 과목·OCR 오타)를 모두 읽는다", () => {
  const sample = `18
취득학점
18
평균평점
4
구분	교과명	교과코드	학점	성적
전필	지능형 임베디드 시스템	Y030017	3	AO
전선	상상설계 진로1	M111005	3	P
2025 학년도 1 학기
신청학점
21
구분	교과명	교과코드	학점	성적
선필교	생활속의 빅데이터	GEN0726	3	A0
전필	인공지능 수학	Y030004	3	A+
2022 학년도 1 학기
구분	교과명	교과코드	학점	성적
교필	문제해결을 위한 코딩 첫 걸음	REQ0018	2	A+
전기	Python for AI	Y030001	3	A+
일선	지식재산입문	GEN0793	3	C+`;
  const res = parsePaste(ix, sample, [], "1-1");
  assert.equal(res.missed.length, 0);
  assert.equal(res.rows.length, 7);
  // 맨 앞 헤더가 잘린 과목은 가장 늦은 학기(1-1, 1-2 뒤인 2-1)로 배치
  assert.equal(res.rows.find((r) => r.code === "Y030017")?.grade, "A0");
  assert.equal(res.rows.find((r) => r.code === "Y030017")?.sem, "2-1");
  assert.equal(res.rows.find((r) => r.code === "M111005")?.grade, "P");
  assert.equal(res.rows.find((r) => r.code === "REQ0018")?.zone, "gen");
  assert.equal(res.rows.find((r) => r.code === "GEN0793")?.zone, "free");
  assert.equal(res.rows.find((r) => r.code === "Y030001")?.sem, "1-1");
});

test("입학 모집단위 기준 관심사 분리와 제2트랙 보완 추천이 동작한다", () => {
  const it = unitInterests(tags, [BIG, WEB]);
  assert.ok(it.primary.some((i) => i.id === "code" || i.id === "data"));
  assert.ok(it.rest.length > 0);
  const t2s = recommendSecondTrack(ix, tags, WEB, ["code", "visual"], "", []);
  assert.ok(t2s.length > 0);
  assert.ok(t2s.slice(0, 3).some((m) => m.reasons.some((r) => r.includes("보완"))));

  // 발레전공은 공연·무대·문화예술 관심사 중심으로 연결되고, 한국어교육트랙으로 잘못 추천되지 않는다
  const ballet = id("발레전공");
  const balletLikes = unitInterests(tags, [ballet]);
  assert.ok(balletLikes.primary.some((i) => i.id === "stage"));
  assert.ok(!balletLikes.primary.some((i) => i.id === "people"));
  const balletT2 = recommendSecondTrack(ix, tags, ballet, ["stage"], "", []);
  assert.ok(!balletT2.slice(0, 4).some((m) => m.track.name === "한국어교육트랙"));

  // 뷰티·융합보안은 직접 일치 관심사가 없는 무관 트랙보다 실제 연관 트랙이 상위에 온다
  const beautyT2 = recommendSecondTrack(ix, tags, id("뷰티디자인매니지먼트학과"), ["beauty"], "", []);
  assert.equal(beautyT2[0]?.track.name, "패션마케팅트랙");
  const secT2 = recommendSecondTrack(ix, tags, id("융합보안학과"), ["security"], "", []);
  assert.ok(["웹공학트랙", "모바일소프트웨어트랙", "법&정책트랙"].includes(secT2[0]?.track.name ?? ""));
});

test("두 트랙에 겹치는 과목을 이미 들었으면 남은 학기 초안에 다시 넣지 않는다", () => {
  for (const [track1, track2] of [[BIG, WEB], [WEB, BIG], [PUB, LAW]]) {
    const first = draft(ix, { track1, track2, career: "", now: "1-1" });
    for (const now of ["2-2", "3-2", "4-1"]) {
      const keep = first.filter((i) => i.sem < now).map((i) => ({ ...i, done: true, open: undefined, grade: "A0" as const }));
      const items = draft(ix, { track1, track2, career: "", now, keep });
      const codes = items.filter((i) => i.code).map((i) => i.code);
      assert.equal(new Set(codes).size, codes.length, `${track1}+${track2} ${now}`);
      const s = summarize(ix, map(items, track1, track2));
      assert.ok(s.total.done + s.total.plan >= 130, `${track1}+${track2} ${now}: ${s.total.done + s.total.plan}학점`);
      const r = map(items, track1, track2);
      assert.deepEqual(verify(ix.catalog, r).filter((x) => x.status === "fail").map((x) => x.id), [], `${track1}+${track2} ${now}`);
      assert.deepEqual(check(ix, r, now, s).filter((c) => c.level === "error"), []);
    }
  }
});

test("양쪽 트랙의 필수인 과목은 필수가 모자란 쪽에 센다", () => {
  const items = draft(ix, { track1: PUB, track2: LAW, career: "", path1: "디지털 정책기획자", now: "1-1" }), r = map(items, PUB, LAW);
  assert.deepEqual(check(ix, r, "1-1", summarize(ix, r)).filter((c) => c.level === "error"), []);
});
