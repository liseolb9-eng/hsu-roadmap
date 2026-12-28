import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { isDept, summarize } from "../shared/plan.ts";
import { TRIALS, recommend, stability, type Match } from "../shared/recommend.ts";
import { SEMS, semName, type Item } from "../shared/types.ts";
import { createMap, ensureSession, ix, setNow, tags, toast, track, trackName, useStore } from "./store.ts";
import { CreditBar } from "./CreditBar.tsx";
import { RulesBox } from "./Guard.tsx";
import { safeDraft } from "../shared/safe.ts";
import { Rail, go, useRoute } from "./ui.tsx";
import { Trail } from "./Trail.tsx";

export function PathPick({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const t = ix.tracks.get(id);
  if (!t?.paths.length) return null;
  return (
    <fieldset className="paths"><legend>{t.name}에서 목표로 하는 진로</legend>
      {t.paths.map((p) => <label key={p.career} className="pick"><input type="radio" name={"p" + id} checked={value === p.career} onChange={() => onChange(p.career)} />{p.career}</label>)}
    </fieldset>
  );
}

interface Answers { career: string; likes: string[]; now: string; t1: string; t2: string; p1: string; p2: string; later: boolean }
type Step = "hello" | "career" | "likes" | "now" | "t1" | "p1" | "t2" | "p2" | "done";
const NAME: Record<Step, string> = { hello: "시작", career: "희망 진로", likes: "끌리는 일", now: "지금 학기", t1: "첫 번째 트랙", p1: "목표 진로", t2: "두 번째 트랙", p2: "목표 진로", done: "4년 계획" };
const JOBS = ["데이터 분석가", "앱 개발자", "게임 디자이너", "마케터", "공무원", "회계사", "큐레이터", "한국어 교사"];
const KEEP = "roadmap.start";
const paths = (id: string) => ix.tracks.get(id)?.paths ?? [];
/** 답에 따라 물어볼 것이 달라진다. 목표 진로는 학교가 진로별 과목을 정해 둔 트랙에서만 묻는다 */
const stepsOf = (a: Answers, first: boolean): Step[] => [...(first ? ["hello" as const] : []), "career", "likes", "now", "t1", ...(paths(a.t1).length ? ["p1" as const] : []), ...(a.later ? [] : ["t2" as const]), ...(paths(a.t2).length ? ["p2" as const] : []), "done"];
const saved = (): Partial<Answers> => { try { return JSON.parse(sessionStorage.getItem(KEEP) ?? "{}"); } catch { return {}; } };
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

/** 한 화면에 하나씩 묻고, 마지막에 답을 모아 4년 계획 초안을 보여 준다 */
export function Start() {
  const s = useStore();
  const [path, q] = useRoute();
  const [first] = useState(!s.maps.length);
  const [a, setA] = useState<Answers>(() => ({ career: "", likes: [], now: s.phase === "ready" ? s.now : "", t1: "", t2: "", p1: "", p2: "", later: false, ...saved(), ...(q.get("a") ? { t1: q.get("a")!, t2: q.get("b") ?? "", p1: "", p2: "", later: false } : {}) }));
  const steps = stepsOf(a, first), want = steps.indexOf(q.get("s") as Step);
  // 새로고침 등으로 앞의 답이 비어 있으면 그 질문부터 다시 묻는다
  const at = Math.max(0, Math.min(want, steps.indexOf(!a.now ? "now" : !a.t1 && !a.later ? "t1" : "done"))), step = steps[at];
  const wait = useRef(0), head = useRef<HTMLHeadingElement>(null), shown = useRef(step);
  useEffect(() => { try { sessionStorage.setItem(KEEP, JSON.stringify(a)); } catch { /* 저장 공간이 없으면 새로고침할 때 처음부터 묻는다 */ } }, [a]);
  useEffect(() => () => clearTimeout(wait.current), []);
  useEffect(() => { if (shown.current !== step) { shown.current = step; scrollTo(0, 0); head.current?.focus({ preventScroll: true }); } }, [step]);

  const open = (to: Step) => { clearTimeout(wait.current); go(`${path}?s=${to}`); };
  const next = (b: Answers = a) => { const l = stepsOf(b, first); open(l[l.indexOf(step) + 1]); };
  /** 하나만 고르는 질문은 고른 표시를 잠깐 보여 주고 다음으로 넘어간다 */
  const pick = (p: Partial<Answers>) => { const b = { ...a, ...p }; setA(b); clearTimeout(wait.current); wait.current = window.setTimeout(() => next(b), 320); };
  const pickTrack = (k: "t1" | "t2", id: string) => pick(k === "t1" ? { t1: id, later: false, p1: a.t1 === id ? a.p1 : "", ...(a.t2 === id ? { t2: "", p2: "" } : {}) } : { t2: id, p2: a.t2 === id ? a.p2 : "" });

  const done = s.record.map((i) => i.code).filter((c): c is string => !!c);
  const list = useMemo(() => recommend(ix, tags, a.likes, a.career, done), [a.likes, a.career, s.record]);
  const firm = useMemo(() => (step === "t1" || step === "t2" ? stability(ix, tags, a.likes, a.career, done, []) : new Map<string, number>()), [a.likes, a.career, s.record, step]);

  const ask = (title: ReactNode, lead: ReactNode, body: ReactNode, foot?: ReactNode) => (
    <section className="ask" key={step}>
      <h1 ref={head} tabIndex={-1}>{title}</h1>
      {lead && <p className="lead">{lead}</p>}
      {body}
      {foot && <div className="ask-foot">{foot}</div>}
    </section>
  );
  const screen = () => {
    switch (step) {
      case "hello": return <Hello head={head} onStart={() => next()} />;
      case "career": return ask("어떤 일을 하고 싶어요?", "직업이나 분야를 편하게 적어 주세요. 나중에 바꿀 수 있어요.",
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); if (a.career.trim()) next(); }}>
          <input className="ask-input" aria-label="희망 진로" value={a.career} maxLength={60} onChange={(e) => setA({ ...a, career: e.target.value })} placeholder="예: 데이터 분석가" autoComplete="off" enterKeyHint="next" />
          <p className="muted small">이런 진로도 있어요</p>
          <div className="opts wrap">{JOBS.map((j, i) => <button type="button" key={j} className="opt-chip" style={nth(i)} aria-pressed={a.career === j} onClick={() => pick({ career: j })}>{j}</button>)}</div>
          <div className="ask-foot"><button className="btn main big" disabled={!a.career.trim()}>다음</button><button type="button" className="btn quiet big" onClick={() => pick({ career: "" })}>아직 모르겠어요</button></div>
        </form>);
      case "likes": return ask("어떤 일에 끌려요?", "4개까지 고를 수 있어요. 고른 답으로 어울리는 트랙을 먼저 보여 드려요.",
        <div className="opts wrap">{tags.interests.map((t, i) => { const on = a.likes.includes(t.id); return <button key={t.id} className="opt-chip" style={nth(i)} aria-pressed={on} disabled={!on && a.likes.length >= 4} onClick={() => setA({ ...a, likes: on ? a.likes.filter((x) => x !== t.id) : [...a.likes, t.id] })}>{t.label}</button>; })}</div>,
        <><button className="btn main big" disabled={!a.likes.length} onClick={() => next()}>{a.likes.length ? `${a.likes.length}개 골랐어요` : "다음"}</button><button className="btn quiet big" onClick={() => { const b = { ...a, likes: [] }; setA(b); next(b); }}>건너뛰기</button></>);
      case "now": return ask("지금 몇 학기예요?", "방학이라면 다음에 다닐 학기를 골라 주세요. 입학 전이면 1학년 1학기예요.",
        <div className="opts sems">{SEMS.map((x, i) => <button key={x} className="opt" style={nth(i)} aria-pressed={a.now === x} onClick={() => pick({ now: x })}>{semName(x)}</button>)}</div>);
      case "t1": return ask("첫 번째 트랙을 골라 주세요", list.length ? "답에 맞는 트랙을 먼저 모았어요. 다른 트랙도 아래에서 고를 수 있어요." : "단과대학을 누르면 트랙이 나와요.",
        <Options value={a.t1} list={list} firm={firm} onPick={(id) => pickTrack("t1", id)} />,
        <button className="btn quiet big" onClick={() => pick({ t1: "", t2: "", p1: "", p2: "", later: true })}>트랙은 나중에 정할게요</button>);
      case "t2": { const dept = isDept(ix.tracks.get(a.t1)); return ask("두 번째 트랙은요?", dept ? `${trackName(a.t1)}만으로 심화전공 78학점을 채우는 길도 있어요.` : <><b>{trackName(a.t1)}</b>과 함께 들을 트랙이에요.</>,
        <Options value={a.t2} not={a.t1} list={list} firm={firm} onPick={(id) => pickTrack("t2", id)} />,
        <button className="btn quiet big" onClick={() => pick({ t2: "", p2: "" })}>{dept ? "심화전공으로 할게요" : "아직 못 정했어요"}</button>); }
      case "p1": case "p2": { const id = step === "p1" ? a.t1 : a.t2; return ask("어떤 쪽을 목표로 해요?", `학교가 ${trackName(id)}에 정해 둔 진로예요. 고르면 그 진로의 권장 과목부터 담아요.`,
        <div className="opts">{paths(id).map((p, i) => <button key={p.career} className="opt" style={nth(i)} aria-pressed={a[step] === p.career} onClick={() => pick({ [step]: p.career })}>{p.career}</button>)}</div>,
        <button className="btn quiet big" onClick={() => pick({ [step]: "" })}>아직 못 정했어요</button>); }
      case "done": return <Result a={a} steps={steps} open={open} head={head} />;
    }
  };
  return (
    <div className={"flow" + (step === "done" ? " wide" : "")}>
      <Rail at={at} total={steps.length} name={NAME[step]} onBack={at ? () => open(steps[at - 1]) : undefined} />
      {screen()}
    </div>
  );
}

function Hello({ head, onStart }: { head: Ref<HTMLHeadingElement>; onStart: () => void }) {
  const [t1, t2] = ["빅데이터트랙", "UX/UI디자인트랙"].map((n) => ix.catalog.tracks.find((t) => t.name === n)!.id);
  const items = useMemo(() => safeDraft(ix, { track1: t1, track2: t2, career: "", now: "1-1", path1: "", path2: "", keep: [] }).items.filter((i) => i.kind === "course" && !i.open), []);
  return (
    <section className="ask hello">
      <div className="hello-hero"><div className="hello-in"><div className="hello-say">
      <h1 ref={head} tabIndex={-1}><span>몇 가지만 답하면</span><span>4년 계획이 나와요<i className="period" /></span></h1>
      <p className="lead">한성대 교육과정에서 실제로 열리는 학기에 맞춰 졸업까지 들을 과목을 놓아 드려요.</p>
      <div className="ask-foot"><button className="btn main big" onClick={onStart}>시작하기</button></div>
      <p className="muted small">이름과 학번을 받지 않아요. 로그인 없이 바로 시작하고, 나중에 이어하기 코드로 다시 열 수 있어요.</p>
      </div><Trail now="1-1" goal="졸업" /></div></div>
      <figure className="peek"><figcaption>예시 · {trackName(t1)} + {trackName(t2)}</figcaption>
        <div>{SEMS.map((x, i) => { const l = items.filter((c) => c.sem === x); return <section key={x} style={nth(i)}><h2>{semName(x)}</h2>{l.slice(0, 2).map((c) => <p key={c.id}>{c.title}</p>)}{l.length > 2 && <small>외 {l.length - 2}과목</small>}</section>; })}</div>
      </figure>
      <div className="hello-photo" role="img" aria-label="해 질 무렵의 한성대학교와 한양도성 성곽길" />
    </section>
  );
}

function Options({ value, not, list, firm, onPick }: { value: string; not?: string; list: Match[]; firm: Map<string, number>; onPick: (id: string) => void }) {
  const top = list.filter((m) => m.track.id !== not).slice(0, 4), all = ix.catalog.tracks;
  const hidden = value && !top.some((m) => m.track.id === value) ? ix.tracks.get(value)?.college ?? "" : "";
  const [col, setCol] = useState(hidden);
  return (
    <>
      {top.length > 0 && <div className="opts">{top.map((m, i) => (
        <button key={m.track.id} className="opt rich" style={nth(i)} aria-pressed={value === m.track.id} onClick={() => onPick(m.track.id)}>
          <p><b>{m.track.name}</b> <small>{ix.catalog.colleges[m.track.college]}</small></p>
          {m.reasons.map((r) => <span key={r}>{r}</span>)}<em>추천 기준을 바꿔 본 {TRIALS}번 중 {firm.get(m.track.id) ?? 0}번 남았어요</em>
        </button>))}</div>}
      <div className="browse">
        <h2>{top.length ? "전체 트랙에서 고르기" : "단과대학"}</h2>
        <div className="opts wrap">{Object.entries(ix.catalog.colleges).map(([k, n], i) => <button key={k} className="opt-chip" style={nth(i)} aria-expanded={col === k} aria-pressed={col === k} onClick={() => setCol(col === k ? "" : k)}>{n}</button>)}</div>
        {col && <div className="opts cols2" key={col}>{all.filter((t) => t.college === col && t.id !== not).map((t, i) => <button key={t.id} className="opt" style={nth(i)} aria-pressed={value === t.id} onClick={() => onPick(t.id)}>{t.name}</button>)}</div>}
      </div>
    </>
  );
}

function Result({ a, steps, open, head }: { a: Answers; steps: Step[]; open: (s: Step) => void; head: Ref<HTMLHeadingElement> }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const { t1, t2, p1, p2, now, career } = a;
  // 지난 학기 기록이 없으면 1학년부터 권장 과목으로 채워 두고, 성적을 넣은 뒤 다시 맞춘다
  const guess = now !== "1-1" && !s.record.some((i) => i.kind === "course");
  const made = useMemo(() => (t1 ? safeDraft(ix, { track1: t1, track2: t2, career, path1: p1, path2: p2, now: guess ? "1-1" : now, keep: s.record }) : null), [t1, t2, career, now, p1, p2, s.record]);
  const items: Item[] = made?.items ?? [];
  const sum = useMemo(() => summarize(ix, { track1: t1, track2: t2, items }), [items]);
  const make = async (blank: boolean) => {
    setBusy(true);
    try {
      await ensureSession(now);
      if (now !== s.now) setNow(now);
      await createMap({ title: career.trim() || trackName(t1) || "내 로드맵", career: career.trim(), track1: t1, track2: t2, items: blank ? [] : items });
      if (!blank) track("초안 만들기");
      try { sessionStorage.removeItem(KEEP); } catch { /* 무시 */ }
      go("");
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const said: Partial<Record<Step, string>> = {
    career: career.trim() || "진로는 아직", likes: a.likes.map((l) => tags.interests.find((i) => i.id === l)?.label).filter(Boolean).join(", ") || "끌리는 일은 건너뜀", now: semName(now),
    t1: trackName(t1) || "트랙은 나중에", p1: p1 || "목표 진로는 아직", t2: trackName(t2) || (isDept(ix.tracks.get(t1)) ? "심화전공" : "두 번째 트랙은 아직"), p2: p2 || "목표 진로는 아직",
  };
  const n = (st: string) => made?.rules.filter((r) => r.status === st).length ?? 0;
  const facts = [
    `과목 ${items.filter((i) => i.kind === "course" && !i.open).length}개를 열리는 학기에 맞춰 놓았어요`,
    `졸업 ${sum.total.need}학점 가운데 ${Math.min(sum.total.need, sum.total.done + sum.total.plan)}학점의 자리를 잡았어요`,
    `규칙 ${n("pass")}가지를 통과했어요${n("ask") ? `. ${n("ask")}가지는 직접 확인해 주세요` : ""}`,
  ];
  return (
    <section className="ask result">
      <h1 ref={head} tabIndex={-1}>{made?.ok ? "4년 계획 초안이 나왔어요" : t1 ? "초안을 보여 드리지 못했어요" : "트랙은 나중에 정해도 돼요"}</h1>
      <div className="said"><span className="muted small">내 답 · 누르면 바꿀 수 있어요</span><div className="opts wrap">{steps.filter((x) => said[x]).map((x, i) => <button key={x} className="opt-chip" style={nth(i)} onClick={() => open(x)} aria-label={`${NAME[x]}: ${said[x]}. 바꾸기`}>{said[x]}</button>)}</div></div>
      {made?.ok && <div className="result-trail"><Trail now={now} goal={career.trim() || "졸업"} /></div>}
      {made?.ok && <ol className="facts-line">{facts.map((f, i) => <li key={f} style={nth(i)}>{f}</li>)}</ol>}
      {made && !made.ok && <p className="note">초안이 자동 검사를 통과하지 못했어요({made.blocked.join(", ")}). 빈 로드맵으로 시작해 과목을 직접 담아 주세요.</p>}
      {!t1 && <p className="lead">트랙이 있어야 과목을 놓을 수 있어요. 빈 로드맵으로 시작하거나 <a href="#/tracks/compare">조합 비교</a>를 먼저 둘러보세요.</p>}
      <div className="ask-foot">
        {made?.ok && <button className="btn main big" disabled={busy} onClick={() => void make(false)}>이 초안으로 시작하기</button>}
        <button className={"btn big" + (made?.ok ? "" : " main")} disabled={busy} onClick={() => void make(true)}>빈 로드맵으로 시작하기</button>
      </div>
      {made?.ok && <div className="deal">
        {guess && <p className="note">지난 학기는 권장 과목으로 채워 두었어요. 시작한 뒤 ‘성적 붙여넣기’로 실제 들은 과목을 넣으면 남은 학기를 다시 맞춰 드려요.</p>}
        <CreditBar s={sum} names={{ t1: trackName(t1), t2: trackName(t2) || "2트랙 미정" }} />
        <RulesBox list={made.rules} />
        <Mini items={items} />
      </div>}
    </section>
  );
}
export function Mini({ items, onAdd }: { items: Item[]; onAdd?: (i: Item) => void }) {
  return (
    <div className="mini">
      {[1, 2, 3, 4].map((y) => [1, 2].map((t) => {
        const sem = `${y}-${t}`, list = items.filter((i) => i.sem === sem);
        return (
          <section key={sem} style={nth(y * 2 + t - 3)}><h3>{y}학년 {t}학기 <small>{list.reduce((a, i) => a + i.credits, 0)}학점</small></h3>
            <ul>{list.map((i) => <li key={i.id} className={(i.open ? "open " : "") + "k-" + i.kind}>{i.title}{onAdd && !i.open && <button className="link" onClick={() => onAdd(i)} aria-label={`${i.title} 내 로드맵에 담기`}>담기</button>}</li>)}</ul>
          </section>
        );
      }))}
    </div>
  );
}
