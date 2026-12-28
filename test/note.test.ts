import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, emptyNote, filled, mergeNote, noteKey, safeLink, search, toText, type Note } from "../shared/note.ts";

const base: Note = { ...emptyNote("V1", "자료구조", "2-1"), works: [{ id: "w1", kind: "프로젝트", title: "길찾기", what: "지도 앱", role: "탐색 구현", link: "" }], troubles: [{ id: "t1", problem: "느렸다", tried: "배열", fix: "힙", learned: "자료구조가 속도를 정한다" }], insight: "문제에 맞는 구조를 고른다" };

test("두 기기에서 고친 기록을 합쳐도 어느 글도 사라지지 않는다", () => {
  const a = { ...base, exam: "트리", study: "손으로 그렸다", works: [{ ...base.works[0], what: "지도 앱을 만들었다" }] };
  const b = { ...base, exam: "그래프", works: [...base.works, { id: "w2", kind: "과제" as const, title: "연결 리스트", what: "", role: "", link: "" }] };
  const m = mergeNote(a, b);
  assert.match(m.exam, /트리[\s\S]*그래프/);
  assert.equal(m.study, "손으로 그렸다");
  assert.match(m.works[0].what, /지도 앱을 만들었다/);
  assert.deepEqual(m.works.map((w) => w.title), ["길찾기", "연결 리스트"]);
  assert.deepEqual(mergeNote(base, base), base);
});

test("링크는 http 주소만 누를 수 있다", () => {
  assert.equal(safeLink("github.com/a/b"), "https://github.com/a/b");
  assert.equal(safeLink("http://a.kr/x"), "http://a.kr/x");
  for (const v of ["", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "그냥 글", "file:///etc"]) assert.equal(safeLink(v), null, v);
});

test("예상 질문은 적어 둔 것에서만 재료를 꺼낸다", () => {
  assert.ok(QUESTIONS.every((q) => q.from(emptyNote("V1", "빈 과목", "1-1")).length === 0));
  assert.deepEqual(QUESTIONS.filter((q) => q.from(base).length).length, 5);
  assert.equal(filled(base), 3);
  assert.equal(filled({ ...base, works: [{ ...base.works[0], title: " ", what: "", role: "" }] }), 2);
});

test("찾기와 파일 저장에 적은 내용이 모두 들어간다", () => {
  assert.equal(search([base], "힙").length, 1);
  assert.equal(search([base], "없는 말").length, 0);
  const t = toText([base], "2026-12-28");
  for (const w of ["자료구조", "2학년 1학기", "길찾기", "탐색 구현", "느렸다", "배열", "힙", "문제에 맞는 구조"]) assert.ok(t.includes(w), w);
  assert.doesNotMatch(t, /\[시험\]|\[공부 방법\]/);
  assert.equal(noteKey({ title: "직접 넣은 과목" }), "t:직접 넣은 과목");
});
