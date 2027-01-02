import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "../server/app.ts";
import { openDb } from "../server/db.ts";

const db = openDb(":memory:");
const server = createApp({ db, adminKey: "test-key" });
let base = "";
before(() => new Promise<void>((r) => server.listen(0, () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; r(); })));
after(() => { server.close(); server.closeAllConnections(); db.close(); });

function client() {
  let cookie = "";
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + path, { method, headers: { ...(method === "GET" ? {} : { "Content-Type": "application/json" }), cookie, ...headers }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    const c = r.headers.getSetCookie().map((x) => x.split(";")[0]);
    if (c.length) cookie = c.join("; ");
    const t = await r.text();
    return { status: r.status, data: t.startsWith("{") ? JSON.parse(t) : t };
  };
}
const item = { id: "a", kind: "course", sem: "2-1", title: "자료구조", credits: 3, code: "V020002" };

test("가입·저장·다른 기기 이어하기·충돌 감지", async () => {
  const a = client(), b = client();
  assert.equal((await a("GET", "/me")).status, 401);
  const s = await a("POST", "/session", { now: "2-1" });
  assert.match(s.data.code, /^(\w{4}-){3}\w{4}$/);
  const m = (await a("POST", "/roadmaps", { title: "하나", track1: "T02", items: [item, { ...item, id: "d", done: true }] })).data;
  assert.equal(m.rep, true);
  assert.equal(m.items.length, 1, "이수 과목은 로드맵이 아니라 이수내역에 저장된다");
  assert.equal((await a("PUT", "/me", { record: [{ ...item, id: "d", grade: "A+" }], now: "2-2", version: 1 })).data.version, 2);
  const back = await b("POST", "/session/resume", { code: s.data.code.toLowerCase().replaceAll("-", " ") });
  assert.equal(back.data.me.record[0].grade, "A+");
  assert.equal((await b("PUT", `/roadmaps/${m.id}`, { ...m, title: "둘" })).status, 200);
  assert.equal((await a("PUT", `/roadmaps/${m.id}`, { ...m, title: "셋" })).status, 409);
  assert.equal((await b("POST", "/session/resume", { code: "AAAA-AAAA-AAAA-AAAA" })).status, 404);
});

test("남의 로드맵은 읽거나 고치거나 지울 수 없다", async () => {
  const a = client(), b = client();
  await a("POST", "/session"); await b("POST", "/session");
  const m = (await a("POST", "/roadmaps", { title: "비공개", items: [item] })).data;
  assert.equal((await b("GET", `/explore/${m.id}`)).status, 404);
  assert.equal((await b("PUT", `/roadmaps/${m.id}`, m)).status, 404);
  await b("DELETE", `/roadmaps/${m.id}`);
  assert.equal((await a("GET", "/me")).data.roadmaps.length, 1);
});

test("공개 로드맵에는 성적·이수 여부·학기 목표가 나가지 않는다", async () => {
  const a = client(), b = client();
  await a("POST", "/session");
  await a("PUT", "/me", { record: [{ ...item, grade: "C0" }], version: 1 });
  const m = (await a("POST", "/roadmaps", { title: "공개해요", career: "분석가", track1: "T02", goals: { "2-1": "비밀 목표", why: "비밀 이유", ask: "비밀 질문", x: "버림" }, items: [] })).data;
  await a("PUT", `/roadmaps/${m.id}`, { ...m, public: true });
  assert.deepEqual(Object.keys(m.goals), ["2-1", "why", "ask"]);
  const r = await b("GET", `/explore/${m.id}`);
  assert.equal(r.data.items[0].title, "자료구조");
  assert.doesNotMatch(JSON.stringify(r.data), /C0|grade|done|비밀/);
  assert.equal((await b("GET", "/explore?q=" + encodeURIComponent("빅데이터"))).data.list.length, 1);
  assert.equal((await b("GET", "/explore?q=%25")).data.list.length, 0);
});

test("잘못된 입력을 거절한다", async () => {
  const a = client();
  await a("POST", "/session");
  assert.equal((await a("POST", "/roadmaps", { items: [{ ...item, sem: "9-9" }] })).status, 400);
  assert.equal((await a("POST", "/roadmaps", { items: [item, item] })).status, 400);
  assert.equal((await a("POST", "/roadmaps", { after: "가".repeat(200_000) })).status, 413);
  assert.equal((await a("POST", "/roadmaps", {}, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await a("POST", "/roadmaps", {}, { "sec-fetch-site": "cross-site" })).status, 403);
});

test("관리자 기능은 키가 있어야 쓰고, 5명 미만 묶음은 보이지 않는다", async () => {
  const a = client();
  assert.equal((await a("GET", "/admin/stats")).status, 401);
  assert.equal((await a("GET", "/admin/export.csv")).status, 401);
  assert.equal((await a("POST", "/admin/login", { key: "x" })).status, 401);
  assert.equal((await a("POST", "/admin/login", { key: "test-key" })).status, 200);
  const s = (await a("GET", "/admin/stats")).data;
  assert.equal(s.careers.length, 0);
  assert.ok(s.totals.이용자 >= 3);
  const up = await a("POST", "/admin/recommended", { title: "센터 추천", track1: "T01", items: [item] });
  assert.equal((await a("GET", "/explore")).data.list[0].id, up.data.id);
});

test("계정을 지우면 로드맵과 로그인도 함께 지워진다", async () => {
  const a = client();
  const { data } = await a("POST", "/session");
  await a("POST", "/roadmaps", { title: "지울 것" });
  await a("DELETE", "/me");
  assert.equal((await a("GET", "/me")).status, 401);
  assert.equal((await client()("POST", "/session/resume", { code: data.code })).status, 404);
  assert.equal(db.all("SELECT 1 FROM roadmaps WHERE title='지울 것'").length, 0);
});

test("졸업생 로드맵은 따로 찾고, 만들어 본 조합은 5명부터 보인다", async () => {
  const a = client();
  await a("POST", "/admin/login", { key: "test-key" });
  const up = await a("POST", "/admin/recommended", { title: "선배", track1: "T01", badge: "졸업생", after: "입사 후기", items: [item] });
  const only = (await a("GET", "/explore?badge=" + encodeURIComponent("졸업생"))).data.list;
  assert.deepEqual(only.map((r: { id: string }) => r.id), [up.data.id]);
  assert.equal((await a("GET", `/explore/${up.data.id}`)).data.after, "입사 후기");
  for (let i = 0; i < 5; i++) { const c = client(); await c("POST", "/session"); await c("POST", "/roadmaps", { title: "대표", track1: "T03", track2: "T04" }); await c("POST", "/roadmaps", { title: "시도", track1: "T05", track2: i < 4 ? "T06" : "T07" }); }
  await a("POST", "/count", { name: "트랙 추천" }); await a("POST", "/count", { name: "없는 기능" });
  const fresh = createApp({ db, adminKey: "k2" });
  await new Promise<void>((r) => fresh.listen(0, r));
  try {
    const url = `http://127.0.0.1:${(fresh.address() as AddressInfo).port}/api`;
    const cookie = (await fetch(url + "/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"key":"k2"}' })).headers.getSetCookie()[0].split(";")[0];
    const s = await (await fetch(url + "/admin/stats", { headers: { cookie } })).json() as { tried: { n: number; rep: number | null }[]; events: { name: string }[] };
    assert.deepEqual(s.tried.map((t) => [t.n, t.rep]), [[5, 5]], "4명이 만든 조합은 숨긴다");
    assert.ok(s.events.some((e) => e.name === "트랙 추천") && !s.events.some((e) => e.name === "없는 기능"));
  } finally { fresh.close(); fresh.closeAllConnections(); }
});

const note = { key: "V020002", title: "자료구조", sem: "2-1", works: [{ id: "w1", kind: "프로젝트", title: "길찾기", what: "비밀 내용", role: "탐색", link: "github.com/a/b" }], troubles: [{ id: "t1", problem: "느림", tried: "", fix: "힙", learned: "" }], exam: "트리", study: "", insight: "비밀 직관" };
test("과목 기록은 본인만 보고, 공개 로드맵에 나가지 않고, 계정과 함께 지워진다", async () => {
  const a = client(), b = client();
  assert.equal((await a("GET", "/notes")).status, 401);
  const { data } = await a("POST", "/session"); await b("POST", "/session");
  assert.notEqual(data.me.tag, (await b("GET", "/me")).data.tag);
  assert.equal((await a("PUT", "/notes", { note, version: 0 })).data.version, 1);
  assert.equal((await a("PUT", "/notes", { note, version: 0 })).status, 409);
  assert.equal((await a("PUT", "/notes", { note: { ...note, exam: "그래프" }, version: 1 })).data.version, 2);
  assert.equal((await a("PUT", "/notes", { note, version: 1 })).status, 409);
  assert.deepEqual((await a("GET", "/notes")).data.notes, [{ ...note, exam: "그래프", version: 2 }]);
  assert.deepEqual((await b("GET", "/notes")).data.notes, []);
  await b("DELETE", "/notes", { key: note.key });
  assert.equal((await a("GET", "/notes")).data.notes.length, 1);
  const m = (await a("POST", "/roadmaps", { title: "기록 있는 로드맵", track1: "T02", items: [item] })).data;
  await a("PUT", `/roadmaps/${m.id}`, { ...m, public: true });
  assert.doesNotMatch(JSON.stringify((await b("GET", `/explore/${m.id}`)).data), /비밀|insight|works/);
  await a("DELETE", "/me");
  assert.equal(db.all("SELECT 1 FROM notes").length, 0);
});

test("기록 형식이 틀리거나 너무 많으면 거절하고, 긴 글은 정한 길이까지만 받는다", async () => {
  const a = client(); await a("POST", "/session");
  for (const bad of [null, {}, { ...note, sem: "9-1" }, { ...note, title: " " }, { ...note, works: "x" }, { ...note, works: Array.from({ length: 11 }, (_, i) => ({ id: "w" + i })) }]) assert.equal((await a("PUT", "/notes", { note: bad })).status, 400);
  await a("PUT", "/notes", { note: { ...note, insight: "가".repeat(900) } });
  assert.equal((await a("GET", "/notes")).data.notes[0].insight.length, 500);
  for (let i = 1; i < 120; i++) await a("PUT", "/notes", { note: { ...note, key: "K" + i } });
  assert.equal((await a("PUT", "/notes", { note: { ...note, key: "K120" } })).status, 400);
  assert.equal((await a("PUT", "/notes", { note, version: 1 })).status, 200, "꽉 차도 있던 기록은 고칠 수 있다");
});

test("학번·비밀번호 가입·로그인·게스트 계정 전환·다중 로드맵 대표 선정이 동작한다", async () => {
  const a = client(), b = client();
  // 형식 검사
  assert.equal((await a("POST", "/auth/register", { studentId: "abc", password: "pass" })).status, 400);
  assert.equal((await a("POST", "/auth/register", { studentId: "2612345", password: "12" })).status, 400);

  // 게스트로 로드맵을 먼저 만든 뒤 학번 등록 시 기존 로드맵이 그대로 유지된다
  await a("POST", "/session", { now: "3-1" });
  const m1 = (await a("POST", "/roadmaps", { title: "1안 빅데이터", track1: "T02", track2: "T04", items: [item] })).data;
  const reg = await a("POST", "/auth/register", { studentId: "2612345", password: "mypassword" });
  assert.equal(reg.status, 200);
  assert.equal(reg.data.me.studentId, "2612345");
  assert.equal(reg.data.me.roadmaps.length, 1);

  // 중복 학번 가입 거절
  assert.equal((await b("POST", "/auth/register", { studentId: "2612345", password: "other" })).status, 409);

  // 틀린 비밀번호 거절 + 올바른 로그인 성공
  assert.equal((await b("POST", "/auth/login", { studentId: "2612345", password: "wrong" })).status, 401);
  const log = await b("POST", "/auth/login", { studentId: "2612345", password: "mypassword" });
  assert.equal(log.status, 200);
  assert.equal(log.data.me.studentId, "2612345");

  // 두 번째 로드맵을 만들고 대표 로드맵(별표) 전환
  const m2 = (await b("POST", "/roadmaps", { title: "2안 AI보안", track1: "T46", track2: "T47", items: [item] })).data;
  assert.equal(m2.rep, false);
  await b("POST", `/roadmaps/${m2.id}/rep`);
  const me = (await b("GET", "/me")).data;
  assert.equal(me.roadmaps[0].id, m2.id);
  assert.equal(me.roadmaps[0].rep, true);
  assert.equal(me.roadmaps[1].id, m1.id);
  assert.equal(me.roadmaps[1].rep, false);

  // 공개 로드맵에 학번이나 비밀번호 해시가 절대 노출되지 않는다
  await b("PUT", `/roadmaps/${m2.id}`, { ...m2, public: true });
  const pub = await client()("GET", `/explore/${m2.id}`);
  assert.doesNotMatch(JSON.stringify(pub.data), /2612345|mypassword|pw_hash|student_id/);
});

test("주소로 읽을 수 없는 요청이 와도 서버가 멈추지 않는다", async () => {
  const { connect } = await import("node:net");
  const port = (server.address() as AddressInfo).port;
  const raw = (path: string) => new Promise<string>((ok, no) => { const c = connect(port, "127.0.0.1", () => c.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)); let t = ""; c.on("data", (d) => { t += d; }); c.on("close", () => ok(t)); c.on("error", no); });
  for (const p of ["//", "///", "/\\\\", "//:80", "//evil", ":80", "*"]) assert.match(await raw(p), /^HTTP\/1\.1 \d{3}/, p);
  assert.equal((await client()("GET", "/health")).status, 200);
  assert.equal((await client()("GET", "/explore?page=0.01")).status, 200);
});
