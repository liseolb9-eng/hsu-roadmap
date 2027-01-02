// 시연용 더미 데이터.  넣기: npm run seed:demo   지우기: npm run seed:demo -- --clear
// 모든 행에 demo=1이 붙고, 화면에는 '시연 데이터' 표시가 나온다. 실제 학생 자료가 아니다.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Index } from "../shared/plan.ts";
import { draft } from "../shared/draft.ts";
import { SEMS } from "../shared/types.ts";
import { homes } from "../shared/advisor.ts";
import { codeHash, newCode } from "./app.ts";
import { openDb } from "./db.ts";

const root = join(import.meta.dirname, "..");
const db = openDb(process.env.DB_PATH ?? join(root, "storage/app.db"));
const ix = new Index(JSON.parse(readFileSync(join(root, "data/catalog.json"), "utf8")));
db.run("DELETE FROM users WHERE demo=1");
db.run("DELETE FROM advisors WHERE demo=1");
if (!process.argv.includes("--clear")) {
  let x = 20270104;
  const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const T = (n: string) => ix.catalog.tracks.find((t) => t.name === n)!;
  const combos: [string, string, string, string, number][] = [
    ["빅데이터트랙", "산업공학트랙", "데이터 분석가", "SAP와 데이터 분석을 같이", 9], ["웹공학트랙", "UX/UI디자인트랙", "프론트엔드 개발자", "디자인도 아는 프론트엔드", 8],
    ["기업경영트랙", "비즈니스애널리틱스트랙", "마케팅 기획자", "숫자로 말하는 마케터", 7], ["공공행정트랙", "법&정책트랙", "7급 공무원", "행정직 준비하면서 졸업하기", 6],
    ["시각디자인트랙", "미디어디자인트랙", "브랜드 디자이너", "브랜드 디자인 집중", 6], ["지식정보문화트랙", "디지털인문정보학트랙", "디지털 큐레이터", "사서와 디지털 큐레이션", 5],
    ["국제무역트랙", "글로벌비즈니스트랙", "해외영업", "무역 자격증 먼저 따기", 5], ["전자트랙", "시스템반도체트랙", "반도체 설계 엔지니어", "반도체 설계로 취업", 5],
    ["역사문화큐레이션트랙", "역사콘텐츠트랙", "학예연구사", "학예사 준비 로드맵", 3], ["패션디자인트랙", "VMD·전시디자인트랙", "VMD", "매장을 만드는 디자이너", 3],
  ];
  const acts = JSON.parse(readFileSync(join(root, "data/activities.json"), "utf8")) as { extras: { name: string; points?: number }[] };
  const extras = acts.extras.filter((e) => e.points);
  let n = 0;
  db.tx(() => {
    for (const [a, b, career, title, count] of combos) for (let k = 0; k < count; k++) {
      const now = SEMS[Math.floor(rnd() * 7)], t = Date.now() - Math.floor(rnd() * 20) * 86400_000, uid = randomUUID();
      const t1 = T(a), t2 = T(b), pick = <V>(v: V[]) => v[Math.floor(rnd() * v.length)];
      const items = draft(ix, { track1: t1.id, track2: t2.id, career, now: "1-1", path1: t1.paths.length ? pick(t1.paths).career : undefined, path2: t2.paths.length ? pick(t2.paths).career : undefined });
      for (const s of SEMS) { const e = pick(extras); items.push({ id: randomUUID().slice(0, 8), kind: "extra", sem: s, title: e.name, credits: 0, points: e.points }); }
      const past = (s: string) => SEMS.indexOf(s) < SEMS.indexOf(now);
      const record = items.filter((i) => past(i.sem) && !i.open).map((i) => ({ ...i, done: true, ...(i.kind === "course" ? { grade: pick(["A+", "A0", "B+", "B0", "C+"]) } : {}) }));
      db.run("INSERT INTO users(id,code_hash,now,record,created,seen,demo) VALUES(?,?,?,?,?,?,1)", uid, codeHash(newCode()), now, JSON.stringify(record), t, t);
      db.run("INSERT INTO roadmaps(id,user_id,title,career,track1,track2,items,after,rep,public,badge,imports,demo,created,updated) VALUES(?,?,?,?,?,?,?,?,1,?,?,?,1,?,?)", "demo" + randomUUID().slice(0, 8), uid, title, career, t1.id, t2.id, JSON.stringify(items.filter((i) => !past(i.sem))), "", k < 1 ? 1 : 0, k === 0 && count >= 7 ? "우수" : "", k === 0 ? count * 2 : 0, t, t);
      // 만들어만 보고 정하지 않은 조합
      if (k % 2) { const [p, q] = n % 3 ? ["빅데이터트랙", "UX/UI디자인트랙"] : ["기업경영트랙", "영상·애니메이션디자인트랙"]; db.run("INSERT INTO roadmaps(id,user_id,title,career,track1,track2,demo,created,updated) VALUES(?,?,?,?,?,?,1,?,?)", "demo" + randomUUID().slice(0, 8), uid, "다른 조합", career, T(p).id, T(q).id, t, t); }
      n++;
    }
  });
  // 학부·학과마다 지어낸 교수 한 명. 실제 교수 명단은 관리자가 올린다
  console.log("예시 교수 코드 (교수님 화면: /#/advisor)");
  homes.forEach((h, i) => {
    const code = newCode(), name = `${"가나다라마바사아자차카타파하"[i % 14]}예시`;
    db.run("INSERT INTO advisors(id,name,unit,code_hash,demo,created) VALUES(?,?,?,?,1,?)", randomUUID(), name, h.id, codeHash(code), Date.now());
    console.log(`  ${code}  ${h.name} ${name} 교수`);
  });
  console.log(`시연용 이용자 ${n}명을 넣었습니다. 지우려면 npm run seed:demo -- --clear`);
} else console.log("시연 데이터를 지웠습니다.");
db.close();
