// 1,400명이 짧은 시간에 몰리는 상황을 흉내 낸다. 별도 임시 데이터베이스를 쓴다.  실행: npm run load
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent, request } from "node:http";
import { Index } from "../shared/plan.ts";
import { draft } from "../shared/draft.ts";

const USERS = 1400, CONC = 100, PORT = 8899, dir = mkdtempSync(join(tmpdir(), "roadmap-load-"));
const ix = new Index(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")));
const srv = spawn(process.execPath, [join(import.meta.dirname, "../server/index.ts")], { env: { ...process.env, PORT: String(PORT), DB_PATH: join(dir, "t.db"), ADMIN_KEY: "k" }, stdio: "ignore" });
const agent = new Agent({ keepAlive: true, maxSockets: CONC });
const times: Record<string, number[]> = {}; let errors = 0;
const call = (name: string, method: string, path: string, cookie = "", body?: unknown) => new Promise<{ status: number; cookie: string; data: any }>((ok, no) => {
  const t = performance.now(), s = body === undefined && method === "GET" ? undefined : JSON.stringify(body ?? {});
  const r = request({ agent, port: PORT, host: "127.0.0.1", method, path: "/api" + path, headers: { cookie, ...(s ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(s) } : {}) } }, (res) => {
    const p: Buffer[] = []; res.on("data", (c) => p.push(c)); res.on("end", () => { (times[name] ??= []).push(performance.now() - t); if (res.statusCode !== 200) errors++; ok({ status: res.statusCode!, cookie: (res.headers["set-cookie"]?.[0] ?? "").split(";")[0], data: JSON.parse(Buffer.concat(p).toString() || "{}") }); });
  });
  r.on("error", no); r.end(s);
});
for (let i = 0; ; i++) { try { await call("준비", "GET", "/health"); break; } catch { if (i > 50) throw new Error("서버가 켜지지 않음"); await new Promise((r) => setTimeout(r, 100)); } }
const tracks = ix.catalog.tracks.filter((t) => t.source !== "none"), start = performance.now();
let next = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (next < USERS) {
    const n = next++, a = tracks[n % tracks.length], b = tracks[(n * 7 + 1) % tracks.length];
    const { cookie } = await call("가입", "POST", "/session", "", { now: "1-1" });
    let m = (await call("로드맵 만들기", "POST", "/roadmaps", cookie, { title: "t" + n, career: "진로" + (n % 30), track1: a.id, track2: a === b ? "" : b.id, items: draft(ix, { track1: a.id, track2: a === b ? "" : b.id, career: "", now: "1-1" }) })).data;
    for (let k = 0; k < 5; k++) m = { ...m, public: n % 3 === 0, version: (await call("저장", "PUT", `/roadmaps/${m.id}`, cookie, { ...m, public: n % 3 === 0 })).data.version };
    await call("내 정보", "GET", "/me", cookie);
    await call("둘러보기", "GET", "/explore?q=" + encodeURIComponent("진로" + (n % 30)));
  }
}));
const sec = (performance.now() - start) / 1000;
const adm = await call("관리자", "POST", "/admin/login", "", { key: "k" });
await call("관리자 통계", "GET", "/admin/stats", adm.cookie);
console.log(`이용자 ${USERS}명, 동시 ${CONC}개, ${sec.toFixed(1)}초, 초당 ${Math.round(Object.values(times).flat().length / sec)}건, 오류 ${errors}건`);
for (const [k, v] of Object.entries(times)) { v.sort((x, y) => x - y); console.log(`${k.padEnd(8)} ${String(v.length).padStart(5)}건  중앙값 ${v[v.length >> 1].toFixed(1)}ms  95% ${v[Math.floor(v.length * 0.95)].toFixed(1)}ms  최대 ${v.at(-1)!.toFixed(1)}ms`); }
srv.kill(); agent.destroy(); setTimeout(() => { rmSync(dir, { recursive: true, force: true }); process.exit(errors ? 1 : 0); }, 500);
