import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { isDept, rules, summarize } from "../shared/plan.ts";
import { parsePaste, tidyOcr } from "../shared/paste.ts";
import { readTranscriptImage } from "./ocr.ts";
import type { CreditFocus } from "../shared/draft.ts";
import { TRIALS, comboSynergy, recommend, relevantInterests, stability, suggestCareersFromHistory, type Match, gradesOf } from "../shared/recommend.ts";
import { SEMS, semName, type Item, type Zone } from "../shared/types.ts";
import { activities, createMap, ensureSession, ix, newId, setNow, tags, toast, track, trackName, useStore } from "./store.ts";
import { CreditBar } from "./CreditBar.tsx";
import { RulesBox } from "./Guard.tsx";
import { Programs } from "./Programs.tsx";
import { safeDraft } from "../shared/safe.ts";
import { canFirst, unitOf } from "../shared/trackrules.ts";
import { UnitSelect } from "./Weave.tsx";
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

interface TakenMeta { title: string; credits: number; sem: string; grade?: string; zone?: Zone }
type TrackMode = "roadmap" | "explore";
interface Answers { career: string; likes: string[]; detail: string; now: string; mode?: TrackMode; takenCodes: string[]; takenMeta?: Record<string, TakenMeta>; unit?: string; doneActs: string[]; skipGeneralReq: boolean; skipMajorBasic: boolean; t1: string; t2: string; p1: string; p2: string; later: boolean; focus: CreditFocus; areas: string[] }
type Step = "hello" | "now" | "unit" | "mode" | "taken" | "career" | "likes" | "t1" | "p1" | "t2" | "p2" | "balance" | "done";
const NAME: Record<Step, string> = { hello: "시작", now: "지금 학기", unit: "입학 모집단위", mode: "진행 방향", taken: "들은 수업·활동", career: "희망 진로", likes: "세부 관심", t1: "첫 번째 트랙", p1: "목표 진로", t2: "두 번째 트랙", p2: "목표 진로", balance: "남은 21학점", done: "4년 계획" };
const FOCUS_OPTS: { id: CreditFocus; title: string; desc: string }[] = [
  { id: "major", title: "전공 더 깊게 듣기", desc: "남는 21학점에 관심 트랙 전공선택·실습·프로젝트 과목을 더 채워요." },
  { id: "general", title: "교양·타 분야 폭넓게", desc: "관심 있는 선택필수교양 영역이나 다른 단과대 입문 과목으로 넓게 채워요." },
  { id: "md", title: "MD·활동과 병행하기", desc: "9학점 마이크로디그리(MD) 자리와 진로탐색·자격·어학 여유 학점을 함께 잡아요." },
  { id: "balance", title: "기본 균형으로 (아직 모르겠어요)", desc: "자유선택 21학점을 비워 두고 나중에 보드에서 직접 채워요." },
];
const JOBS = ["데이터 분석가", "AI 엔지니어", "보안 엔지니어", "웹/앱 개발자", "UX/UI 디자이너", "게임 디자이너", "마케터", "공무원", "회계사", "큐레이터", "한국어 교사", "영상·콘텐츠 PD"];
const KEEP = "roadmap.start";
const paths = (id: string) => ix.tracks.get(id)?.paths ?? [];
/** 학년·학기와 진행 방향에 따라 질문 순서가 달라진다.
 *  - 1학년(1-1, 1-2): 관심사 기반 트랙 추천 중심 (입학 모집단위 → 관심사 → 트랙 추천·선택)
 *  - 2학년 이상: 현재 트랙 진로 로드맵 vs 트랙 변경·탐색으로 분기 */
const stepsOf = (a: Answers, first: boolean): Step[] => {
  const head: Step[] = [...(first ? ["hello" as const] : []), "now"];
  const isFirstYear = a.now === "1-1" || a.now === "1-2";
  const trackSteps: Step[] = ["t1", ...(paths(a.t1).length ? ["p1" as const] : []), ...(a.later ? [] : ["t2" as const]), ...(paths(a.t2).length ? ["p2" as const] : [])];
  if (!a.now) return [...head, "unit", "likes", ...trackSteps, "balance", "done"];
  if (isFirstYear) {
    return [...head, "unit", ...(a.now === "1-2" ? ["taken" as const] : []), "likes", ...trackSteps, "balance", "done"];
  }
  if (a.mode === "roadmap") {
    return [...head, "mode", "taken", ...trackSteps, "career", "likes", "balance", "done"];
  }
  return [...head, "mode", "taken", "career", "likes", ...trackSteps, "balance", "done"];
};
const saved = (): Partial<Answers> => { try { return JSON.parse(sessionStorage.getItem(KEEP) ?? "{}"); } catch { return {}; } };
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

/** 한 화면에 하나씩 묻고, 마지막에 답을 모아 4년 계획 초안을 보여 준다 */
export function Start() {
  const s = useStore();
  const [path, q] = useRoute();
  const [first] = useState(!s.maps.length);
  const [a, setA] = useState<Answers>(() => {
    const recCodes = s.record.filter((i) => i.kind === "course" && i.code).map((i) => i.code!);
    return { career: "", likes: [], detail: "", now: s.phase === "ready" ? s.now : "", takenCodes: recCodes, doneActs: [], skipGeneralReq: false, skipMajorBasic: false, t1: "", t2: "", p1: "", p2: "", later: false, focus: "balance", areas: [], ...saved(), ...(q.get("a") ? { t1: q.get("a")!, t2: q.get("b") ?? "", p1: "", p2: "", later: false } : {}) };
  });
  const [showAllLikes, setShowAllLikes] = useState(false);
  const steps = stepsOf(a, first);
  const rawStep = q.get("s") as Step | null;
  // 조합 비교에서 #/new?a=...&b=...로 바로 넘어왔을 때 첫 화면(hello)으로 떨어지지 않고 학기/초안으로 바로 이동
  const jumped = !rawStep && q.get("a") ? (a.now ? "done" : "now") : rawStep;
  const want = jumped ? steps.indexOf(jumped as Step) : -1;
  // 새로고침 등으로 앞의 답이 비어 있으면 그 질문부터 다시 묻는다
  const guardAt = steps.indexOf(!a.now ? "now" : !a.t1 && !a.later ? "t1" : "done");
  const at = want < 0 ? 0 : Math.max(0, Math.min(want, guardAt < 0 ? steps.length - 1 : guardAt));
  const step = steps[at];
  const wait = useRef(0), head = useRef<HTMLHeadingElement>(null), shown = useRef(step);
  useEffect(() => { try { sessionStorage.setItem(KEEP, JSON.stringify(a)); } catch { /* 저장 공간이 없으면 새로고침할 때 처음부터 묻는다 */ } }, [a]);
  useEffect(() => () => clearTimeout(wait.current), []);
  useEffect(() => { if (shown.current !== step) { shown.current = step; if (step === "likes") setShowAllLikes(false); scrollTo(0, 0); head.current?.focus({ preventScroll: true }); } }, [step]);

  const open = (to: Step) => { clearTimeout(wait.current); go(`${path}?s=${to}`); };
  const next = (b: Answers = a) => { const l = stepsOf(b, first); open(l[l.indexOf(step) + 1]); };
  /** 하나만 고르는 질문은 고른 표시를 잠깐 보여 주고 다음으로 넘어간다 */
  const pick = (p: Partial<Answers>) => { const b = { ...a, ...p }; setA(b); clearTimeout(wait.current); wait.current = window.setTimeout(() => next(b), 320); };
  const pickTrack = (k: "t1" | "t2", id: string) => pick(k === "t1" ? { t1: id, later: false, p1: a.t1 === id ? a.p1 : "", ...(a.t2 === id ? { t2: "", p2: "" } : {}) } : { t2: id, p2: a.t2 === id ? a.p2 : "" });

  const activeTaken = a.now === "1-1" ? [] : a.takenCodes;
  const done = [...new Set([...s.record.filter((i) => i.grade !== "F").map((i) => i.code).filter((c): c is string => !!c), ...activeTaken])];
  const grades = gradesOf([...s.record, ...activeTaken.flatMap((code) => { const m = a.takenMeta?.[code]; return m?.grade ? [{ kind: "course" as const, done: true, code, credits: m.credits, sem: m.sem, grade: m.grade }] : []; })]);
  const careerQuery = [a.career.trim(), a.detail.trim()].filter(Boolean).join(" ");
  const narrowedLikes = useMemo(() => relevantInterests(ix, tags, a.career), [a.career]);
  const visibleLikes = showAllLikes ? tags.interests : narrowedLikes.items;
  const list = useMemo(() => recommend(ix, tags, a.likes, careerQuery, done, [], undefined, grades), [a.likes, careerQuery, s.record, a.now, a.takenCodes, a.takenMeta]);
  const firm = useMemo(() => (step === "t1" || step === "t2" ? stability(ix, tags, a.likes, careerQuery, done, [], grades) : new Map<string, number>()), [a.likes, careerQuery, s.record, a.now, a.takenCodes, a.takenMeta, step]);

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
      case "career": return ask("어떤 일을 하고 싶어요?", "직업이나 분야를 편하게 적어 주세요. 다음 질문에서 그와 관련된 선택지만 추려 드려요.",
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); if (a.career.trim()) next(); }}>
          <input className="ask-input" aria-label="희망 진로" value={a.career} maxLength={60} onChange={(e) => setA({ ...a, career: e.target.value })} placeholder="예: 데이터 분석가" autoComplete="off" enterKeyHint="next" />
          <p className="muted small">이런 진로도 있어요</p>
          <div className="opts wrap">{JOBS.map((j, i) => <button type="button" key={j} className="opt-chip" style={nth(i)} aria-pressed={a.career === j} onClick={() => pick({ career: j })}>{j}</button>)}</div>
          <div className="ask-foot"><button className="btn main big" disabled={!a.career.trim()}>다음</button><button type="button" className="btn quiet big" onClick={() => pick({ career: "" })}>아직 모르겠어요</button></div>
        </form>);
      case "likes": {
        const isFresh = a.now === "1-1" || a.now === "1-2";
        const useNarrow = !isFresh && narrowedLikes.narrowed && !showAllLikes;
        const shownLikes = useNarrow ? visibleLikes : tags.interests;
        const pickedCount = a.likes.length;
        const canNext = pickedCount > 0 || a.detail.trim().length > 0;
        return ask(
          "어떤 일에 끌려요?",
          isFresh
            ? "4개까지 고를 수 있어요. 고른 관심사에 딱 맞는 트랙을 바로 추천해 드릴게요."
            : useNarrow
              ? <><b>{a.career.trim()}</b>와 관련된 일만 추렸어요. 원하는 세부 분야가 따로 있다면 아래에 직접 적어 주세요.</>
              : "4개까지 고를 수 있어요. 다른 세부 분야가 있다면 아래에 직접 적어 주세요.",
          <>
            <div className="opts wrap">{shownLikes.map((t, i) => { const on = a.likes.includes(t.id); return <button key={t.id} className="opt-chip" style={nth(i)} aria-pressed={on} disabled={!on && a.likes.length >= 4} onClick={() => setA({ ...a, likes: on ? a.likes.filter((x) => x !== t.id) : [...a.likes, t.id] })}>{t.label}</button>; })}</div>
            {!isFresh && narrowedLikes.narrowed && (
              <div><button type="button" className="link" onClick={() => setShowAllLikes(!showAllLikes)}>{showAllLikes ? `${a.career.trim()} 관련 항목만 보기` : `다른 ${tags.interests.length - narrowedLikes.items.length}개 관심사도 모두 보기`}</button></div>
            )}
            <label className="field subfield">
              {isFresh ? "생각해 둔 직업이나 세부 분야가 있나요? (선택)" : "다른 세부 분야를 직접 입력할래요 (선택)"}
              <input value={a.detail} maxLength={60} onChange={(e) => setA({ ...a, detail: e.target.value })} placeholder={isFresh ? "예: 데이터 분석가, AI 보안, 게임 디자이너" : "예: AI 보안, 핀테크, 브랜드 스토리텔링, UX 리서치"} autoComplete="off" />
            </label>
          </>,
          <><button className="btn main big" disabled={!canNext} onClick={() => next()}>{pickedCount ? (isFresh ? `${pickedCount}개 관심사로 트랙 추천받기` : `${pickedCount}개 골랐어요`) : a.detail.trim() ? "입력한 분야로 다음" : "다음"}</button><button className="btn quiet big" onClick={() => { const b = { ...a, likes: [], detail: "" }; setA(b); next(b); }}>건너뛰기</button></>
        );
      }
      case "now": return ask("지금 몇 학기예요?", "방학이라면 다음에 다닐 학기를 골라 주세요. 학년에 맞춰 질문 순서를 자동으로 바꿔 드려요.",
        <div className="opts sems">{SEMS.map((x, i) => <button key={x} className="opt" style={nth(i)} aria-pressed={a.now === x} onClick={() => pick({ now: x })}>{semName(x)}</button>)}</div>);
      case "unit": return ask("어디로 입학했나요?", "1학년은 트랙 선택 전에 입학한 곳을 기준으로 고를 수 있는 트랙부터 추려 드려요.",
        <div className="ask-form">
          <label className="field unit-pick">입학한 모집단위<UnitSelect value={a.unit ?? ""} onChange={(unit) => setA({ ...a, unit })} /></label>
          {a.unit && <p className="muted small">제1트랙은 <b>{unitOf(a.unit)?.name}</b>에서 고를 수 있는 트랙만 먼저 보여 드려요.</p>}
          <div className="ask-foot">
            <button type="button" className="btn main big" onClick={() => next()}>{a.unit ? "이 모집단위로 다음" : "잘 모르겠어요 · 다음"}</button>
          </div>
        </div>);
      case "mode": return ask("지금 어떤 도움이 필요해요?", `${semName(a.now)} 기준으로 맞는 흐름을 골라 주세요. 나중에 언제든 바꿀 수 있어요.`,
        <div className="opts">
          <button type="button" className="opt rich" style={nth(0)} aria-pressed={a.mode === "roadmap"} onClick={() => pick({ mode: "roadmap" })}>
            <p><b>지금 내 트랙에서 진로 로드맵 짜기</b></p>
            <span>이미 들은 수업과 대외활동을 바탕으로 어떤 수업·활동을 챙길지 진로 피드백을 먼저 받아요.</span>
          </button>
          <button type="button" className="opt rich" style={nth(1)} aria-pressed={a.mode === "explore"} onClick={() => pick({ mode: "explore" })}>
            <p><b>트랙 변경·추가 탐색도 고민 중이에요</b></p>
            <span>지금까지 들은 과목과 성적을 반영해 어울리는 트랙 조합을 다시 추천받고 비교해요.</span>
          </button>
        </div>);
      case "taken": return <TakenStep a={a} setA={setA} head={head} onNext={() => next()} onSkip={() => { const b = { ...a, takenCodes: [], doneActs: [] }; setA(b); next(b); }} />;
      case "t1": return ask(
        a.mode === "roadmap" ? "지금 내 첫 번째 트랙을 골라 주세요" : (a.now === "1-1" || a.now === "1-2") && list.length ? "관심사에 맞는 첫 번째 트랙을 추천해요" : "첫 번째 트랙을 골라 주세요",
        a.mode === "roadmap" ? "이미 정한 제1트랙을 고르면 그 트랙 기준으로 남은 학기와 진로 준비 활동을 짜 드려요." : list.length ? "고른 관심사에 맞는 트랙을 먼저 모았어요. 다른 트랙도 아래에서 고를 수 있어요." : "단과대학을 누르면 트랙이 나와요.",
        <>
          {!(a.now === "1-1" || a.now === "1-2") && (
            <label className="field unit-pick">어디로 입학했나요?<UnitSelect value={a.unit ?? ""} onChange={(unit) => setA({ ...a, unit })} /></label>
          )}
          {a.unit && <p className="muted small">제1트랙은 입학한 곳에서만 고를 수 있어 {unitOf(a.unit)?.name}에서 고를 수 있는 트랙만 보여 드려요.</p>}
          <Options value={a.t1} unit={a.unit} list={list} firm={firm} onPick={(id) => pickTrack("t1", id)} />
        </>,
        <button className="btn quiet big" onClick={() => pick({ t1: "", t2: "", p1: "", p2: "", later: true })}>트랙은 나중에 정할게요</button>);
      case "t2": { const dept = isDept(ix.tracks.get(a.t1)); return ask("두 번째 트랙은요?", dept ? `${trackName(a.t1)}만으로 심화전공 78학점을 채우는 길도 있어요. 제2트랙을 고르지 않아도 돼요.` : <><b>{trackName(a.t1)}</b>과 함께 들을 제2트랙이에요. 트랙은 2개를 골라 융합전공Ⅰ(39+39=78학점)으로 이수해요.</>,
        <>
          {dept && (
            <div className="t2-skip-box">
              <button type="button" className={"opt rich t2-none"} aria-pressed={a.t2 === ""} onClick={() => pick({ t2: "", p2: "" })}>
                <p><b>두 번째 트랙 선택 안 함</b> <span className="tag line">심화전공 78학점</span></p>
                <span>{trackName(a.t1)} 하나로 깊게 이수해요.</span>
              </button>
            </div>
          )}
          <Options value={a.t2} not={a.t1} firstTrackId={a.t1} list={list} firm={firm} onPick={(id) => pickTrack("t2", id)} />
          <details className="md-hint">
            <summary>제2트랙과 별도로 9학점 MD(마이크로디그리)를 추가로 들을 수 있어요</summary>
            <p className="muted small">한성대 안내 기준 MD는 제2트랙을 대신하지 않고, 융합전공Ⅰ(39+39=78학점)에 9학점을 더하는(총 87학점) 소단위 과정이에요. 초안 화면과 ‘트랙 찾기 → MD·특별과정’에서 자세히 볼 수 있어요.</p>
          </details>
        </>,
        <button className="btn quiet big" onClick={() => pick({ t2: "", p2: "" })}>{dept ? "나중에 정할게요" : "아직 못 정했어요"}</button>); }
      case "p1": case "p2": { const id = step === "p1" ? a.t1 : a.t2; return ask("어떤 쪽을 목표로 해요?", `학교가 ${trackName(id)}에 정해 둔 진로예요. 고르면 그 진로의 권장 과목부터 담아요.`,
        <div className="opts">{paths(id).map((p, i) => <button key={p.career} className="opt" style={nth(i)} aria-pressed={a[step] === p.career} onClick={() => pick({ [step]: p.career })}>{p.career}</button>)}</div>,
        <button className="btn quiet big" onClick={() => pick({ [step]: "" })}>아직 못 정했어요</button>); }
      case "balance": {
        const showAreas = a.focus === "general" || a.focus === "balance";
        return ask(
          "남는 21학점은 어떻게 채울까요?",
          <>졸업 130학점 중 전공 78 + 교양 31을 뺀 <b>21학점(약 7과목)</b>은 내 스타일대로 고를 수 있어요.</>,
          <>
            <div className="opts">
              {FOCUS_OPTS.map((o, i) => (
                <button key={o.id} type="button" className="opt rich" style={nth(i)} aria-pressed={a.focus === o.id} onClick={() => setA({ ...a, focus: o.id })}>
                  <p><b>{o.title}</b></p>
                  <span>{o.desc}</span>
                </button>
              ))}
            </div>
            {showAreas && (
              <div className="area-pick">
                <p className="flabel">관심 있는 교양(선필교) 영역이 있나요? <span className="muted small">(선택 · 최대 3개)</span></p>
                <div className="opts wrap">
                  {rules.areas.map((area) => {
                    const on = a.areas.includes(area);
                    return (
                      <button key={area} type="button" className="opt-chip small" aria-pressed={on} disabled={!on && a.areas.length >= 3} onClick={() => setA({ ...a, areas: on ? a.areas.filter((x) => x !== area) : [...a.areas, area] })}>
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>,
          <><button className="btn main big" onClick={() => next()}>초안 보기</button><button type="button" className="btn quiet big" onClick={() => pick({ focus: "balance", areas: [] })}>건너뛰기</button></>
        );
      }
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

function Options({ value, not, unit, firstTrackId, list, firm, onPick }: { value: string; unit?: string; not?: string; firstTrackId?: string; list: Match[]; firm: Map<string, number>; onPick: (id: string) => void }) {
  const firstTrack = firstTrackId ? ix.tracks.get(firstTrackId) : undefined;
  const [mode, setMode] = useState<"all" | "deep" | "fuse">("all");
  const pool = list.filter((m) => {
    if (m.track.id === not || !canFirst(unit, m.track.id)) return false;
    if (!firstTrack || mode === "all") return true;
    return mode === "deep" ? m.track.college === firstTrack.college : m.track.college !== firstTrack.college;
  });
  const top = pool.slice(0, 4), all = ix.catalog.tracks.filter((t) => canFirst(unit, t.id));
  const hidden = value && !top.some((m) => m.track.id === value) ? ix.tracks.get(value)?.college ?? "" : "";
  const [col, setCol] = useState(hidden);
  return (
    <>
      {firstTrack && list.length > 0 && (
        <div className="opts wrap combo-filter" role="group" aria-label="트랙 조합 방식">
          <button type="button" className="opt-chip" aria-pressed={mode === "all"} onClick={() => setMode("all")}>전체 추천</button>
          <button type="button" className="opt-chip" aria-pressed={mode === "deep"} onClick={() => setMode("deep")}>심화 조합 (같은 단과대)</button>
          <button type="button" className="opt-chip" aria-pressed={mode === "fuse"} onClick={() => setMode("fuse")}>융합 조합 (타 단과대)</button>
        </div>
      )}
      {top.length > 0 && <div className="opts">{top.map((m, i) => {
        const syn = firstTrack ? comboSynergy(firstTrack, m.track) : null;
        return (
          <button key={m.track.id} className="opt rich" style={nth(i)} aria-pressed={value === m.track.id} onClick={() => onPick(m.track.id)}>
            <p>
              <b>{m.track.name}</b> <small>{ix.catalog.colleges[m.track.college]}</small>
              {syn && <span className={"tag combo-badge " + (syn.kind === "융합 조합" ? "fuse" : "line")}>{syn.kind}</span>}
            </p>
            {m.reasons.map((r) => <span key={r}>{r}</span>)}
            {syn && <span className="syn-note">{syn.note}</span>}
            <em>추천 기준을 바꿔 본 {TRIALS}번 중 {firm.get(m.track.id) ?? 0}번 남았어요</em>
          </button>
        );
      })}</div>}
      <div className="browse">
        <h2>{top.length ? "전체 트랙에서 고르기" : "단과대학"}</h2>
        <div className="opts wrap">{Object.entries(ix.catalog.colleges).map(([k, n], i) => <button key={k} className="opt-chip" style={nth(i)} aria-expanded={col === k} aria-pressed={col === k} onClick={() => setCol(col === k ? "" : k)}>{n}</button>)}</div>
        {col && <div className="opts cols2" key={col}>{all.filter((t) => t.college === col && t.id !== not).map((t, i) => <button key={t.id} className="opt" style={nth(i)} aria-pressed={value === t.id} onClick={() => onPick(t.id)}>{t.name}</button>)}</div>}
      </div>
    </>
  );
}

function buildPriorItems(now: string, existing: Item[], takenCodes: string[], doneActs: string[], takenMeta?: Record<string, TakenMeta>): Item[] {
  const nowIdx = SEMS.indexOf(now);
  const prevSem = SEMS[Math.max(0, (nowIdx < 0 ? 1 : nowIdx) - 1)];
  const pastSems = nowIdx > 0 ? SEMS.slice(0, nowIdx) : ["1-1"];
  const have = new Set(existing.map((i) => i.code).filter((c): c is string => !!c));
  const extraCourses: Item[] = [];
  for (const code of takenCodes) {
    if (have.has(code)) continue;
    const meta = takenMeta?.[code];
    const c = ix.course(code);
    if (!meta && !c) continue;
    const slot = meta?.sem ?? ix.slots(code).find((s) => pastSems.includes(s)) ?? prevSem;
    extraCourses.push({
      id: newId(),
      kind: "course",
      sem: slot,
      code,
      title: meta?.title ?? c!.name,
      credits: meta?.credits ?? c!.credits,
      done: true,
      ...(meta?.grade ? { grade: meta.grade } : {}),
      ...(meta?.zone ? { zone: meta.zone } : {}),
    });
  }
  const haveActs = new Set(existing.filter((i) => i.kind === "external").map((i) => i.title));
  const extraActs: Item[] = doneActs
    .filter((t) => !haveActs.has(t))
    .map((title) => ({ id: newId(), kind: "external", sem: prevSem, title, credits: 0, done: true }));
  return [...existing, ...extraCourses, ...extraActs];
}

function TakenStep({ a, setA, head, onNext, onSkip }: { a: Answers; setA: (next: Answers) => void; head: Ref<HTMLHeadingElement>; onNext: () => void; onSkip: () => void }) {
  const [q, setQ] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [missed, setMissed] = useState<string[]>([]);
  const [ocrState, setOcrState] = useState<{ pct: number; label: string } | null>(null);
  const allCourses = useMemo(() => Object.entries(ix.catalog.courses).map(([code, c]) => ({ code, name: c.name, credits: c.credits })), []);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return allCourses.filter((c) => c.name.toLowerCase().includes(t) || c.code.toLowerCase().includes(t)).slice(0, 10);
  }, [q, allCourses]);
  const feedback = useMemo(() => suggestCareersFromHistory(ix, tags, a.takenCodes, a.doneActs), [a.takenCodes, a.doneActs]);
  const toggleCode = (code: string) => {
    const has = a.takenCodes.includes(code);
    setA({ ...a, takenCodes: has ? a.takenCodes.filter((x) => x !== code) : [...a.takenCodes, code] });
  };
  const toggleAct = (act: string) => {
    const has = a.doneActs.includes(act);
    setA({ ...a, doneActs: has ? a.doneActs.filter((x) => x !== act) : [...a.doneActs, act] });
  };
  const applyPasteText = (src: string) => {
    const res = parsePaste(ix, src, [], "1-1");
    setMissed(res.missed);
    const valid = res.rows.filter((r): r is typeof r & { code: string } => !!r.code);
    if (!valid.length) { toast("과목을 찾지 못했어요. 과목 이름이나 코드가 들어 있는지 확인해 주세요."); return; }
    const nextMeta: Record<string, TakenMeta> = { ...(a.takenMeta ?? {}) };
    for (const r of valid) {
      nextMeta[r.code] = { title: r.title, credits: r.credits, sem: r.sem, grade: r.grade, zone: r.zone };
    }
    setA({ ...a, takenCodes: [...new Set([...a.takenCodes, ...valid.map((r) => r.code)])], takenMeta: nextMeta });
    setPasteText("");
    if (!res.missed.length) setShowPaste(false);
    toast(res.missed.length ? `${valid.length}과목 체크 · 찾지 못한 줄 ${res.missed.length}개` : `${valid.length}과목을 실제 학기 기준으로 체크했어요.`);
  };
  const readPaste = () => applyPasteText(pasteText);
  const onPasteImage = async (file?: File) => {
    if (!file) return;
    setOcrState({ pct: 5, label: "문자 인식 준비 중…" });
    try {
      const extracted = tidyOcr(ix, await readTranscriptImage(file, (pct, label) => setOcrState({ pct, label })));
      setPasteText(extracted);
      if (extracted.trim()) applyPasteText(extracted);
      else toast("이미지에서 글자를 찾지 못했어요.");
    } catch (e) {
      toast((e as Error).message || "이미지를 읽지 못했어요.");
    } finally {
      setOcrState(null);
    }
  };
  const hasAny = a.takenCodes.length > 0 || a.doneActs.length > 0;
  return (
    <section className="ask" key="taken">
      <h1 ref={head} tabIndex={-1}>이미 들은 수업·활동이 있나요?</h1>
      <p className="lead">{semName(a.now)} 기준으로 들은 과목과 해본 활동을 체크하면 남은 학기만 짜고, 고민해 볼 진로도 알려 드려요.</p>
      <div className="taken-block">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="flabel">들은 과목 체크 ({a.takenCodes.length}과목)</span>
          <button type="button" className="link small" onClick={() => setShowPaste(!showPaste)}>{showPaste ? "검색으로 체크하기" : "성적표 붙여넣기로 한 번에 체크"}</button>
        </div>
        {showPaste ? (
          <div className="paste-mini">
            <div className="ocr-row">
              <label className="btn small">
                이미지(스크린샷)에서 읽기
                <input type="file" accept="image/*" hidden disabled={!!ocrState} onChange={(e) => { void onPasteImage(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {ocrState && <span className="muted small">{ocrState.label} ({ocrState.pct}%)</span>}
            </div>
            <textarea rows={4} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"종합정보시스템 성적표를 복사해 붙여 넣으세요.\n예: 전필\t인공지능 수학\tY030004\t3\tA+"} />
            <div className="row"><button type="button" className="btn small main" disabled={!pasteText.trim() || !!ocrState} onClick={readPaste}>과목 찾기</button></div>
            {missed.length > 0 && (
              <details open>
                <summary className="small muted">읽지 못한 줄 {missed.length}개 (직접 검색해 체크해 주세요)</summary>
                <ul className="missed">{missed.map((m, k) => <li key={k}>{m}</li>)}</ul>
              </details>
            )}
          </div>
        ) : (
          <>
            <input aria-label="들은 과목 검색" value={q} onChange={(e) => setQ(e.target.value)} placeholder="과목 이름이나 코드 검색 (예: 자료구조, 빅데이터, Python)" autoComplete="off" />
            {hits.length > 0 && (
              <div className="opts wrap">
                {hits.map((c) => {
                  const on = a.takenCodes.includes(c.code);
                  return (
                    <button key={c.code} type="button" className="opt-chip small" aria-pressed={on} onClick={() => toggleCode(c.code)}>
                      {on ? "✓ " : ""}{c.name} <small className="muted">{c.credits}학점</small>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
        {a.takenCodes.length > 0 && (
          <div className="picked-tags">
            {a.takenCodes.slice(0, 12).map((code) => (
              <button key={code} type="button" className="tag-remove" onClick={() => toggleCode(code)} aria-label={`${ix.course(code)?.name ?? code} 빼기`}>
                {ix.course(code)?.name ?? code}{a.takenMeta?.[code]?.grade && ` ${a.takenMeta[code].grade}`} ×
              </button>
            ))}
            {a.takenCodes.length > 12 && <span className="muted small">외 {a.takenCodes.length - 12}과목</span>}
          </div>
        )}
      </div>
      <div className="taken-block">
        <span className="flabel">해본 대외활동·경험 (선택)</span>
        <div className="opts wrap">
          {activities.external.slice(0, 9).map((act) => (
            <button key={act} type="button" className="opt-chip small" aria-pressed={a.doneActs.includes(act)} onClick={() => toggleAct(act)}>
              {act}
            </button>
          ))}
        </div>
      </div>
      <div className="taken-block cohort-box">
        <span className="flabel">복학생·이전 학번(2023학번 이전) 안내</span>
        <p className="muted small">입학년도 이후 1학년 교양필수·전공기초 과목이 바뀌어 이미 들었는데도 다시 추천될 수 있어요. 해당하는 항목을 체크하면 자동 배치에서 빼 드려요.</p>
        <label className="pick">
          <input type="checkbox" checked={a.skipGeneralReq} onChange={(e) => setA({ ...a, skipGeneralReq: e.target.checked })} />
          <span>1학년 <b>교양필수</b>는 구 교육과정으로 이미 끝냈어요 (2024+ 교필 자동 배치 안 함)</span>
        </label>
        <label className="pick">
          <input type="checkbox" checked={a.skipMajorBasic} onChange={(e) => setA({ ...a, skipMajorBasic: e.target.checked })} />
          <span>1학년 <b>전공기초</b>는 구 교육과정으로 이미 끝냈어요 (전공기초 자동 배치 안 함)</span>
        </label>
      </div>
      {hasAny && (feedback.tracks.length > 0 || feedback.activityTips.length > 0) && (
        <div className="feedback-box" role="status">
          <h2>들은 수업·활동으로 본 추천 진로 피드백</h2>
          {feedback.tracks.length > 0 && (
            <ul className="fb-list">
              {feedback.tracks.map((t) => (
                <li key={t.track.id}>
                  <b>{t.track.name}</b> <span className="muted small">({t.matchedCourses.slice(0, 3).join(", ")}{t.matchedCourses.length > 3 ? ` 외 ${t.matchedCourses.length - 3}개` : ""} 이수)</span>
                  <div className="small">고민해 볼 진로: {t.jobs.join(", ")}</div>
                </li>
              ))}
            </ul>
          )}
          {feedback.activityTips.length > 0 && (
            <ul className="fb-tips">
              {feedback.activityTips.map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="ask-foot">
        <button type="button" className="btn main big" onClick={onNext}>{hasAny ? "이 내역으로 다음" : "건너뛰고 다음"}</button>
        <button type="button" className="btn quiet big" onClick={onSkip}>초기화·건너뛰기</button>
      </div>
    </section>
  );
}

function Result({ a, steps, open, head }: { a: Answers; steps: Step[]; open: (s: Step) => void; head: Ref<HTMLHeadingElement> }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const { t1, t2, p1, p2, now, career, detail, focus, areas } = a;
  const isFreshman = now === "1-1";
  const takenCodes = isFreshman ? [] : a.takenCodes;
  const takenMeta = isFreshman ? undefined : a.takenMeta;
  const doneActs = isFreshman ? [] : a.doneActs;
  const skipGeneralReq = isFreshman ? false : a.skipGeneralReq;
  const skipMajorBasic = isFreshman ? false : a.skipMajorBasic;
  const fullCareer = [career.trim(), detail.trim()].filter(Boolean).join(" · ");
  const syn = comboSynergy(ix.tracks.get(t1), ix.tracks.get(t2));
  const keepItems = useMemo(() => buildPriorItems(now, s.record, takenCodes, doneActs, takenMeta), [now, s.record, takenCodes, doneActs, takenMeta]);
  const feedback = useMemo(() => suggestCareersFromHistory(ix, tags, [...new Set([...s.record.map((i) => i.code).filter((c): c is string => !!c), ...takenCodes])], doneActs), [s.record, takenCodes, doneActs]);
  // 지난 학기 기록이 없으면 1학년부터 권장 과목으로 채워 두고, 성적을 넣은 뒤 다시 맞춘다
  const guess = !isFreshman && !keepItems.some((i) => i.kind === "course") && !skipGeneralReq && !skipMajorBasic;
  const made = useMemo(() => (t1 ? safeDraft(ix, { track1: t1, track2: t2, career: fullCareer, path1: p1, path2: p2, now: guess ? "1-1" : now, keep: keepItems, focus, areas, skipGeneralReq, skipMajorBasic }) : null), [t1, t2, fullCareer, now, p1, p2, keepItems, focus, areas, skipGeneralReq, skipMajorBasic]);
  const items: Item[] = made?.items ?? [];
  const sum = useMemo(() => summarize(ix, { track1: t1, track2: t2, items }), [items]);
  const totalPlanned = sum.total.done + sum.total.plan;
  const missingCredits = Math.max(0, sum.total.need - totalPlanned);
  const make = async (blank: boolean) => {
    setBusy(true);
    try {
      await ensureSession(now);
      if (now !== s.now) setNow(now);
      const goals: Record<string, string> = {};
      if (skipGeneralReq) goals.skipGeneralReq = "1";
      if (skipMajorBasic) goals.skipMajorBasic = "1";
      if (a.unit) goals.unit = a.unit;
      await createMap({ title: fullCareer || trackName(t1) || "내 로드맵", career: fullCareer, track1: t1, track2: t2, items: blank ? [] : items, goals });
      if (!blank) track("초안 만들기");
      try { sessionStorage.removeItem(KEEP); } catch { /* 무시 */ }
      go("");
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const likesSummary = [
    ...a.likes.map((l) => tags.interests.find((i) => i.id === l)?.label).filter(Boolean),
    ...(detail.trim() ? [detail.trim()] : []),
  ].join(", ");
  const focusLabel = FOCUS_OPTS.find((o) => o.id === focus)?.title ?? "기본 균형";
  const balanceSummary = areas.length ? `${focusLabel} (${areas.join("·")})` : focusLabel;
  const takenSummary = [
    takenCodes.length ? `과목 ${takenCodes.length}개` : "",
    doneActs.length ? `활동 ${doneActs.length}개` : "",
    skipGeneralReq ? "교필 제외" : "",
    skipMajorBasic ? "전기 제외" : "",
  ].filter(Boolean).join(" · ");
  const said: Partial<Record<Step, string>> = {
    now: semName(now),
    unit: a.unit ? unitOf(a.unit)?.name ?? "모집단위 미지정" : "모집단위 미지정",
    mode: a.mode === "roadmap" ? "내 트랙 진로 로드맵" : "트랙 변경·탐색",
    career: career.trim() || "진로는 아직", likes: likesSummary || "세부 관심은 건너뜀",
    taken: takenSummary || "이수 체크 건너뜀",
    t1: trackName(t1) || "트랙은 나중에", p1: p1 || "목표 진로는 아직", t2: trackName(t2) || (isDept(ix.tracks.get(t1)) ? "심화전공 (제2트랙 없음)" : "아직 못 정했어요"), p2: p2 || "목표 진로는 아직",
    balance: balanceSummary,
  };
  const n = (st: string) => made?.rules.filter((r) => r.status === st).length ?? 0;
  const facts = [
    `과목 ${items.filter((i) => i.kind === "course" && !i.open).length}개를 열리는 학기에 맞춰 놓았어요`,
    `졸업 ${sum.total.need}학점 가운데 ${Math.min(sum.total.need, sum.total.done + sum.total.plan)}학점의 자리를 잡았어요`,
    `규칙 ${n("pass")}가지를 통과했어요${n("ask") ? `. ${n("ask")}가지는 직접 확인해 주세요` : ""}`,
  ];
  return (
    <section className="ask result">
      <h1 ref={head} tabIndex={-1}>{made?.ok ? (missingCredits > 0 ? "남은 학기 초안이 나왔어요" : "4년 계획 초안이 나왔어요") : t1 ? "초안을 보여 드리지 못했어요" : "트랙은 나중에 정해도 돼요"}</h1>
      {made?.ok && missingCredits > 0 && (
        <p className="note warn-banner">
          <b>지난 학기 확인 필요:</b> 졸업 {sum.total.need}학점 중 <b>{missingCredits}학점이 비어 있어요.</b> 체크하지 않은 이전 학기 이수 과목이 있다면 시작한 뒤 <b>‘성적 붙여넣기’</b>로 채워 주세요.
        </p>
      )}
      <div className="said"><span className="muted small">내 답 · 누르면 바꿀 수 있어요</span><div className="opts wrap">{steps.filter((x) => said[x]).map((x, i) => <button key={x} className="opt-chip" style={nth(i)} onClick={() => open(x)} aria-label={`${NAME[x]}: ${said[x]}. 바꾸기`}>{said[x]}</button>)}</div></div>
      {made?.ok && <div className="result-trail"><Trail now={now} goal={career.trim() || "졸업"} /></div>}
      {syn && <p className="note syn-box"><b>{syn.kind}</b> · {trackName(t1)} + {trackName(t2)} — {syn.note}</p>}
      {(feedback.tracks.length > 0 || feedback.activityTips.length > 0) && (
        <div className="feedback-box">
          <h2>이수 수업·활동 기반 진로 피드백</h2>
          {feedback.careerIdeas.length > 0 && <p className="small">함께 고민해 볼 진로: <b>{feedback.careerIdeas.join(", ")}</b></p>}
          {feedback.activityTips.length > 0 && <ul className="fb-tips">{feedback.activityTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>}
        </div>
      )}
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
      <Programs compact track1={t1} track2={t2} career={fullCareer} takenCodes={takenCodes} />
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
