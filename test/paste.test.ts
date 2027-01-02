import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index, summarize } from "../shared/plan.ts";
import { pagesToText, type Word } from "../shared/layout.ts";
import { safeDraft } from "../shared/safe.ts";
import type { Item } from "../shared/types.ts";
import { cleanItems } from "../server/validate.ts";
import { mergePaste, parsePaste } from "../shared/paste.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));

test("과목표의 모든 과목이 붙여넣기에서 빠지지 않는다", () => {
  for (const [code, c] of Object.entries(ix.catalog.courses)) {
    if (code.startsWith("X")) continue;
    for (const sep of ["\t", "  "]) {
      const { rows } = parsePaste(ix, `2025학년도 1학기\n${["전선", c.name, code, c.credits, "B+"].join(sep)}`, []);
      assert.deepEqual([rows[0]?.code, rows[0]?.grade, rows[0]?.sem], [code, "B+", "1-1"], code + c.name);
    }
  }
});

test("학기 제목은 여러 모양 그대로 읽는다", () => {
  for (const h of ["2025학년도 1학기", "2025-1", "2025년 제1학기"]) assert.equal(parsePaste(ix, `2024학년도 2학기\nCTE0001 컴퓨터프로그래밍 3 A+\n${h}\nV020001 객체지향언어1 3 A+`, []).rows[1]?.sem, "1-2", h);
});

// 아래 성적은 시험하려고 지어낸 것이다. 실제 학생의 성적을 넣지 않는다
const FAKE: Record<string, string[][]> = {
  "2025 학년도 2 학기": [["전필", "머신러닝", "3", "A0", "현재 : 제1트랙"], ["전선", "컴퓨터구조", "3", "B+", "현재 : 제1트랙"], ["교필", "사고와 표현(발표와 토론)", "2", "B0", ""]],
  "2025 학년도 1 학기": [["전필", "인공지능 수학", "3", "B+", "현재 : 제1트랙"], ["전기", "예전 전공기초", "3", "A+", "현재 : 제1트랙"], ["교필", "사고와 표현(읽기와 쓰기)", "2", "A+", ""], ["일선", "경영데이터의 이해", "3", "C+", ""]],
  "2024 학년도 2 학기": [["전선", "선형대수", "3", "A+", "현재 : 제1트랙"], ["선필교", "공감 클래식", "3", "P", "선필교(예술과 체육 분야)"]],
};
const words = (rows: string[][], x: number, y: number, title: string): Word[] => [{ text: title, x: x + 90, y, w: 80, h: 10 }, ...rows.flatMap((r, i) => r.flatMap((t, k) => (t ? [{ text: t, x: x + [0, 40, 150, 170, 200][k], y: y + 20 + i * 14, w: Math.min(100, t.length * 5), h: 8 }] : [])))];

test("과목 코드가 없고 학기가 좌우로 나란한 성적 화면을 읽는다", () => {
  const [a, b, c] = Object.entries(FAKE), page = { width: 600, words: [
    // 위쪽 이수 현황표에 적힌 과목 이름은 들은 과목이 아니다
    { text: "or 사고와 표현", x: 40, y: 20, w: 60, h: 8 }, { text: "4 / (2)", x: 160, y: 20, w: 30, h: 8 },
    ...words(a[1], 20, 100, a[0]), ...words(b[1], 320, 100, b[0]), ...words(c[1], 20, 220, c[0]),
  ] };
  const { rows, missed } = parsePaste(ix, pagesToText([page]), []);
  assert.deepEqual(missed, []);
  assert.deepEqual(rows.map((r) => [r.sem, r.title, r.credits, r.grade]).sort(), [
    ...a[1].map((r) => ["2-1", r[1], Number(r[2]), r[3]]), ...b[1].map((r) => ["1-2", r[1], Number(r[2]), r[3]]), ...c[1].map((r) => ["1-1", r[1], Number(r[2]), r[3]]),
  ].sort());
  const of = (t: string) => rows.find((r) => r.title === t)!;
  assert.equal(of("선형대수").code, "Y030002", "이름이 같은 과목은 이 학생의 전공 과목이 모인 트랙 것으로 고른다");
  assert.equal(of("경영데이터의 이해").code, undefined, "'데이터의 이해'로 잘못 읽지 않는다");
  assert.equal(of("공감 클래식").area, "예술·스포츠");
  assert.deepEqual([of("예전 전공기초").zone, of("예전 전공기초").major], ["t1", "전기"]);
  assert.equal(rows.filter((r) => r.code === "GEN0925").length, 1, "옛 교양필수 두 과목이 재수강으로 합쳐지지 않는다");
});

test("쪽이 바뀌어도 같은 칸의 학기가 이어진다", () => {
  const p1 = { width: 600, words: [...words([], 20, 700, "2025 학년도 2 학기"), ...words([], 320, 700, "2025 학년도 1 학기")] };
  const p2 = { width: 600, words: [...words([["전필", "머신러닝", "3", "A0", ""]], 20, 0, ""), ...words([["전필", "인공지능 수학", "3", "B+", ""]], 320, 0, "")].filter((w) => w.text) };
  assert.deepEqual(parsePaste(ix, pagesToText([p1, p2]), []).rows.map((r) => [r.sem, r.title]).sort(), [["1-1", "인공지능 수학"], ["1-2", "머신러닝"]]);
});

test("과목표에서 사라진 옛 전공기초도 전공 학점으로 세고 다시 담지 않는다", () => {
  const keep: Item[] = [{ id: "a", kind: "course", sem: "1-1", title: "예전 전공기초", credits: 3, done: true, grade: "A+", zone: "t1", major: "전기" }];
  const made = safeDraft(ix, { track1: "T46", track2: "", career: "", now: "1-2", keep }), s = summarize(ix, { track1: "T46", track2: "", items: made.items });
  assert.ok(made.ok);
  assert.equal(s.zones.t1.parts.전기!.done, 3);
  assert.equal(s.zones.t1.parts.전기!.plan, 0);
  assert.equal(s.zones.t1.done + s.zones.t1.plan, 78);
  assert.equal(cleanItems(keep, null)[0].major, "전기");
});

test("종이가 좁아 과목명과 이수구분이 두 줄로 꺾여도 한 과목으로 읽는다", () => {
  const w = (text: string, x: number, y: number): Word => ({ text, x, y, w: text.length * 9, h: 10 });
  // 띄어쓰기가 보이지 않는 제어 문자로 저장된 제목, 두 줄로 꺾인 '구분', 왼쪽에 붙은 학기 제목
  const table = (x: number, title: string, a: string[], b: string[]): Word[] => [
    w(title.replace(/ /g, "\u0001"), x, 100), w("구", x + 4, 114), w("분", x + 4, 128), w("교과명", x + 40, 121),
    w("전", x + 4, 150), w("필", x + 4, 164), w(a[0], x + 30, 157), w("3", x + 150, 157), w("A0", x + 175, 157),
    w("교", x + 4, 184), w("필", x + 4, 198), w(b[0], x + 30, 184), w(b[1], x + 30, 198), w("2", x + 150, 191), w("B+", x + 175, 191),
  ];
  const page = { width: 600, words: [
    ...["신청학점", "취득학점", "평점총계"].map((t, i) => w(t, 40 + i * 180, 30)), ...["10", "10", "39"].map((t, i) => w(t, 40 + i * 180, 50)),
    ...table(30, "2025 학년도 2 학기", ["머신러닝"], ["사고와 표현(발표와", "토론)"]), ...table(320, "2025 학년도 1 학기", ["인공지능 수학"], ["영어커뮤니케이션 독", "해/작문 Ⅱ"]),
  ] };
  const { rows, missed } = parsePaste(ix, pagesToText([page]), []);
  assert.deepEqual(rows.map((r) => [r.sem, r.title.replace(/\s/g, ""), r.credits, r.grade]).sort(), [["1-1", "영어커뮤니케이션독해/작문Ⅱ", 2, "B+"], ["1-1", "인공지능수학", 3, "A0"], ["1-2", "머신러닝", 3, "A0"], ["1-2", "사고와표현(발표와토론)", 2, "B+"]]);
  assert.deepEqual(missed, []);
});

test("성적표의 취득학점과 읽은 학점이 다르면 알린다", () => {
  const text = (n: number) => `신청학점\t취득학점\t평점총계\n9\t${n}\t20\n2025학년도 1학기\n전필\t머신러닝\t3\tF\n전필\t인공지능 수학\t3\tC+\n2025학년도 2학기\n전필\t머신러닝\t3\tA0`;
  assert.deepEqual(parsePaste(ix, text(6), []).missed, [], "F와 재수강은 한 번만 센다");
  assert.match(parsePaste(ix, text(9), []).missed[0], /9학점인데 읽은 과목은 6학점/);
});

test("계획에 있던 과목에 성적표를 올리면 학점과 이름은 성적표를 따른다", () => {
  // 2학점이던 옛 교양필수가 3학점인 새 과목 자리에 들어가도 2학점으로 남아야 한다
  const { rows, oldGeneral } = parsePaste(ix, "2021학년도 1학기\n교필\t사고와 표현(읽기와 쓰기)\t2\tC+\n교필\t문제해결을 위한 코딩 첫 걸음\t2\tB0\n전필\t머신러닝\t3\tA0", ["T46"]);
  assert.equal(oldGeneral, true);
  const plan = safeDraft(ix, { track1: "T46", track2: "", career: "", now: "1-1" }).items;
  let n = 0;
  const done = mergePaste(plan, rows, () => `n${n++}`).filter((i) => i.done);
  assert.deepEqual(done.map((i) => [i.title, i.credits, i.grade]).sort(), [["머신러닝", 3, "A0"], ["문제해결을 위한 코딩 첫 걸음", 2, "B0"], ["사고와 표현(읽기와 쓰기)", 2, "C+"]]);
  assert.equal(new Set(done.map((i) => i.id)).size, 3);
  assert.equal(parsePaste(ix, "2025학년도 1학기\n전필\t머신러닝\t3\tA0", []).oldGeneral, false);
});
