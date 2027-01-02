import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { emptyNote, mergeNote, toText, type Note } from "../shared/note.ts";
import { CASE_QUESTIONS, answer, unsure, cases, missing, otherActs, parseSkills, pickedCases, saveCases, saveSkills, skillIdeas, toCvMarkdown, toPortfolioMarkdown } from "../shared/portfolio.ts";
import { summarize } from "../shared/plan.ts";
import { cleanGoals, cleanNote } from "../server/validate.ts";
import type { Item } from "../shared/types.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const work = (id: string, p = {}) => ({ id, kind: "프로젝트" as const, title: id, what: "문제", role: "역할", result: "결과", link: "", ...p });
const tr = { id: "t", problem: "느림", tried: "", fix: "힙", learned: "" };
const note = (key: string, works: Note["works"], troubles = [tr]): Note => ({ ...emptyNote(key, key, "3-1"), works, troubles });

test("막혔던 점은 프로젝트가 하나인 기록에서만 이어 준다", () => {
  assert.equal(cases([note("A", [work("a")])])[0].trouble?.fix, "힙");
  assert.ok(cases([note("B", [work("a"), work("b")])]).every((c) => !c.trouble));
});
test("고르기 전에는 잘 채운 기록 두 개를, 고른 뒤에는 고른 순서대로 놓는다", () => {
  const all = cases([note("A", [work("a", { role: "", result: undefined })]), note("B", [work("b")]), note("C", [work("c", { result: "" })])]);
  assert.deepEqual(pickedCases(all).map((c) => c.id), ["b", "c"]);
  assert.deepEqual(pickedCases(all, "c,a").map((c) => c.id), ["c", "a"]);
  assert.deepEqual(pickedCases(all, saveCases([])), []);
  assert.deepEqual(pickedCases(all, "없는 기록,b").map((c) => c.id), ["b"]);
  assert.deepEqual(missing(all[0]), ["role", "result"]);
});
test("역량은 이수한 전공 과목 두 개 이상에서만 제안하고, 고친 내용을 그대로 되살린다", () => {
  const t = ix.catalog.tracks.find((x) => x.name === "빅데이터트랙")!;
  const items: Item[] = t.courses.slice(0, 8).map((c, n) => ({ id: "i" + n, kind: "course", sem: "2-1", title: ix.course(c.code).name, code: c.code, credits: 3, done: n < 6 }));
  const ideas = skillIdeas(ix, { track1: t.id, track2: "", items }), done = new Set(items.filter((i) => i.done).map((i) => i.title));
  assert.ok(ideas.length > 0);
  for (const x of ideas) for (const n of x.proof.split(", ")) assert.ok(done.has(n), n);
  assert.deepEqual(skillIdeas(ix, { track1: t.id, track2: "", items: items.map((i) => ({ ...i, done: false })) }), []);
  const l = [{ name: "데이터 분석", proof: "SQL, 통계" }, { name: "", proof: "" }];
  assert.deepEqual(parseSkills(cleanGoals({ skills: saveSkills(l) }).skills), [l[0]]);
});
test("결과와 활동 기록이 저장, 합치기, 파일 저장에서 사라지지 않는다", () => {
  const n = cleanNote(note("t:공모전", [work("a", { kind: "활동", result: "3위" })]));
  assert.equal(n.works[0].kind, "활동"); assert.equal(n.works[0].result, "3위");
  const old = { ...n, works: [{ ...n.works[0], result: undefined }] };
  assert.equal(mergeNote(old, n).works[0].result, "3위"); assert.equal(mergeNote(n, old).works[0].result, "3위");
  assert.match(toText([n], "2027-01-02"), /결과: 3위/);
});
test("대표 경험에 쓴 활동은 그 밖의 활동에서 빼고, 마치지 않은 활동은 넣지 않는다", () => {
  const act = (id: string, title: string, done = true): Item => ({ id, kind: "external", sem: "3-1", title, credits: 0, done });
  const used = cases([note("t:공모전", [work("a")])]);
  assert.deepEqual(otherActs([act("1", "공모전"), act("2", "봉사활동"), act("3", "인턴십", false)], used).map((i) => i.title), ["봉사활동"]);
});

test("포트폴리오 질문의 답변 재료는 학생이 적은 것에서만 나오고, 빈칸은 비었다고 알린다", () => {
  const [full] = cases([note("A", [work("a")])]), [bare] = cases([note("B", [work("b", { what: "", role: "", result: undefined })], [])]);
  const mine = ["문제", "역할", "결과", "느림", "힙"];
  for (const x of CASE_QUESTIONS) { assert.ok(answer(x, full).every((p) => mine.includes(p.text)), x.q); assert.equal(answer(x, bare).length, 0, x.q); }
  assert.equal(CASE_QUESTIONS.filter((x) => answer(x, full).length).length, 4);
  const [two] = cases([note("C", [work("a"), work("b")])]);
  assert.ok(unsure(two) && !missing(two).includes("fix") && !unsure(full));
});

test("작성한 과제·프로젝트와 이수내역을 마크다운 CV와 포트폴리오로 추출한다", () => {
  const t = ix.catalog.tracks.find((x) => x.name === "빅데이터트랙")!;
  const items: Item[] = [
    ...t.courses.slice(0, 3).map((c, n) => ({ id: "c" + n, kind: "course" as const, sem: "2-1", title: ix.course(c.code).name, code: c.code, credits: 3, done: true, grade: "A+" })),
    { id: "e1", kind: "external", sem: "3-1", title: "AI 해커톤", credits: 0, done: true },
  ];
  const map = { career: "데이터 분석가", track1: t.id, track2: "", items, after: "데이터 팀 입사", goals: {} };
  const s = summarize(ix, map);
  const all = cases([note("자료구조", [work("캠퍼스 길찾기", { result: "0.3초 단축" })])]);
  const skills = skillIdeas(ix, map);
  const cv = toCvMarkdown(ix, map, s, all, { name: "정한솔", gpa: true, pairName: t.name });
  assert.match(cv, /# 정한솔 — CV/);
  assert.match(cv, /캠퍼스 길찾기/);
  assert.match(cv, /0\.3초 단축/);
  assert.match(cv, /AI 해커톤/);
  const pf = toPortfolioMarkdown(map, s, skills, all, { name: "정한솔", gpa: true, pairName: t.name });
  assert.match(pf, /# 정한솔 포트폴리오/);
  assert.match(pf, /해결:.*힙/);
  assert.match(pf, /결과:.*0\.3초 단축/);
});
