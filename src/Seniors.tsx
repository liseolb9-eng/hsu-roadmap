import { useMemo, useState } from "react";
import data from "../data/seniors.json";
import { hintsBySem, nearSeniors, semOf, type Hint, type Near, type Senior, type Step } from "../shared/senior.ts";
import { SEMS, semName, type Item } from "../shared/types.ts";
import { activities, current, jobs, newId, setItems, track, trackName, useStore } from "./store.ts";
import { startDrag } from "./Board.tsx";
import { Empty, SemSelect, TrackSelect } from "./ui.tsx";

const list = data.list as Senior[], FIELDS = [...new Set(list.map((s) => s.field))], logs = list.filter((s) => s.log).length;

export const ExploreTabs = ({ at }: { at: "maps" | "seniors" }) => (
  <nav className="subtabs" aria-label="둘러보기"><a href="#/explore" aria-current={at === "maps" ? "page" : undefined}>로드맵</a><a href="#/explore/seniors" aria-current={at === "seniors" ? "page" : undefined}>선배가 걸어온 길</a></nav>
);

export function Seniors() {
  const st = useStore(), map = current(st);
  const [f, setF] = useState(""), [t, setT] = useState(""), [q, setQ] = useState(""), [n, setN] = useState(6), [to, setTo] = useState("");
  const sem = to > st.now ? to : st.now;
  const all = useMemo(() => nearSeniors(list, jobs, { track1: map?.track1, track2: map?.track2, career: map?.career }, trackName), [map?.track1, map?.track2, map?.career]);
  const hits = all.filter(({ s }) => (!f || s.field === f) && (!t || s.tracks.includes(t)) && (!q.trim() || [s.place, s.work, s.major, ...s.jobs, ...s.steps.map((x) => x.text)].join(" ").toLowerCase().includes(q.trim().toLowerCase())));
  const near = !f && !t && !q.trim() ? hits.filter((x) => x.score > 0) : [], rest = near.length ? hits.filter((x) => !x.score) : hits;
  const card = (x: Near) => <SeniorCard key={x.s.id} x={x} items={map ? map.items : null} now={st.now} sem={sem} />;
  const reset = () => setN(6);
  return (
    <div className="page">
      <ExploreTabs at="seniors" />
      <div className="page-head"><div><h1>선배가 걸어온 길</h1><p className="muted">취업하거나 시험에 합격한 선배 {list.length}명이 학교에 남긴 글에서 무엇을 언제 준비했는지만 짧게 옮겼어요.</p></div></div>
      <p className="note">합격한 사람의 글만 모은 것이라, 같은 활동을 한다고 합격한다는 뜻은 아니에요. {logs}명은 경험을 그때그때 적어 두라고 했어요. <a href="#/term">이번 학기</a>에서 과목별로 적을 수 있어요.</p>
      <div className="filters"><input type="search" aria-label="선배 찾기" placeholder="회사, 하는 일, 활동으로 찾기" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} /><TrackSelect label="트랙" value={t} empty="모든 트랙" onChange={(v) => { setT(v); reset(); }} /></div>
      <div className="chips inline-chips" role="group" aria-label="분야">{["", ...FIELDS].map((x) => <button key={x} aria-pressed={f === x} onClick={() => { setF(x); reset(); }}>{x || "전체"}</button>)}</div>
      {map && <label className="senior-to">몇 학년에 했는지 적히지 않은 활동은 <SemSelect label="담을 학기" value={sem} from={SEMS.indexOf(st.now)} onChange={setTo} />에 담기</label>}
      {near.length > 0 && <><h2>나와 가까운 선배 <small>{near.length}명</small></h2><ul className="seniors">{near.map(card)}</ul></>}
      {rest.length > 0 ? <>{near.length > 0 && <h2>다른 선배</h2>}<ul className="seniors">{rest.slice(0, n).map(card)}</ul>{rest.length > n && <button className="btn" onClick={() => setN(n + 12)}>{rest.length - n}명 더 보기</button>}</>
        : !near.length && <Empty>{t && !f && !q.trim() ? `${trackName(t)} 선배의 글은 아직 없어요.` : "조건에 맞는 선배가 없어요."} 조건을 줄여 보세요.</Empty>}
      <p className="muted small">출처: 한성대학교 대학일자리플러스센터 <a href={data.source} target="_blank" rel="noreferrer">취업 성공 수기</a>(로그인해야 볼 수 있어요). {data.checked.replaceAll("-", ".")}에 읽었어요. 이름, 나이, 학점, 시험 점수는 옮기지 않았고, 지금 트랙과의 연결은 개발팀이 정했어요.</p>
    </div>
  );
}

/** 처음 만든 초안 아래에 가까운 선배 두 명을 보여 준다. 가까운 선배가 없으면 아무것도 보이지 않는다 */
export function SeniorPeek({ track1, track2, career, now }: { track1: string; track2: string; career: string; now: string }) {
  const near = useMemo(() => nearSeniors(list, jobs, { track1, track2, career }, trackName).filter((x) => x.score > 1), [track1, track2, career]);
  if (!near.length) return null;
  return (
    <section className="senior-peek">
      <h2>비슷한 길을 간 선배는 이렇게 준비했어요</h2>
      <ul className="seniors">{near.slice(0, 2).map((x) => <SeniorCard key={x.s.id} x={x} items={null} now={now} sem={now} />)}</ul>
      <p className="muted small">시작한 뒤 <a href="#/explore/seniors">둘러보기의 ‘선배가 걸어온 길’</a>에서 {near.length > 2 ? `${near.length - 2}명을 더 보고, ` : ""}활동을 내 로드맵에 담을 수 있어요.</p>
    </section>
  );
}

const toItem = (p: Step): Omit<Item, "id" | "sem"> => {
  const e = activities.extras.find((a) => a.name === p.add);
  return { kind: e ? "extra" : "external", title: p.add!, credits: 0, ...(e?.points ? { points: e.points } : {}) };
};
const put = (items: Item[], p: Step, sem: string) => {
  setItems([...items, { ...toItem(p), id: newId(), sem }], `${semName(sem)}에 담았어요: ${p.add}`);
  track("선배 활동 담기");
};

/** 로드맵의 남은 학기마다 가까운 선배가 그때 한 일 */
export function useHints(map: { track1: string; track2: string; career: string }, now: string) {
  return useMemo(() => {
    const by = hintsBySem(nearSeniors(list, jobs, map, trackName), now), all = Object.values(by).flat();
    return { by, any: all.length > 0, loose: all.some((h) => h.p.when === "재학 중") };
  }, [map.track1, map.track2, map.career, now]);
}
export function HintCell({ hints, items, sem }: { hints: Hint[]; items: Item[]; sem: string }) {
  return <ul className="hints">{hints.map(({ s, p }) => {
    const has = items.some((i) => i.title === p.add && i.sem === sem);
    return (
      <li key={s.id + p.text} draggable={!!p.add} onDragStart={(e) => { if (p.add) startDrag(e, { add: toItem(p) }); }}>
        <a href={`${data.source}/view/${s.id}`} target="_blank" rel="noreferrer" title="원문 보기 (로그인 필요)">{s.place} 선배</a> <small>{p.when === "재학 중" ? "재학 중, 학년 모름" : p.when}</small>
        <p>{p.text}</p>
        {p.add && (has ? <small>담았어요</small> : <button className="link" aria-label={`${p.add} ${semName(sem)}에 담기`} onClick={() => put(items, p, sem)}>{p.add} 담기</button>)}
      </li>);
  })}</ul>;
}
export const HintNote = ({ any, loose }: { any: boolean; loose: boolean }) => (
  <p className="muted small hint-note">{any
    ? <>희망 진로와 트랙이 가까운 선배의 글에서 골랐어요. {loose && "‘재학 중’은 글에 학년이 적혀 있지 않아 빈 학기에 놓은 거예요. "}똑같이 해야 한다는 뜻은 아니에요. <a href="#/explore/seniors">선배가 걸어온 길 모두 보기</a></>
    : <>희망 진로와 트랙이 가까운 선배의 글은 아직 없어요. <a href="#/explore/seniors">다른 선배가 걸어온 길 보기</a></>}</p>
);

function SeniorCard({ x: { s, why }, items, now, sem: open }: { x: Near; items: Item[] | null; now: string; /** 몇 학년에 했는지 모르는 활동을 담을 학기 */ sem: string }) {
  const add = (p: Step) => put(items!, p, semOf(p.when, now, open));
  return (
    <li className="senior">
      <header><div><h3>{s.place} <span>{s.work}</span></h3><p className="muted small">{s.major}</p></div><span className="tag line">{s.field}</span></header>
      {why.length > 0 && <p className="senior-why">{why.join(" · ")}</p>}
      <ol>{s.steps.map((p, i) => {
        const sem = semOf(p.when, now, open), has = items?.some((k) => k.title === p.add && k.sem === sem);
        return (
          <li key={i} className={p.when === s.steps[i - 1]?.when ? "same" : ""}>
            <b>{p.when}</b><span>{p.text}</span>
            {items && p.add && (has ? <small>{sem}에 담음</small> : <button className="link" aria-label={`${p.add} ${semName(sem)}에 담기`} onClick={() => add(p)}>{sem}에 담기</button>)}
          </li>);
      })}</ol>
      <footer><p>{s.tip}</p><a href={`${data.source}/view/${s.id}`} target="_blank" rel="noreferrer">원문 보기</a></footer>
    </li>
  );
}
