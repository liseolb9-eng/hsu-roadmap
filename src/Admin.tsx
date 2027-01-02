import { useEffect, useState } from "react";
import { homeName, homes, parseAdvisors, type Advisor } from "../shared/advisor.ts";
import type { Item } from "../shared/types.ts";
import { api, ix, newId, pairName, systemOf } from "./store.ts";
import type { CardData } from "./Explore.tsx";
import { Empty } from "./ui.tsx";

interface Stats { totals: Record<string, number>; demand: { sem: string; code: string; title: string; n: number }[]; pairs: { a: string; b: string; n: number }[]; tried: { a: string; b: string; n: number; rep: number | null }[]; events: { day: string; name: string; count: number }[]; careers: { name: string; n: number }[]; now: { name: string; n: number }[]; min: number; demo: number }
export function Admin() {
  const [s, setS] = useState<Stats | null>(null), [key, setKey] = useState(""), [err, setErr] = useState(""), [boot, setBoot] = useState(true);
  const load = () => api<Stats>("GET", "/admin/stats").then(setS);
  useEffect(() => { load().catch(() => {}).finally(() => setBoot(false)); }, []);
  if (boot) return null;
  if (!s) return <main className="page admin-login"><h1>관리자</h1><form onSubmit={(e) => { e.preventDefault(); api("POST", "/admin/login", { key }).then(load).catch((x) => setErr(x.message)); }}><label className="field">관리자 키<input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" /></label>{err && <p className="err" role="alert">{err}</p>}<button className="btn main">들어가기</button></form><p className="muted">서버의 ADMIN_KEY 값이에요. 정하지 않았다면 서버를 켤 때 화면에 나온 키를 쓰세요.</p></main>;
  return (
    <main className="page admin">
      <div className="page-head"><h1>관리자</h1><div className="row"><a className="btn" href="#/">학생 화면</a><a className="btn main" href="/api/admin/export.csv">통계 내려받기 (CSV)</a></div></div>
      {s.demo > 0 && <p className="note">시연용 이용자 {s.demo}명이 통계에 들어 있어요. 서버에서 npm run seed:demo -- --clear 를 실행하면 지워집니다.</p>}
      <dl className="tiles">{Object.entries(s.totals).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.toLocaleString()}</dd></div>)}</dl>
      <p className="muted">개인을 알아볼 수 없도록 {s.min}명 이상 모인 항목만 보여 줘요. 1분마다 새로 계산해요.</p>
      <div className="cols">
        <Rank title="다음 학기 수강 예정" note="대표 로드맵에 다음 학기로 담긴 과목이에요. 분반과 개설 과목을 정할 때 참고하세요." rows={s.demand.map((d) => [`${d.title}`, d.n, d.sem])} />
        <Rank title="트랙 조합" note="대표 로드맵 기준" rows={s.pairs.map((p) => [`${p.a} + ${p.b}`, p.n])} />
        <Rank title="희망 진로" note="학생이 적은 글 그대로 묶었어요." rows={s.careers.map((c) => [c.name, c.n])} />
        <Rank title="현재 학기" note="" rows={s.now.map((c) => [c.name, c.n])} />
      </div>
      <Usage events={s.events} />
      <section><h2>만들어 본 조합과 정한 조합</h2><p className="muted small">여러 번 만들어 보지만 대표로 정하지 않는 조합을 위에 놓았어요. 학생이 망설이는 조합에 상담이나 비교과를 더할 때 참고하세요. 지운 로드맵은 빠져요.</p>
        {s.tried.length ? <div className="scroll"><table className="plain"><thead><tr><th>조합</th><th>만들어 본 학생</th><th>대표로 정한 학생</th></tr></thead><tbody>{s.tried.slice(0, 10).map((p) => <tr key={p.a + p.b}><td>{p.a} + {p.b}</td><td>{p.n}명</td><td>{p.rep === null ? `${s.min}명 미만` : `${p.rep}명`}</td></tr>)}</tbody></table></div> : <Empty>아직 5명 이상 모인 조합이 없어요.</Empty>}</section>
      <Advisors /><Manage /><Upload />
    </main>
  );
}
/** 날짜별 이용 횟수. 누가 썼는지는 서버에도 남지 않는다 */
function Usage({ events }: { events: Stats["events"] }) {
  const days = [...new Set(events.map((e) => e.day))].sort().slice(-7), names = [...new Set(events.map((e) => e.name))];
  const n = (d: string, k: string) => events.find((e) => e.day === d && e.name === k)?.count ?? 0;
  const sum = (k: string) => days.reduce((a, d) => a + n(d, k), 0);
  return <section><h2>기능별 이용 횟수</h2><p className="muted small">최근 이용한 7일이에요. 누가 썼는지는 저장하지 않고 횟수만 세요. 전체 기간은 CSV에 있어요.</p>
    {days.length ? <div className="scroll"><table className="plain"><thead><tr><th>기능</th>{days.map((d) => <th key={d}>{Number(d.slice(5, 7))}/{Number(d.slice(8))}</th>)}<th>합계</th></tr></thead><tbody>{names.sort((a, b) => sum(b) - sum(a)).map((k) => <tr key={k}><th scope="row">{k}</th>{days.map((d) => <td key={d}>{n(d, k) || "-"}</td>)}<td><b>{sum(k)}</b></td></tr>)}</tbody></table></div> : <Empty>아직 이용 기록이 없어요.</Empty>}</section>;
}
function Rank({ title, note, rows }: { title: string; note: string; rows: [string, number, string?][] }) {
  const [all, setAll] = useState(false), max = Math.max(1, ...rows.map((r) => r[1]));
  return <section><h2>{title}</h2>{note && <p className="muted small">{note}</p>}{rows.length ? <><table className="hbars"><tbody>{(all ? rows : rows.slice(0, 8)).map((r) => <tr key={r[0] + r[2]}><th scope="row">{r[0]}{r[2] && <small> {r[2]}</small>}</th><td><i style={{ width: `${(r[1] / max) * 100}%` }} /></td><td className="n">{r[1]}명</td></tr>)}</tbody></table>{rows.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? "접기" : `${rows.length - 8}개 더 보기`}</button>}</> : <Empty>아직 5명 이상 모인 항목이 없어요.</Empty>}</section>;
}
/** 지도교수 명단. 상담 내용은 관리자에게도 보이지 않고 몇 건인지만 나온다 */
function Advisors() {
  const [list, setList] = useState<(Advisor & { got: number; done: number })[]>([]), [text, setText] = useState(""), [msg, setMsg] = useState(""), [codes, setCodes] = useState<{ name: string; unit: string; code: string }[]>([]);
  const load = () => api<{ list: typeof list }>("GET", "/admin/advisors").then((d) => setList(d.list), (e) => setMsg(e.message));
  useEffect(() => { void load(); }, []);
  const add = async () => {
    const r = parseAdvisors(text);
    if (r.bad.length) return setMsg(`이름과 학부·학과를 확인해 주세요: ${r.bad.slice(0, 3).join(" / ")}${r.bad.length > 3 ? ` 외 ${r.bad.length - 3}줄` : ""}`);
    try { const d = await api<{ list: typeof codes }>("POST", "/admin/advisors", { list: r.list }); setCodes(d.list); setText(""); setMsg(`${d.list.length}명을 등록했어요.`); await load(); } catch (e) { setMsg((e as Error).message); }
  };
  const renew = (a: Advisor) => { if (confirm(`${a.name} 교수님의 코드를 새로 만들까요? 지금 코드는 쓸 수 없게 돼요.`)) void api<{ code: string }>("POST", `/admin/advisors/${a.id}`, {}).then((d) => { setCodes([{ ...a, code: d.code }]); setMsg(""); }, (e) => setMsg(e.message)); };
  const drop = (a: Advisor) => { if (confirm(`${a.name} 교수님을 명단에서 뺄까요? 학생이 이미 받은 피드백은 남아요.`)) void api("POST", `/admin/advisors/${a.id}`, { remove: true }).then(load, (e) => setMsg(e.message)); };
  return <section><h2>지도교수 명단</h2><p className="muted small">한 줄에 한 분씩 ‘이름, 학부·학과’를 넣으면 교수님마다 코드가 나와요. 학생이 보낸 내용은 그 교수님만 볼 수 있고, 여기에는 몇 건인지만 나와요.</p>
    <textarea rows={4} aria-label="지도교수 명단" value={text} onChange={(e) => setText(e.target.value)} placeholder={"홍길동, AI응용학과\n김한성, 컴퓨터공학부"} /><p className="muted small">쓸 수 있는 학부·학과: {homes.map((h) => h.name).join(", ")}</p>
    <div className="row"><button className="btn main" disabled={!text.trim()} onClick={() => void add()}>등록하고 코드 만들기</button></div>{msg && <p role="status">{msg}</p>}
    {codes.length > 0 && <div className="note"><b>코드는 지금만 보여요. 교수님께 이 주소와 함께 전해 주세요: {location.origin}/#/advisor</b><p className="pre">{codes.map((c) => `${c.name} (${homeName(c.unit)})  ${c.code}`).join("\n")}</p></div>}
    {list.length > 0 && <div className="scroll"><table className="plain"><thead><tr><th>이름</th><th>학부·학과</th><th>받은 로드맵</th><th>피드백 보냄</th><th /></tr></thead><tbody>{list.map((a) => <tr key={a.id}><td>{a.name}{a.demo && <span className="tag line">예시</span>}</td><td>{homeName(a.unit)}</td><td>{a.got}</td><td>{a.done}</td><td><button className="link" onClick={() => renew(a)}>코드 새로 만들기</button> <button className="link" onClick={() => drop(a)}>명단에서 빼기</button></td></tr>)}</tbody></table></div>}</section>;
}
function Manage() {
  const [q, setQ] = useState(""), [list, setList] = useState<CardData[]>([]), [msg, setMsg] = useState("");
  const load = () => api<{ list: CardData[] }>("GET", `/admin/roadmaps?q=${encodeURIComponent(q)}`).then((d) => setList(d.list), (e) => setMsg(e.message));
  useEffect(() => { void load(); }, [q]);
  const act = (id: string, b: object) => void api("POST", `/admin/roadmaps/${id}`, b).then(load, (e) => setMsg(e.message));
  return <section><h2>공개 로드맵 관리</h2><p className="muted small">추천이나 우수로 표시하면 로드맵 광장 맨 위에 나와요. 부적절한 내용은 공개를 끌 수 있어요.</p><input type="search" aria-label="공개 로드맵 검색" placeholder="제목이나 진로로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />{msg && <p className="err">{msg}</p>}
    <div className="scroll"><table className="plain"><thead><tr><th>제목</th><th>진로</th><th>트랙</th><th>가져감</th><th>표시</th><th /></tr></thead><tbody>{list.map((r) => <tr key={r.id}><td><a href={`#/explore/${r.id}`}>{r.title}</a>{r.demo && <span className="tag line">시연</span>}</td><td>{r.career}</td><td>{pairName(r)}</td><td>{r.imports}</td><td><select aria-label={`${r.title} 표시`} value={r.badge} onChange={(e) => act(r.id, { badge: e.target.value })}><option value="">없음</option><option>졸업생</option><option>추천</option><option>우수</option></select></td><td><button className="link" onClick={() => act(r.id, { hide: true })}>공개 끄기</button></td></tr>)}</tbody></table></div></section>;
}
const SAMPLE = "제목,희망진로,제1트랙,제2트랙\n데이터 분석가 추천 로드맵,데이터 분석가,빅데이터트랙,산업공학트랙\n학기,구분,이름,포인트\n1-1,교과,컴퓨터프로그래밍,\n2-1,교과,자료구조,\n2-2,비교과,진로멘토링,30\n3-2,스펙 쌓기,인턴십,\n,졸업 후,1년 차에 데이터 분석 직무로 입사";
/** 엑셀에서 저장한 CSV로 추천 로드맵을 올린다 */
function Upload() {
  const [text, setText] = useState(""), [msg, setMsg] = useState(""), [grad, setGrad] = useState(false), [ok, setOk] = useState(false);
  const send = async () => {
    try {
      const rows = text.trim().split(/\r?\n/).map((l) => l.split(/,|\t/).map((c) => c.trim().replace(/^"|"$/g, "")));
      const [, info, , ...list] = rows;
      if (!info || !list.length) throw new Error("예시와 같은 순서로 넣어 주세요.");
      const id = (n = "") => ix.catalog.tracks.find((t) => t.name === n || t.name === n + "트랙")?.id ?? "";
      const t1 = id(info[2]), t2 = id(info[3]);
      if (!t1) throw new Error(`제1트랙 '${info[2]}'을 찾을 수 없어요.`);
      const KIND: Record<string, Item["kind"]> = { 교과: "course", 비교과: "extra", "스펙 쌓기": "external", 학사제도: "system", 교외활동: "external" };
      const unknown: string[] = [];
      const after = list.filter((r) => r[1] === "졸업 후").map((r) => r.slice(2).join(", ").replace(/[, ]+$/, "")).join("\n");
      const items = list.filter((r) => r[2] && r[1] !== "졸업 후").map((r): Item => {
        const kind = r[1] === "스펙 쌓기" && systemOf(r[2]) ? "system" : KIND[r[1]];
        if (!kind || !/^[1-4]-[12]$/.test(r[0])) throw new Error(`'${r.join(",")}' 줄의 학기나 구분을 확인해 주세요.`);
        const flat = r[2].replace(/\s/g, "");
        const find = (l: { code: string }[] = []) => l.find((o) => ix.course(o.code).name.replace(/\s/g, "") === flat)?.code;
        const code = kind === "course" ? find(ix.tracks.get(t1)?.courses) ?? find(ix.tracks.get(t2)?.courses) ?? find(ix.catalog.general) : undefined;
        if (kind === "course" && !code) unknown.push(r[2]);
        return { id: newId(), kind, sem: r[0], title: r[2], credits: kind === "course" ? (code ? ix.course(code).credits : 3) : 0, code, points: Number(r[3]) || undefined };
      });
      await api("POST", "/admin/recommended", { title: info[0], career: info[1], track1: t1, track2: t2, items, after, badge: grad ? "졸업생" : "추천" });
      setMsg(`올렸어요.${unknown.length ? ` 학교 목록에 없는 과목은 자유선택 3학점으로 넣었어요: ${unknown.join(", ")}` : ""}`);
    } catch (e) { setMsg((e as Error).message); }
  };
  return <section><h2>추천·졸업생 로드맵 올리기</h2><p className="muted small">엑셀에서 아래 모양으로 만든 표를 복사해 붙이거나 CSV 파일을 고르세요. 졸업생의 후기나 취업 과정은 ‘졸업 후’ 줄에 적으세요.</p>
    <div className="chips inline-chips" role="group" aria-label="올릴 종류"><button aria-pressed={!grad} onClick={() => setGrad(false)}>학과·센터 추천</button><button aria-pressed={grad} onClick={() => setGrad(true)}>졸업생 로드맵</button></div><textarea rows={9} aria-label="추천 로드맵 표" value={text} onChange={(e) => setText(e.target.value)} placeholder={SAMPLE} />
    {grad && <label className="pick"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />졸업생 본인에게 공개 동의를 받았고, 이름·학번·연락처를 뺐어요.</label>}
    <div className="row"><button className="btn main" disabled={!text.trim() || (grad && !ok)} onClick={() => void send()}>{grad ? "졸업생" : "추천"} 로드맵 올리기</button><label className="btn">CSV 파일 고르기<input type="file" accept=".csv,text/csv" hidden onChange={(e) => void e.target.files?.[0]?.text().then(setText)} /></label><button className="btn quiet" onClick={() => setText(SAMPLE)}>예시 넣기</button></div>{msg && <p role="status">{msg}</p>}</section>;
}
