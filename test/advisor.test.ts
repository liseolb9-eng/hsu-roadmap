import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createApp } from "../server/app.ts";
import { openDb } from "../server/db.ts";
import { hideGrades, homes, ownHomes, parseAdvisors } from "../shared/advisor.ts";
import type { Item } from "../shared/types.ts";

const db = openDb(":memory:"), server = createApp({ db, adminKey: "test-key" });
let base = "";
before(() => new Promise<void>((r) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; r(); })));
after(() => { server.close(); server.closeAllConnections(); db.close(); });
function client() {
  let cookie = "";
  return async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { ...(method === "GET" ? {} : { "Content-Type": "application/json" }), cookie }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    const c = r.headers.getSetCookie().map((x) => x.split(";")[0]);
    if (c.length) cookie = c.join("; ");
    return { status: r.status, data: JSON.parse(await r.text()) };
  };
}
const course = (id: string, grade?: string): Item => ({ id, kind: "course", sem: "1-1", title: "과목 " + id, credits: 3, done: true, ...(grade ? { grade } : {}) });
const letter = (advisorId: string, more = {}) => ({ advisorId, name: "홍길동", now: "2-1", title: "내 길", track1: "T46", items: [course("a", "A+"), course("f", "F"), { ...course("p"), done: false }], ask: "질문", gpa: false, ...more });
async function setup() {
  const adm = client(), stu = client(), prof = client(), other = client();
  await adm("POST", "/admin/login", { key: "test-key" });
  const { list } = (await adm("POST", "/admin/advisors", { list: [{ name: "김하나", unit: "T46" }, { name: "이둘", unit: "cse" }] })).data;
  await stu("POST", "/session", { now: "2-1" });
  assert.equal((await prof("POST", "/advisor/login", { code: list[0].code.toLowerCase() })).status, 200);
  assert.equal((await other("POST", "/advisor/login", { code: list[1].code })).status, 200);
  return { adm, stu, prof, other, one: list[0], two: list[1] };
}

test("모든 트랙은 학부·학과 한 곳에 속하고, 내 트랙이 속한 곳이 먼저 나온다", () => {
  const tracks = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")).tracks as { id: string; name: string }[];
  for (const t of tracks) assert.equal(homes.filter((h) => h.first.includes(t.id)).length, 1, t.name);
  assert.deepEqual(ownHomes({ track1: "T46", track2: "" }).map((h) => h.name), ["AI응용학과"]);
  assert.deepEqual(ownHomes({ track1: "T19", track2: "T02" }).map((h) => h.name), ["사회과학부", "컴퓨터공학부"]);
});
test("교수 명단 붙여넣기는 잘못된 줄을 알려 준다", () => {
  const r = parseAdvisors("홍길동, AI응용학과\n김한성\t컴퓨터 공학부\n\n박모름, 없는학과\n이름만");
  assert.deepEqual(r.list, [{ name: "홍길동", unit: "T46" }, { name: "김한성", unit: "cse" }]);
  assert.deepEqual(r.bad, ["박모름, 없는학과", "이름만"]);
});
test("보내고, 읽고, 피드백을 받고, 확인한다", async () => {
  const { stu, prof, one } = await setup();
  const { id } = (await stu("POST", "/letters", letter(one.id))).data;
  const box = (await prof("GET", "/advisor")).data;
  assert.equal(box.list.length, 1); assert.equal(box.list[0].name, "홍길동"); assert.equal(box.list[0].opened, false);
  const o = (await prof("POST", `/advisor/letters/${id}/open`)).data;
  assert.equal(o.doc.ask, "질문");
  assert.equal((await stu("GET", "/letters")).data.list[0].opened, true);
  assert.equal((await prof("POST", `/advisor/letters/${id}/reply`, { reply: " ", sent: o.sent })).status, 400);
  assert.equal((await prof("POST", `/advisor/letters/${id}/reply`, { reply: "좋아요", sent: o.sent })).status, 200);
  let l = (await stu("GET", "/letters")).data.list[0];
  assert.equal(l.reply, "좋아요"); assert.equal(l.seen, false);
  await stu("POST", `/letters/${id}/seen`);
  assert.equal((await stu("GET", "/letters")).data.list[0].seen, true);
  await prof("POST", `/advisor/letters/${id}/reply`, { reply: "고쳤어요", sent: o.sent });
  l = (await stu("GET", "/letters")).data.list[0];
  assert.equal(l.seen, false, "고친 피드백은 다시 새 피드백이다");
  await stu("POST", "/letters", letter(one.id));
  assert.equal((await stu("GET", "/letters")).data.list.length, 2, "답을 받은 뒤에 보내면 새 기록이 된다");
});
test("고른 교수만 읽고, 관리자에게는 건수만 보인다", async () => {
  const { adm, stu, prof, other, one } = await setup(), { id } = (await stu("POST", "/letters", letter(one.id))).data;
  assert.equal((await other("GET", "/advisor")).data.list.length, 0);
  assert.equal((await other("POST", `/advisor/letters/${id}/open`)).status, 404);
  assert.equal((await other("POST", `/advisor/letters/${id}/reply`, { reply: "x", sent: 0 })).status, 404);
  assert.equal((await stu("GET", "/advisor")).status, 401, "학생은 교수 화면을 열 수 없다");
  assert.equal((await client()("GET", "/advisors")).status, 401);
  const stranger = client(); await stranger("POST", "/session");
  assert.equal((await stranger("GET", "/letters")).data.list.length, 0);
  await stranger("DELETE", `/letters/${id}`);
  assert.equal((await prof("GET", "/advisor")).data.list.length, 1, "남이 보낸 것은 거둘 수 없다");
  const seen = JSON.stringify((await adm("GET", "/admin/advisors")).data);
  assert.ok(!seen.includes("홍길동") && !seen.includes("질문")); assert.equal((await stu("GET", "/admin/advisors")).status, 401);
});
test("성적을 빼면 등급도 F 과목도 서버에 남지 않는다", async () => {
  assert.deepEqual(hideGrades([course("a", "A+"), course("f", "F")]), [course("a")]);
  const { stu, prof, one } = await setup(), { id } = (await stu("POST", "/letters", letter(one.id))).data;
  const open = async () => (await prof("POST", `/advisor/letters/${id}/open`)).data.doc.items as Item[];
  assert.deepEqual((await open()).map((i) => [i.id, i.grade, !!i.done]), [["a", undefined, true], ["p", undefined, false]]);
  await stu("POST", "/letters", letter(one.id, { gpa: true }));
  assert.deepEqual((await open()).map((i) => i.grade), ["A+", "F", undefined]);
});
test("답을 받기 전에 다시 보내면 바뀌고, 옛 내용에는 답할 수 없다. 거두면 교수에게서 사라진다", async () => {
  const { stu, prof, one } = await setup(), { id } = (await stu("POST", "/letters", letter(one.id))).data;
  const old = (await prof("POST", `/advisor/letters/${id}/open`)).data;
  await new Promise((r) => setTimeout(r, 3));
  assert.equal((await stu("POST", "/letters", letter(one.id, { ask: "새 질문" }))).data.id, id);
  assert.equal((await prof("POST", `/advisor/letters/${id}/reply`, { reply: "옛 답", sent: old.sent })).status, 409);
  await stu("DELETE", `/letters/${id}`);
  assert.equal((await prof("GET", "/advisor")).data.list.length, 0);
  assert.equal((await stu("POST", "/letters", letter(one.id, { name: " " }))).status, 400);
  assert.equal((await stu("POST", "/letters", letter("없음"))).status, 404);
});
test("코드를 새로 만들거나 명단에서 빼면 이전 기기가 나가고, 학생의 피드백은 남는다", async () => {
  const { adm, stu, prof, one } = await setup(), { id } = (await stu("POST", "/letters", letter(one.id))).data;
  const o = (await prof("POST", `/advisor/letters/${id}/open`)).data;
  await prof("POST", `/advisor/letters/${id}/reply`, { reply: "남을 답", sent: o.sent });
  const { code } = (await adm("POST", `/admin/advisors/${one.id}`, {})).data;
  assert.equal((await prof("GET", "/advisor")).status, 401);
  assert.equal((await prof("POST", "/advisor/login", { code: one.code })).status, 404);
  assert.equal((await prof("POST", "/advisor/login", { code })).status, 200);
  await adm("POST", `/admin/advisors/${one.id}`, { remove: true });
  assert.equal((await prof("GET", "/advisor")).status, 401);
  assert.ok(!(await stu("GET", "/advisors")).data.list.some((a: { id: string }) => a.id === one.id));
  assert.equal((await stu("GET", "/letters")).data.list[0].reply, "남을 답");
  assert.equal((await stu("POST", "/letters", letter(one.id))).status, 404);
});
test("계정을 지우면 보낸 로드맵도 지워진다", async () => {
  const { stu, prof, one } = await setup();
  await stu("POST", "/letters", letter(one.id)); await stu("DELETE", "/me");
  assert.equal((await prof("GET", "/advisor")).data.list.length, 0);
});
