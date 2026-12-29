import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../shared/plan.ts";
import { parsePaste, tidyOcr } from "../shared/paste.ts";

const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const read = (t: string) => parsePaste(ix, tidyOcr(ix, t), []);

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

test("이미지에서 흔히 잘못 읽는 글자를 과목표에 맞을 때만 바로잡는다", () => {
  const { rows } = read("2025학년도 1학기\n전선 _ㅅ료구조   \\/020002 ㅣ 3   8+\n교필 _시와 5\\/ 기초   GEN0926 3   BO\n선필교 _ 20대의 심리학   GENO0884 3   P\nMM 프로그라밍랩  \\/020004   3   (+\n전기  컴퓨터프로그래밍  616OOO1  3  A+");
  assert.deepEqual(rows.map((r) => [r.code, r.grade]), [["V020002", "B+"], ["GEN0926", "B0"], ["GEN0884", "P"], ["V020004", "C+"], ["CTE0001", "A+"]]);
  // 이름도 코드도 알아볼 수 없으면 지어내지 않는다
  assert.equal(read("2025학년도 1학기\nEE US FR   Z9990001  3  A+").rows[0]?.code === undefined || !ix.course(read("2025학년도 1학기\nEE US FR   Z9990001  3  A+").rows[0].code!), true);
});
