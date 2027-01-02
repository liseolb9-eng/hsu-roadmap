import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { newId } from "../shared/draft.ts";
import { ACT_PARTS, LIMIT, PARTS, PART_NAME, QUESTIONS, bySem, emptyNote, filled, has, noteKey, realTroubles, realWorks, safeLink, search, toText, type Note, type Part, type Trouble, type Work } from "../shared/note.ts";
import { CASE_QUESTIONS, answer, cases, pickedCases, type Case } from "../shared/portfolio.ts";
import { SEMS, semName, type Item } from "../shared/types.ts";
import { current, deleteNote, ix, noteOf, patchNote, toast, track, useStore } from "./store.ts";
import { Empty, Modal, Rail, go, useRoute } from "./ui.tsx";

export const noteLink = (i: Pick<Item, "code" | "title">, part?: Part) => `#/term/note?k=${encodeURIComponent(noteKey(i))}${part ? `&s=${part}` : ""}`;
/** 과목 옆에 붙는 버튼. 아직 없으면 첫 질문으로, 있으면 적어 둔 기록으로 간다 */
export function NoteButton({ i }: { i: Item }) {
  const n = filled(noteOf(useStore(), i)), all = i.kind === "course" ? PARTS.length : ACT_PARTS.length;
  return n ? <a className="btn small noted" href={noteLink(i)} aria-label={`${i.title} 기록 보기, ${all}가지 중 ${n}가지 적음`}>기록 {n}/{all}</a> : <a className="btn small" href={noteLink(i, "works")} aria-label={`${i.title} 기록하기`}>기록하기</a>;
}

const ASK: Record<Part, [string, string]> = {
  works: ["무엇을 만들었어요?", "과제나 프로젝트를 하나씩 적어 주세요. 면접관이 처음 듣는다고 생각하면 쓰기 쉬워요."],
  troubles: ["어디서 막혔어요?", "문제, 시도, 해결 순서로 적어 두면 면접 답변이 그대로 완성돼요."],
  exam: ["시험에는 무엇이 나왔어요?", "문제를 그대로 옮기지 말고 어떤 주제가 나왔고 무엇이 어려웠는지 적어 주세요."],
  study: ["어떻게 공부했어요?", "효과가 있었던 방법과 다시 한다면 바꾸고 싶은 점을 적어 주세요."],
  insight: ["이 과목이 남긴 직관은 뭐예요?", "‘그 과목에서 무엇을 배웠어요?’라는 질문에 할 첫 문장이라고 생각해 보세요."],
};
const ACT_ASK: Partial<Record<Part, [string, string]>> = {
  works: ["무엇을 했어요?", "한 일을 하나씩 적어 주세요. 포트폴리오에 그대로 옮겨 쓸 수 있어요."],
  insight: ["이 활동이 남긴 것은 뭐예요?", "면접에서 이 활동을 한 문장으로 소개한다고 생각해 보세요."],
};
const HINT = {
  exam: "예: 트리 순회와 해시 충돌이 나왔다. 시간 복잡도를 말로 설명하는 문제가 가장 어려웠다.",
  study: "예: 수업 뒤에 그날 배운 구조를 빈 파일에서 다시 만들어 봤다. 눈으로만 볼 때보다 오래 남았다.",
  insight: "예: 빠른 코드는 문법보다 데이터에 맞는 구조를 고르는 데서 나온다.",
};

export function NotePage() {
  const st = useStore(), [, q] = useRoute(), key = q.get("k") ?? "", map = current(st);
  const old = st.notes.find((n) => n.key === key), item = map?.items.find((i) => !i.open && noteKey(i) === key);
  // 로드맵에서 뺀 활동이면 적어 둔 기록의 종류로 알아본다
  const act = item ? item.kind !== "course" : !!old?.works.some((w) => w.kind === "활동"), parts = act ? ACT_PARTS : PARTS;
  const known = item ?? (key && ix.catalog.courses[key] ? { title: ix.course(key).name, sem: st.now } : null);
  const about = { key, title: item?.title ?? old?.title ?? known?.title ?? "", sem: item?.sem ?? old?.sem ?? st.now };
  const at = parts.indexOf(q.get("s") as Part), step = parts[at];
  const head = useRef<HTMLHeadingElement>(null), shown = useRef(step), [ask, setAsk] = useState(false);
  useEffect(() => { if (shown.current !== step) { shown.current = step; scrollTo(0, 0); head.current?.focus({ preventScroll: true }); } }, [step]);
  if (!about.title) return <div className="page"><h1>과목이나 활동을 찾지 못했어요</h1><p>로드맵에서 빠졌거나 주소가 잘못됐어요.</p><div><a className="btn" href="#/term">이번 학기로 가기</a></div></div>;
  const note: Note = old ? { ...old, title: about.title, sem: about.sem } : emptyNote(key, about.title, about.sem);
  const save = (p: Partial<Note>) => patchNote(about, p);
  const open = (p?: Part) => go(`term/note?k=${encodeURIComponent(key)}${p ? `&s=${p}` : ""}`);

  if (!step) return (
    <div className="page note-page">
      <div className="page-head"><a className="back" href="#/term">이번 학기</a><div className="row"><a className="btn" href="#/portfolio">포트폴리오에서 보기</a>{old && <button className="btn quiet danger-line" onClick={() => setAsk(true)}>기록 지우기</button>}</div></div>
      <NoteSheet n={note} head={head} onEdit={open} act={act} />
      <Private />
      {ask && <Modal title="기록 지우기" onClose={() => setAsk(false)}><p>‘{about.title}’에 적은 내용을 서버에서 지워요. 되돌릴 수 없어요.</p><div className="row"><button className="btn danger" onClick={() => void deleteNote(key).then(() => { toast("기록을 지웠어요."); go("term"); }, (e) => toast(e.message))}>기록 지우기</button><button className="btn" onClick={() => setAsk(false)}>그대로 두기</button></div></Modal>}
    </div>
  );
  const next = () => { if (step === "insight") track("과목 기록"); open(parts[at + 1]); };
  return (
    <div className="flow">
      <Rail at={at} total={parts.length} name={act && step === "works" ? "한 일" : PART_NAME[step]} onBack={() => (at ? open(parts[at - 1]) : filled(note) ? open() : go("term"))} />
      <section className="ask" key={step}>
        <p className="ask-of">{about.title} · {semName(about.sem)}</p>
        <h1 ref={head} tabIndex={-1}>{act && ACT_ASK[step] ? ACT_ASK[step][0] : ASK[step][0]}</h1>
        <p className="lead">{act && ACT_ASK[step] ? ACT_ASK[step][1] : ASK[step][1]}</p>
        {step === "works" ? <Works list={note.works} act={act} onChange={(works) => save({ works })} /> : step === "troubles" ? <Troubles list={note.troubles} onChange={(troubles) => save({ troubles })} />
          : <Area label={PART_NAME[step]} rows={step === "insight" ? 3 : 7} max={step === "insight" ? LIMIT.insight : LIMIT.long} value={note[step]} hint={HINT[step]} onChange={(v) => save({ [step]: v })} hide />}
        <div className="ask-foot"><button className="btn main big" onClick={next}>{step === "insight" ? "기록 마치기" : has(note, step) ? "다음" : "건너뛰고 다음"}</button>{filled(note) > 0 && step !== "insight" && <button className="btn quiet big" onClick={() => open()}>여기까지 할게요</button>}</div>
        <Private />
      </section>
    </div>
  );
}
const Private = () => <p className="muted small">쓰는 대로 저장돼요. 로드맵을 공개해도 이 기록은 다른 학생에게 보이지 않아요.</p>;

function Area({ label, value, onChange, max, hint, rows = 3, hide }: { label: string; value: string; onChange: (v: string) => void; max: number; hint?: string; rows?: number; hide?: boolean }) {
  return <label className="field area">{hide ? <span className="sr">{label}</span> : label}<textarea rows={rows} maxLength={max} value={value} placeholder={hint} onChange={(e) => onChange(e.target.value)} />{value.length > max * 0.9 && <small className="muted">{value.length}/{max}자</small>}</label>;
}
/** 처음에는 빈 칸 하나를 보여 주고, 글자를 쓰기 시작해야 저장한다 */
function useRows<T extends { id: string }>(list: T[], blank: () => T, onChange: (v: T[]) => void) {
  const [first] = useState(blank), rows = list.length ? list : [first];
  return { rows, set: (id: string, p: Partial<T>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r))), drop: (id: string) => onChange(rows.filter((r) => r.id !== id)), add: () => onChange([...rows, blank()]) };
}
function Rows<T extends { id: string }>({ r, name, children }: { r: ReturnType<typeof useRows<T>>; name: string; children: (x: T, n: number) => ReactNode }) {
  return (
    <div className="blocks">
      {r.rows.map((x, n) => <fieldset key={x.id} className="block"><legend className="sr">{name} {n + 1}</legend>{children(x, n)}{r.rows.length > 1 && <button className="link danger" onClick={() => r.drop(x.id)}>이 칸 지우기</button>}</fieldset>)}
      {r.rows.length < LIMIT.rows && <button className="btn" onClick={r.add}>{name} 하나 더 적기</button>}
    </div>
  );
}
function Works({ list, act, onChange }: { list: Work[]; act: boolean; onChange: (v: Work[]) => void }) {
  const r = useRows<Work>(list, () => ({ id: newId(), kind: act ? "활동" : "프로젝트", title: "", what: "", role: "", result: "", link: "" }), onChange);
  return <Rows r={r} name={act ? "한 일" : "과제·프로젝트"}>{(w) => <>
    {!act && <div className="chips" role="group" aria-label="종류">{(["프로젝트", "과제"] as const).map((k) => <button key={k} aria-pressed={w.kind === k} onClick={() => r.set(w.id, { kind: k })}>{k}</button>)}</div>}
    <label className="field">이름<input value={w.title} maxLength={LIMIT.title} onChange={(e) => r.set(w.id, { title: e.target.value })} placeholder="예: 캠퍼스 길찾기 앱" /></label>
    <Area label="무슨 문제를 풀었고 무엇을 만들었나요?" value={w.what} max={LIMIT.what} rows={4} onChange={(what) => r.set(w.id, { what })} hint="예: 건물 사이 계단을 피하는 길을 찾으려고 지도를 그래프로 바꾸고 최단 경로를 구했다." />
    <Area label="내가 맡은 일과 쓴 기술" value={w.role} max={LIMIT.role} onChange={(role) => r.set(w.id, { role })} hint="예: 4명 중 경로 탐색을 맡았다. Java로 다익스트라를 구현했다." />
    <Area label="결과" value={w.result ?? ""} max={LIMIT.result} rows={2} onChange={(result) => r.set(w.id, { result })} hint="예: 길찾기 시간을 8초에서 0.3초로 줄였다. 발표 평가에서 1등을 했다." />
    <label className="field">링크<input value={w.link} maxLength={LIMIT.link} inputMode="url" onChange={(e) => r.set(w.id, { link: e.target.value })} placeholder="GitHub나 발표자료 주소 (없으면 비워 두세요)" /></label>
    {w.link.trim() && !safeLink(w.link) && <p className="err small">주소 형식이 아니라서 링크로 열리지 않아요.</p>}
  </>}</Rows>;
}
function Troubles({ list, onChange }: { list: Trouble[]; onChange: (v: Trouble[]) => void }) {
  const r = useRows<Trouble>(list, () => ({ id: newId(), problem: "", tried: "", fix: "", learned: "" }), onChange);
  const F: [keyof Omit<Trouble, "id">, string, string][] = [["problem", "어떤 문제였나요?", "예: 건물이 200개를 넘자 길찾기에 8초가 걸렸다."], ["tried", "무엇을 해 봤나요?", "예: 결과를 저장해 두는 방법을 먼저 써 봤지만 첫 검색은 여전히 느렸다."], ["fix", "어떻게 해결했나요?", "예: 매번 전체를 훑던 부분을 우선순위 큐로 바꿔 0.3초로 줄였다."], ["learned", "무엇을 배웠나요?", "예: 고치기 전에 어디가 느린지 먼저 재야 한다."]];
  return <Rows r={r} name="막혔던 점">{(t) => F.map(([k, label, hint]) => <Area key={k} label={label} hint={hint} rows={2} max={LIMIT.trouble} value={t[k]} onChange={(v) => r.set(t.id, { [k]: v })} />)}</Rows>;
}

/** 과목 하나의 기록. 면접 직전에 읽기 쉽도록 한 문장 직관을 맨 위에 둔다 */
export function NoteSheet({ n, onEdit, head, act }: { n: Note; act?: boolean; onEdit?: (p: Part) => void; head?: React.Ref<HTMLHeadingElement> }) {
  const H = onEdit ? "h1" : "h2";
  const part = (p: Part, body: ReactNode) => (has(n, p) || (onEdit && (!act || ACT_PARTS.includes(p)))) && (
    <section key={p} className={"np np-" + p}><h3>{PART_NAME[p]}{onEdit && <button className="link" onClick={() => onEdit(p)} aria-label={`${PART_NAME[p]} ${has(n, p) ? "고치기" : "적기"}`}>{has(n, p) ? "고치기" : "적기"}</button>}</h3>{has(n, p) ? body : <p className="muted">아직 적지 않았어요.</p>}</section>);
  const dl = (rows: [string, string][]) => <dl>{rows.filter(([, v]) => v.trim()).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="pre">{v.trim()}</dd></div>)}</dl>;
  return (
    <article className="nb">
      <header><H ref={head} tabIndex={-1}>{n.title}</H><span>{semName(n.sem)}</span></header>
      {part("insight", <p className="pre">{n.insight.trim()}</p>)}
      {part("works", realWorks(n).map((w) => { const u = safeLink(w.link); return <div key={w.id} className="entry"><h4><span className="tag line">{w.kind}</span>{w.title.trim() || "이름 없음"}</h4>{dl([["내용", w.what], ["내 역할", w.role], ["결과", w.result ?? ""]])}{u ? <a href={u} target="_blank" rel="noreferrer noopener">{w.link.trim()}</a> : w.link.trim() && <p>{w.link.trim()}</p>}</div>; }))}
      {part("troubles", realTroubles(n).map((t) => <div key={t.id} className="entry">{dl([["문제", t.problem], ["시도", t.tried], ["해결", t.fix], ["배운 점", t.learned]])}</div>))}
      {part("exam", <p className="pre">{n.exam.trim()}</p>)}
      {part("study", <p className="pre">{n.study.trim()}</p>)}
    </article>
  );
}

export function Interview() {
  const st = useStore(), map = current(st), [word, setWord] = useState(""), [mode, setMode] = useState<"course" | "ask">("course");
  const all = useMemo(() => st.notes.filter((n) => filled(n)).sort(bySem), [st.notes]), list = search(all, word);
  // 포트폴리오 화면이 처음 여는 로드맵(대표)에서 고른 경험과 같게 한다
  const rep = st.maps.find((m) => m.rep) ?? st.maps[0], picked = useMemo(() => (rep ? pickedCases(cases(st.notes), rep.goals.cases) : []), [st.notes, rep?.goals.cases]);
  const todo = (map?.items ?? []).filter((i) => i.kind === "course" && !i.open && (i.done || SEMS.indexOf(i.sem) <= SEMS.indexOf(st.now)) && !filled(noteOf(st, i))).sort((a, b) => SEMS.indexOf(b.sem) - SEMS.indexOf(a.sem));
  const file = () => {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob(["\ufeff" + toText(all, day)], { type: "text/plain;charset=utf-8" }));
    a.href = url; a.download = `과목기록-${day}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    track("면접 노트 저장"); toast("내 기기에 파일로 저장했어요.");
  };
  return (
    <div className="interview">
      <style>{`@media print{@page{size:A4 portrait;margin:13mm}}`}</style>
      <div className="no-print interview-top">
        <p className="lead">면접 가기 전에 여기만 다시 보세요. 과목마다 무엇을 만들고, 어디서 막히고, 무엇이 남았는지 모아 두었어요.</p>
        {picked.length > 0 && <section className="case-qs"><div className="page-head"><h2>포트폴리오에 넣은 경험</h2><a className="link" href="#/portfolio?form=job">경험 바꾸기</a></div><p className="muted small">면접관은 낸 포트폴리오를 보고 물어요. 소리 내어 답해 본 다음, 질문을 눌러 내가 적어 둔 재료와 비교해 보세요. 질문은 개발팀이 고른 예시예요.</p>{picked.map((c) => <CaseQuestions key={c.id} c={c} />)}</section>}
        {all.length > 0 && <>
          <h2 className="all-notes">모든 기록</h2>
          <div className="row between"><div className="chips" role="group" aria-label="보는 방법"><button aria-pressed={mode === "course"} onClick={() => setMode("course")}>과목별로 보기</button><button aria-pressed={mode === "ask"} onClick={() => setMode("ask")}>예상 질문으로 연습</button></div>
            <div className="row"><button className="btn" onClick={file}>글 파일로 저장</button><button className="btn main" onClick={() => { track("면접 노트 저장"); window.print(); }}>인쇄하거나 PDF로 저장</button></div></div>
          <p className="muted small">이어하기 코드를 잃어버리면 기록을 되찾을 수 없어요. 학기가 끝날 때마다 파일로 저장해 두세요.</p>
          {mode === "course" && <label className="field"><span className="sr">기록에서 찾기</span><input type="search" value={word} onChange={(e) => setWord(e.target.value)} placeholder="기술, 과목, 프로젝트 이름으로 찾기" /></label>}
        </>}
      </div>
      {!all.length ? <Empty>아직 적어 둔 기록이 없어요. {todo.length ? "아래에서 과목을 골라 첫 기록을 남겨 보세요. 다섯 가지를 하나씩 물어볼게요." : <>지금 듣는 과목을 <a href="#/">로드맵</a>에 담으면 여기에서 기록할 수 있어요.</>}</Empty> : <>
        {mode === "ask" && <div className="qs no-print"><p className="muted small">질문을 보고 먼저 말해 본 다음 눌러서 내가 적어 둔 재료와 비교해 보세요. 질문은 개발팀이 고른 예시예요.</p>{QUESTIONS.map((x) => <Question key={x.q} {...x} notes={all} />)}</div>}
        <div className={"notes" + (mode === "ask" ? " print-only" : "")}>{list.map((n) => <div key={n.key} className="note-wrap"><NoteSheet n={n} /><a className="link no-print" href={`#/term/note?k=${encodeURIComponent(n.key)}`} aria-label={`${n.title} 기록 고치기`}>고치기</a></div>)}{!list.length && <Empty>‘{word}’ 찾기 결과가 없어요.</Empty>}</div>
      </>}
      {todo.length > 0 && !word && <section className="todo-notes no-print"><h2>아직 기록이 없는 과목 <small>{todo.length}개</small></h2><div className="opts wrap">{todo.map((i) => <a key={i.id} className="opt-chip" href={noteLink(i, "works")}>{i.title}</a>)}</div></section>}
    </div>
  );
}
function CaseQuestions({ c }: { c: Case }) {
  const ready = CASE_QUESTIONS.filter((x) => answer(x, c).length).length;
  return (
    <article className="case-q"><h3>{c.work.title.trim() || "이름 없음"}<small>{c.note.title}, {semName(c.note.sem)}</small><em>{ready === CASE_QUESTIONS.length ? "재료를 모두 모았어요" : `재료 ${ready}/${CASE_QUESTIONS.length}`}</em></h3>
      {CASE_QUESTIONS.map((x) => { const a = answer(x, c); return (
        <details key={x.q} className="q"><summary>{x.q}{!a.length && <small>아직 없음</small>}</summary>
          {a.length ? <div className="case-a">{a.map((p, i) => <p key={i} className="pre"><b>{p.label} </b>{p.text.trim()}</p>)}</div> : <p className="case-a muted">이 질문에 쓸 내용이 아직 없어요. <a href={`#/term/note?k=${encodeURIComponent(c.note.key)}&s=${x.part}`}>지금 적기</a></p>}
        </details>); })}
    </article>
  );
}
function Question({ q, from, notes }: (typeof QUESTIONS)[number] & { notes: Note[] }) {
  const hits = notes.flatMap((n) => from(n).map((p) => ({ n, p: p.filter((x) => x.text.trim()) }))).filter((h) => h.p.length);
  return (
    <details className="q"><summary>{q}<small>{hits.length ? `재료 ${hits.length}개` : "아직 없음"}</small></summary>
      {hits.length ? <ul>{hits.map((h, i) => <li key={i}><a href={`#/term/note?k=${encodeURIComponent(h.n.key)}`}>{h.n.title}</a>{h.p.map((x, j) => <p key={j} className="pre">{x.label && <b>{x.label} </b>}{x.text.trim()}</p>)}</li>)}</ul> : <p className="muted">이 질문에 쓸 기록이 아직 없어요. 과목 기록을 채우면 여기에 모여요.</p>}
    </details>
  );
}
