import { useEffect, useMemo, useState } from "react";
import { whatIf } from "../shared/draft.ts";
import { isDept, summarize } from "../shared/plan.ts";
import { TOP, TRIALS, recommend, stability } from "../shared/recommend.ts";
import { safeDraft } from "../shared/safe.ts";
import { SEMS, type Track } from "../shared/types.ts";
import { api, createMap, current, ix, pairName, tags, toast, track, trackName, useStore } from "./store.ts";
import { Empty, TrackSelect, go, useRoute } from "./ui.tsx";
import { Programs } from "./Programs.tsx";

const TABS = [["", "나에게 맞는 트랙"], ["compare", "조합 비교"], ["switch", "트랙 바꿔보기"], ["programs", "MD·특별과정"]];
export function Tracks() {
  const [path] = useRoute(), tab = path.split("/")[1] ?? "";
  return (
    <div className="page">
      <div className="page-head"><h1>트랙 찾기</h1></div>
      <nav className="subtabs" aria-label="트랙 찾기 메뉴">{TABS.map(([k, n]) => <a key={k} href={`#/tracks${k ? "/" + k : ""}`} aria-current={tab === k ? "page" : undefined}>{n}</a>)}</nav>
      {tab === "compare" ? <Compare /> : tab === "switch" ? <Switch /> : tab === "programs" ? <Programs /> : <Find />}
    </div>
  );
}
interface Pairs { min: number; pairs: { a: string; b: string; n: number; demo: number }[] }
function Find() {
  const st = useStore();
  const [picks, setPicks] = useState<string[]>([]), [codes, setCodes] = useState<string[]>([]), [career, setCareer] = useState(""), [pairs, setPairs] = useState<Pairs | null>(null);
  useEffect(() => { track("트랙 추천"); api<Pairs>("GET", "/insights/pairs").then(setPairs, () => {}); }, []);
  const done = st.record.map((i) => i.code).filter((c): c is string => !!c);
  const list = useMemo(() => recommend(ix, tags, picks, career, done, codes), [picks, codes, career, st.record]);
  const firm = useMemo(() => stability(ix, tags, picks, career, done, codes), [picks, codes, career, st.record]);
  const asked = picks.length > 0 || codes.length > 0 || career.trim().length > 1;
  return (
    <div className="find">
      <section>
        <h2>끌리는 일을 4개까지 골라 주세요</h2>
        <div className="picks">{tags.interests.map((i) => { const on = picks.includes(i.id); return <button key={i.id} aria-pressed={on} disabled={!on && picks.length >= 4} onClick={() => setPicks(on ? picks.filter((p) => p !== i.id) : [...picks, i.id])}>{i.label}</button>; })}</div>
        <h2 className="riasec">고용24 검사를 했다면 흥미 유형도 골라 주세요</h2>
        <p className="muted small">직업선호도검사 결과에 나온 유형을 2개까지 고를 수 있어요. 검사를 안 했다면 건너뛰어도 돼요.</p>
        <div className="picks">{tags.types.map(([c, n, d]) => { const on = codes.includes(c); return <button key={c} aria-pressed={on} title={d} disabled={!on && codes.length >= 2} onClick={() => setCodes(on ? codes.filter((x) => x !== c) : [...codes, c])}>{n} {c}</button>; })}</div>
        <label className="field">생각해 둔 직업이나 분야<input value={career} maxLength={40} onChange={(e) => setCareer(e.target.value)} placeholder="예: 마케팅, 공무원, 게임" /></label>
        {done.length > 0 && <p className="muted">이수한 과목 {done.length}개도 함께 반영해요.</p>}
        <p className="muted small">{tags.note.split(". ")[0]}. 결과는 출발점으로만 쓰고, 결정하기 전에 학과 상담을 받아 보세요.</p>
      </section>
      <section aria-live="polite">
        <h2>어울리는 트랙</h2>
        {!asked && !list.length ? <Empty>왼쪽에서 하나만 골라도 바로 결과가 나와요.</Empty> : !list.length ? <Empty>딱 맞는 트랙을 찾지 못했어요. 다른 관심사를 골라 보세요.</Empty> : <><ol className="matches">{list.slice(0, TOP).map((m) => <li key={m.track.id}>
          <div><b>{m.track.name}</b><small>{ix.catalog.colleges[m.track.college]}</small><ul>{m.reasons.map((r) => <li key={r}>{r}</li>)}</ul><Firm n={firm.get(m.track.id) ?? 0} /></div>
          <a className="btn small" href={`#/tracks/compare?a=${m.track.id}${list.find((x) => x !== m) ? `&b=${list.find((x) => x !== m)!.track.id}` : ""}`}>조합 보기</a></li>)}</ol><p className="muted small">관심사 점수는 개발팀이 정한 값이라 틀릴 수 있어요. 그래서 점수와 비중을 {TRIALS}번 바꿔 다시 계산하고, 그래도 이 목록에 남는 횟수를 함께 보여 줘요. 적성이 맞을 확률은 아니에요.</p></>}
        {pairs && pairs.pairs.length > 0 && <><h2>다른 학생들이 많이 고른 조합{pairs.pairs.some((p) => p.demo) && <span className="tag line">시연 데이터 포함</span>}</h2><ul className="pairs">{pairs.pairs.slice(0, 6).map((p) => <li key={p.a + p.b}><a href={`#/tracks/compare?a=${p.a}&b=${p.b}`}>{trackName(p.a)} + {trackName(p.b)}</a><span>{p.n}명</span></li>)}</ul><p className="muted small">{pairs.min}명 이상 고른 조합만 보여 줘요.</p></>}
      </section>
    </div>
  );
}

const Firm = ({ n }: { n: number }) => <p className={"firm " + (n >= 90 ? "hi" : n >= 60 ? "mid" : "lo")}>{n >= 90 ? "추천 근거가 뚜렷해요" : n >= 60 ? "기준에 따라 달라질 수 있어요" : "참고로만 보세요"}<span>{TRIALS}번 중 {n}번 유지</span></p>;

const names = (t: Track | undefined, ty: string[]) => (t?.courses ?? []).filter((c) => ty.includes(c.type)).map((c) => ix.course(c.code).name);
function Compare() {
  const st = useStore(), [, q] = useRoute(), mine = st.maps.find((m) => m.id === st.cur);
  const [pairs, setPairs] = useState<[string, string][]>(() => [[q.get("a") ?? mine?.track1 ?? "", q.get("b") ?? mine?.track2 ?? ""], ["", ""]]);
  useEffect(() => { if (q.get("a")) setPairs((p) => [[q.get("a")!, q.get("b") ?? ""], ...p.slice(1)]); }, [q.get("a"), q.get("b")]);
  useEffect(() => { track("트랙 비교"); }, []);
  const set = (k: number, j: 0 | 1, v: string) => setPairs(pairs.map((p, i) => (i === k ? (j ? [p[0], v] : [v, p[1] === v ? "" : p[1]]) : p) as [string, string]));
  const col = pairs.map(([a, b]) => {
    const A = ix.tracks.get(a), B = ix.tracks.get(b);
    const shared = A && B ? A.courses.filter((c) => ix.offer(b, c.code)).map((c) => ix.course(c.code).name) : [];
    return { A, B, shared };
  });
  const rows: [string, (c: (typeof col)[0]) => React.ReactNode][] = [
    ["졸업 후 진로", (c) => <Two c={c} f={(t) => <List l={[...new Set([...t.paths.map((p) => p.career), ...t.jobs])]} n={8} />} />],
    ["전공기초·필수 과목", (c) => <Two c={c} f={(t) => (t.source === "none" ? <span className="muted">학교 홈페이지에 과목표가 없어요</span> : <List l={names(t, ["전기", "전필"])} n={10} />)} />],
    ["배우는 묶음(모듈)", (c) => <Two c={c} f={(t) => (t.modules.length ? <List l={t.modules.map((m) => m.name)} n={9} /> : <span className="muted">모듈로 나뉘지 않은 트랙이에요</span>)} />],
    ["도움 되는 자격증", (c) => <Two c={c} f={(t) => (t.certs.length ? <List l={t.certs} n={4} /> : <span className="muted">학교 안내에 없어요</span>)} />],
    ["두 트랙에 겹치는 과목", (c) => (!c.A || !c.B ? "" : c.shared.length ? <><p>{c.shared.length}과목. 학점은 한쪽에서만 인정하는 것으로 계산해요.</p><List l={c.shared} n={8} /></> : "겹치는 과목이 없어 폭넓게 배워요.")],
    ["졸업요건", (c) => (!c.A ? "" : !c.B && isDept(c.A) ? "심화전공 78학점" : "트랙마다 39학점(기초 3 · 필수 15 · 선택 21), 합해서 78학점")],
  ];
  return (
    <div className="compare-wrap"><table className="compare"><thead><tr><th><span className="sr">항목</span></th>{pairs.map((p, k) => <th key={k} scope="col"><span className="cmp-h">조합 {k + 1}</span><TrackSelect label={`조합 ${k + 1} 제1트랙`} value={p[0]} onChange={(v) => set(k, 0, v)} /><TrackSelect label={`조합 ${k + 1} 제2트랙`} value={p[1]} not={p[0]} empty="제2트랙 고르기" onChange={(v) => set(k, 1, v)} /></th>)}</tr></thead>
      <tbody>{rows.map(([n, f]) => <tr key={n}><th scope="row">{n}</th>{col.map((c, k) => <td key={k}>{c.A || c.B ? f(c) : k === 1 && n === rows[0][0] ? <span className="muted">비교할 조합을 위에서 골라 주세요.</span> : ""}</td>)}</tr>)}
        <tr><th /> {pairs.map((p, k) => <td key={k}>{p[0] && <a className="btn" href={`#/new?a=${p[0]}&b=${p[1]}`}>이 조합으로 로드맵 만들기</a>}</td>)}</tr></tbody></table></div>
  );
}
const Two = ({ c, f }: { c: { A?: Track; B?: Track }; f: (t: Track) => React.ReactNode }) => <>{[c.A, c.B].filter((t): t is Track => !!t).map((t) => <div key={t.id} className="cmp"><b>{t.name}</b>{f(t)}</div>)}</>;
function List({ l, n }: { l: string[]; n: number }) {
  const [all, setAll] = useState(false);
  return <span>{(all ? l : l.slice(0, n)).join(", ")}{l.length > n && <> <button className="link" onClick={() => setAll(!all)}>{all ? "접기" : `외 ${l.length - n}개`}</button></>}</span>;
}

function Switch() {
  const st = useStore(), map = current(st);
  const [a, setA] = useState(map?.track1 ?? ""), [b, setB] = useState(map?.track2 ?? "");
  const w = useMemo(() => (map ? whatIf(ix, map, a, b) : null), [st.record, map?.track1, map?.track2, a, b]);
  if (!map || !w) return <Empty>먼저 로드맵을 만들면 지금까지 들은 과목으로 비교할 수 있어요. <a href="#/">로드맵 만들기</a></Empty>;
  const semLeft = Math.max(1, SEMS.length - SEMS.indexOf(st.now));
  const same = a === map.track1 && b === map.track2, gone = w.moved.filter((m) => m.to === "일반선택").reduce((x, m) => x + m.credits, 0);
  const total = (s: ReturnType<typeof summarize>) => s.zones.t1.done + s.zones.t2.done;
  const apply = () => { const d = safeDraft(ix, { track1: a, track2: b, career: map.career, now: st.now, keep: map.items }); if (!d.ok) { toast(`전환안이 자동 검사를 통과하지 못해 만들지 않았어요: ${d.blocked.join(", ")}`); return; } track("트랙 바꿔보기"); void createMap({ ...map, title: `${trackName(a)} 전환안`, track1: a, track2: b, items: d.items }).then(() => { toast("새 로드맵으로 만들었어요. 원래 로드맵은 그대로 있어요."); go(""); }, (e) => toast(e.message)); };
  return (
    <div className="switch">
      <p className="lead">트랙을 바꾸면 이미 들은 과목이 어디로 인정되는지 미리 계산해요. 지금 로드맵은 바뀌지 않아요.</p>
      <div className="switch-pick"><div><span className="flabel">지금</span><p>{pairName(map)}</p></div><div><span className="flabel">바꿀 조합</span><div className="two"><TrackSelect label="바꿀 제1트랙" value={a} onChange={(v) => { setA(v); if (v === b) setB(""); }} /><TrackSelect label="바꿀 제2트랙" value={b} not={a} empty="제2트랙 없음" onChange={setB} /></div></div></div>
      {!st.record.some((i) => i.kind === "course") ? <Empty>아직 이수로 표시한 과목이 없어 바뀌는 학점이 없어요. 로드맵에서 성적을 붙여 넣으면 정확히 비교할 수 있어요.</Empty> : same ? <Empty>바꿔 볼 트랙을 골라 주세요.</Empty> : <>
        <table className="plain wide"><thead><tr><th /><th>지금</th><th>바꾼 뒤</th></tr></thead><tbody>
          <tr><th scope="row">전공으로 인정되는 이수 학점</th><td>{total(w.before)}학점</td><td><b>{total(w.after)}학점</b></td></tr>
          <tr><th scope="row">졸업까지 남은 학점</th><td>{w.leftBefore}학점</td><td><b>{w.leftAfter}학점</b></td></tr>
          <tr><th scope="row">남은 {semLeft}학기 평균</th><td>{(w.leftBefore / semLeft).toFixed(1)}학점</td><td><b>{(w.leftAfter / semLeft).toFixed(1)}학점</b></td></tr></tbody></table>
        <p className={"verdict " + (w.leftAfter > w.leftBefore && w.leftAfter / semLeft > 18 ? "bad" : "")}>{w.leftAfter <= w.leftBefore ? `졸업까지 들을 학점이 늘지 않아요.${w.leftAfter / semLeft > 18 ? " 다만 지금도 학기 평균이 18학점을 넘어 계절학기가 필요해요." : ""}` : w.leftAfter / semLeft > 18 ? "한 학기 18학점으로는 남은 학기 안에 마치기 어려워요. 계절학기나 추가 학기를 함께 생각해야 해요." : `졸업까지 들을 학점이 ${w.leftAfter - w.leftBefore}학점 늘지만, 남은 학기 안에 마칠 수 있어요.`}{gone > 0 && ` 전공이던 ${gone}학점은 일반선택으로 바뀌어요.`}</p>
        {w.moved.length > 0 && <><h2>인정 영역이 바뀌는 과목</h2><table className="plain"><thead><tr><th>과목</th><th>학점</th><th>지금</th><th>바꾼 뒤</th></tr></thead><tbody>{w.moved.map((m) => <tr key={m.id}><td>{m.title}</td><td>{m.credits}</td><td>{m.from}</td><td>{m.to}</td></tr>)}</tbody></table></>}
        {w.required.length > 0 && <p>새로 들어야 하는 전공기초: {w.required.join(", ")}</p>}
        <p className="muted small">트랙 변경은 3~7학기에 신청할 수 있고, 바꾸면 이전 트랙의 전공 학점은 일반선택으로 바뀝니다. 선발 인원이나 성적 조건이 있는 트랙도 있으니 학과에 확인하세요. <a href="https://www.hansung.ac.kr/hansung/6218/subview.do" target="_blank" rel="noreferrer">전공 이수 안내</a></p>
        <button className="btn main" onClick={apply}>이 조합으로 새 로드맵 만들기</button></>}
    </div>
  );
}
