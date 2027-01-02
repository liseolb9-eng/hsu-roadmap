import { useMemo, useState, type ReactNode } from "react";
import { check, rules, summarize } from "../shared/plan.ts";
import {
  MAX_CASES, MAX_SKILLS, cases, missing, otherActs, pickedCases, ranked,
  saveCases, skillIdeas, unsure, toCvMarkdown, toPortfolioMarkdown, type Case, type Skill,
} from "../shared/portfolio.ts";
import { LIMIT, safeLink } from "../shared/note.ts";
import { SEMS, semName } from "../shared/types.ts";
import { ix, pairName, patchMap, toast, track, useStore, view } from "./store.ts";
import { ABOUT, ROWS, rowOf } from "../shared/more.ts";
import { Consult } from "./Consult.tsx";
import { Interview } from "./Notes.tsx";
import { Empty, go, useRoute } from "./ui.tsx";

const NAME = "roadmap.name", MAIL = "roadmap.mail", LINK = "roadmap.link";
const FORMS = [
  ["cv", "CV (이력서)"],
  ["job", "포트폴리오"],
  ["plan", "상담용 로드맵"],
  ["notes", "면접 노트"],
] as const;
type FormId = (typeof FORMS)[number][0];

/** 출력 문서 머리글용 이름·연락처는 이 기기에만 둔다. 이름은 학생이 교수님께 보내기를 누를 때만 함께 보낸다 */
function useLocal(key: string) {
  const [v, set] = useState(() => localStorage.getItem(key) ?? "");
  return [v, (x: string) => { set(x); localStorage.setItem(key, x); }] as const;
}

function downloadText(filename: string, text: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/markdown;charset=utf-8" }));
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function Portfolio() {
  const st = useStore(), [, q] = useRoute(), want = q.get("form");
  const form: FormId = !st.maps.length || want === "notes"
    ? "notes"
    : want === "job" || want === "plan" || want === "cv"
      ? want
      : "cv";
  const tabs = (
    <div className="chips" role="group" aria-label="추출 서식">
      {FORMS.filter(([k]) => k === "notes" || st.maps.length).map(([k, n]) => (
        <button key={k} aria-pressed={form === k} onClick={() => go(`portfolio?form=${k}`)}>{n}</button>
      ))}
    </div>
  );
  if (form === "notes") {
    return (
      <div className="page port">
        <div className="page-head no-print">
          <div>
            <h1>포트폴리오 · 추출</h1>
            <p className="muted small">로드맵과 이번 학기에서 적은 과목·과제 기록을 모아 정리하고 추출해요.</p>
          </div>
        </div>
        <div className="no-print">{tabs}</div>
        <Interview />
      </div>
    );
  }
  return <Papers form={form} tabs={tabs} />;
}

const GAP = { what: ["문제와 만든 것", "works"], role: ["내 역할", "works"], fix: ["해결 과정", "troubles"], result: ["결과", "works"] } as const;
function Papers({ form, tabs }: { form: "cv" | "job" | "plan"; tabs: ReactNode }) {
  const st = useStore();
  const [id, setId] = useState((st.maps.find((m) => m.rep) ?? st.maps[0]).id);
  const [name, setName] = useLocal(NAME);
  const [mail, setMail] = useLocal(MAIL);
  const [link, setLink] = useLocal(LINK);
  const [gpa, setGpa] = useState(true);
  const map = useMemo(() => view(st, st.maps.find((m) => m.id === id) ?? st.maps[0]), [st.maps, st.record, id]);
  const s = useMemo(() => summarize(ix, map), [map]);
  const all = useMemo(() => ranked(cases(st.notes)), [st.notes]);
  const picked = useMemo(() => pickedCases(all, map.goals.cases), [all, map.goals.cases]);
  const skills = useMemo(() => skillIdeas(ix, map).slice(0, MAX_SKILLS), [map]);
  const doneActs = useMemo(() => map.items.filter((i) => i.done && i.kind !== "course"), [map.items]);
  const goal = (k: string, v: string) => patchMap({ goals: { ...map.goals, [k]: v } }, map.id);
  const toggleCase = (c: Case) => {
    const ids = picked.map((x) => x.id);
    goal("cases", saveCases(ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]));
  };

  const exportMd = () => {
    const meta = { name, mail, link, gpa, pairName: pairName(map) };
    if (form === "cv") {
      downloadText(`CV-${today()}.md`, toCvMarkdown(ix, map, s, all, meta));
      track("포트폴리오 저장");
      toast("CV 마크다운(.md) 파일을 저장했어요.");
    } else if (form === "job") {
      downloadText(`포트폴리오-${today()}.md`, toPortfolioMarkdown(map, s, skills, picked, meta));
      track("포트폴리오 저장");
      toast("포트폴리오 마크다운(.md) 파일을 저장했어요.");
    }
  };

  return (
    <div className="page port">
      <div className="no-print">
        <div className="page-head">
          <div>
            <h1>포트폴리오 · 추출</h1>
            <p className="muted small">로드맵·이번 학기에서 적은 과제·프로젝트와 이수내역을 자동으로 정리해 CV·포트폴리오로 뽑아요.</p>
          </div>
          <div className="row">
            {form !== "plan" && <button className="btn" onClick={exportMd}>Markdown(.md) 저장</button>}
            <button className="btn main" onClick={() => { track("포트폴리오 저장"); window.print(); }}>인쇄 / PDF 저장</button>
          </div>
        </div>

        <div className="port-summary" aria-label="자동 정리된 기록 요약">
          <div><b>이수 학점</b><span>{s.total.done}/{rules.total}학점{s.gpa !== null ? ` · 평점 ${s.gpa.toFixed(2)}` : ""}</span></div>
          <div><b>작성한 과제·프로젝트</b><span>{all.length}건</span></div>
          <div><b>완료한 활동</b><span>{doneActs.length}건 · 비교과 {s.points.done}pt</span></div>
          <div className="port-summary-links">
            <a className="link" href="#/">로드맵에서 항목·기록 추가</a>
            <a className="link" href="#/term">이번 학기 과목 기록</a>
          </div>
        </div>

        <div className="port-opts">
          {tabs}
          {st.maps.length > 1 && (
            <label className="inline">로드맵
              <select value={map.id} onChange={(e) => setId(e.target.value)}>
                {st.maps.map((m) => <option key={m.id} value={m.id}>{m.title}{m.rep ? " (대표)" : ""}</option>)}
              </select>
            </label>
          )}
          <label className="pick"><input type="checkbox" checked={gpa} onChange={(e) => setGpa(e.target.checked)} />{form === "plan" ? "성적 넣기" : "평점 넣기"}</label>
        </div>

        {form === "plan" && <Consult map={map} name={name} setName={setName} gpa={gpa} setAsk={(v) => goal("ask", v)} />}
        {form === "job" && all.length > 0 && (
          <div className="port-pick">
            <span className="muted small">대표로 강조할 과제·프로젝트 ({picked.length}/{MAX_CASES}개 선택 · 클릭해서 포함/제외)</span>
            <div className="chips" role="group" aria-label="대표 과제 선택">
              {all.map((c) => {
                const on = picked.some((x) => x.id === c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && picked.length >= MAX_CASES}
                    onClick={() => toggleCase(c)}
                  >
                    {c.work.title.trim() || "이름 없음"} <small>({c.note.title})</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {form === "job" && picked.some((c) => missing(c).length > 0 || unsure(c)) && <ul className="port-gaps">{picked.map((c) => { const gaps = missing(c); return (gaps.length > 0 || unsure(c)) && (
          <li key={c.id}><b>{c.work.title.trim() || "이름 없음"}</b> {gaps.length > 0 && <>비어 있어요: {gaps.map((k) => <a key={k} href={`#/term/note?k=${encodeURIComponent(c.note.key)}&s=${GAP[k][1]}`}>{GAP[k][0]} 적기</a>)}</>}{unsure(c) && <span className="muted"> 프로젝트가 여러 개인 과목이라 막혔던 점은 자동으로 잇지 못했어요.</span>}</li>); })}</ul>}

        {form !== "plan" && <details className="port-meta">
          <summary>출력 문서에 이름·연락처 넣기 (선택 · 이 기기에만 저장)</summary>
          <div className="port-meta-fields">
            <label className="inline">이름 <input value={name} maxLength={20} placeholder="홍길동" onChange={(e) => setName(e.target.value)} /></label>
            <label className="inline">이메일 <input value={mail} maxLength={80} inputMode="email" placeholder="me@hansung.ac.kr" onChange={(e) => setMail(e.target.value)} /></label>
            <label className="inline">링크 <input value={link} maxLength={LIMIT.link} inputMode="url" placeholder="GitHub · 블로그 주소" onChange={(e) => setLink(e.target.value)} /></label>
          </div>
        </details>}
      </div>

      <style>{`@media print{@page{size:A4 ${form === "plan" ? "landscape" : "portrait"};margin:${form === "plan" ? 9 : 14}mm}}`}</style>
      <div className="sheet-wrap">
        {form === "cv" ? <CvSheet map={map} name={name} mail={mail} link={link} gpa={gpa} s={s} skills={skills} list={all} />
          : form === "job" ? <JobSheet map={map} name={name} mail={mail} link={link} gpa={gpa} s={s} skills={skills} picked={picked} totalCases={all.length} />
            : <Plan map={map} name={name} gpa={gpa} s={s} now={st.now} />}
      </div>
    </div>
  );
}

type P = { map: ReturnType<typeof view>; name: string; gpa: boolean; s: ReturnType<typeof summarize> };

const Head = ({ map, name, gpa, s }: P) => (
  <header>
    <h2>{name ? `${name}의 진로로드맵` : "진로로드맵"}</h2>
    <dl>
      <div><dt>희망 진로</dt><dd>{map.career || "탐색 중"}</dd></div>
      <div><dt>트랙</dt><dd>{pairName(map)}</dd></div>
      <div><dt>이수</dt><dd>{s.total.done}/{rules.total}학점, 비교과 {s.points.done}/{rules.points}pt</dd></div>
      {gpa && s.gpa !== null && <div><dt>평점</dt><dd>{s.gpa.toFixed(2)} / 4.5</dd></div>}
    </dl>
  </header>
);

/** 작성해 둔 과목·과제·프로젝트·활동 기록을 한눈에 정리한 CV(이력서) 서식 */
function CvSheet({ map, name, mail, link, gpa, s, skills, list }: P & { mail: string; link: string; skills: Skill[]; list: Case[] }) {
  const url = safeLink(link);
  const doneCourses = map.items.filter((i) => i.kind === "course" && i.done && !i.open && i.grade !== "F" && ["t1", "t2"].includes(s.zoneOf.get(i.id)?.zone ?? ""));
  const acts = otherActs(map.items, list);
  return (
    <article className="sheet job-sheet cv-sheet">
      <div className="job-top">
        <div>
          <h2>{name.trim() || "CV (이력서)"}</h2>
          <p className="job-goal">{map.career.trim() || pairName(map)}</p>
        </div>
        <ul>
          {mail.trim() && <li>{mail.trim()}</li>}
          {link.trim() && <li>{url ? <a href={url} target="_blank" rel="noreferrer noopener">{link.trim()}</a> : link.trim()}</li>}
          <li>한성대학교 {pairName(map)}</li>
          <li>이수 {s.total.done}/{rules.total}학점{gpa && s.gpa !== null ? ` · 평점 ${s.gpa.toFixed(2)} / 4.5` : ""}</li>
        </ul>
      </div>

      {skills.length > 0 && (
        <section className="cv-sec">
          <h3>전공 역량</h3>
          <ul className="job-skills">{skills.map((x, i) => <li key={i}><b>{x.name}</b><span>{x.proof}</span></li>)}</ul>
        </section>
      )}

      <section className="cv-sec">
        <h3>과제 · 프로젝트 정리 <small>{list.length}건</small></h3>
        {list.length > 0 ? (
          <ul className="cv-works">
            {list.map((c) => {
              const w = c.work, t = c.trouble, wu = safeLink(w.link);
              return (
                <li key={c.id}>
                  <div className="cv-work-head">
                    <b><span className="tag line">{w.kind}</span> {w.title.trim() || "이름 없음"}</b>
                    <span>{c.note.title} · {semName(c.note.sem)}</span>
                  </div>
                  {w.what.trim() && <p>{w.what.trim()}</p>}
                  <ul className="cv-bullets">
                    {w.role.trim() && <li><b>역할:</b> {w.role.trim()}</li>}
                    {t?.fix.trim() && <li><b>해결:</b> {t.fix.trim()}</li>}
                    {w.result?.trim() && <li><b>결과:</b> {w.result.trim()}</li>}
                    {w.link.trim() && <li><b>링크:</b> {wu ? <a href={wu} target="_blank" rel="noreferrer noopener">{w.link.trim()}</a> : w.link.trim()}</li>}
                  </ul>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hole no-print">아직 기록한 과제·프로젝트가 없어요. <a href="#/term">이번 학기</a>나 <a href="#/">로드맵</a>에서 과목·활동을 눌러 기록하면 여기에 자동으로 정리돼요.</p>
        )}
      </section>

      {doneCourses.length > 0 && (
        <section className="cv-sec">
          <h3>주요 이수 전공 과목</h3>
          <p className="cv-courses">{doneCourses.slice(0, 12).map((i) => `${i.title}${gpa && i.grade ? ` (${i.grade})` : ""}`).join(" · ")}</p>
        </section>
      )}

      {acts.length > 0 && (
        <section className="cv-sec job-acts">
          <h3>비교과 · 대외활동</h3>
          <ul>{acts.map((i) => <li key={i.id}><span>{semName(i.sem)}</span>{i.title}{i.points ? ` (${i.points}pt)` : ""}</li>)}</ul>
        </section>
      )}

      {(map.goals.why?.trim() || map.after.trim()) && (
        <section className="cv-sec">
          <h3>진로 방향 및 계획</h3>
          {map.goals.why?.trim() && <p className="pre">{map.goals.why.trim()}</p>}
          {map.after.trim() && <p className="pre">{map.after.trim()}</p>}
        </section>
      )}

      <p className="sheet-foot">로드맵 및 과목 기록을 바탕으로 자동 정리된 CV입니다.</p>
    </article>
  );
}

/** 대표 과제·프로젝트를 문제-역할-해결-결과 구조로 추출하는 포트폴리오 서식 */
function JobSheet({ map, name, mail, link, gpa, s, skills, picked, totalCases }: P & { mail: string; link: string; skills: Skill[]; picked: Case[]; totalCases: number }) {
  const acts = otherActs(map.items, picked), url = safeLink(link);
  if (!totalCases) {
    return (
      <Empty>
        포트폴리오에 담을 과제·프로젝트 기록이 아직 없어요. <a href="#/term">이번 학기</a>나 <a href="#/">로드맵</a>에서 과목·활동을 눌러 한 일을 적어 두면 여기에서 바로 포트폴리오로 추출할 수 있어요.
      </Empty>
    );
  }
  return (
    <article className="sheet job-sheet">
      <div className="job-top">
        <div><h2>{name.trim() || "진로 포트폴리오"}</h2><p className="job-goal">{map.career.trim() || pairName(map)}</p></div>
        <ul>
          {mail.trim() && <li>{mail.trim()}</li>}
          {link.trim() && <li>{url ? <a href={url} target="_blank" rel="noreferrer noopener">{link.trim()}</a> : link.trim()}</li>}
          <li>한성대학교 {pairName(map)}</li>
          {gpa && s.gpa !== null && <li>평점 {s.gpa.toFixed(2)} / 4.5</li>}
        </ul>
      </div>
      {skills.length > 0 && <ul className="job-skills">{skills.map((x, i) => <li key={i}><b>{x.name}</b><span>{x.proof}</span></li>)}</ul>}
      {picked.length ? picked.map((c) => <CaseSheet key={c.id} c={c} />) : <p className="hole no-print">위에서 포트폴리오에 포함할 과제·프로젝트를 하나 이상 눌러 주세요.</p>}
      {acts.length > 0 && <section className="job-acts"><h3>그 밖의 활동</h3><ul>{acts.map((i) => <li key={i.id}><span>{semName(i.sem)}</span>{i.title}</li>)}</ul></section>}
      <p className="sheet-foot">로드맵 및 과목 기록을 바탕으로 자동 정리된 포트폴리오입니다.</p>
    </article>
  );
}

function CaseSheet({ c }: { c: Case }) {
  const { work: w, trouble: t, note } = c, url = safeLink(w.link);
  const rows: [string, string | undefined][] = [["문제", w.what], ["내 역할", w.role], ["막힌 점", t?.problem], ["해결", t?.fix]];
  return (
    <section className="case">
      <div className="case-top"><h3>{w.title.trim() || "이름 없음"}</h3><span>{note.title}, {semName(note.sem)}</span></div>
      <dl>
        {rows.filter(([, v]) => v?.trim()).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="pre">{v!.trim()}</dd></div>)}
        {w.result?.trim() && <div className="case-result"><dt>결과</dt><dd className="pre">{w.result.trim()}</dd></div>}
        {t?.learned.trim() && <div><dt>배운 점</dt><dd className="pre">{t.learned.trim()}</dd></div>}
      </dl>
      {w.link.trim() && <p className="case-link">{url ? <a href={url} target="_blank" rel="noreferrer noopener">{w.link.trim()}</a> : w.link.trim()}</p>}
    </section>
  );
}

export function Plan(p: P & { now: string }) {
  const { map, gpa, s, now } = p;
  const todo = check(ix, map, now, s).filter((c) => c.level !== "info" || c.text.includes("비교과")).slice(0, 5);
  return (
    <article className="sheet land">
      <Head {...p} />
      <table className="sheet-grid">
        <thead><tr><th />{SEMS.map((x) => <th key={x}>{x[0]}학년 {x[2]}학기<small>{s.sems[x].credits}학점 · {s.sems[x].points}pt</small></th>)}</tr></thead>
        <tbody>
          {ROWS.map(([k, n]) => (
            <tr key={k}>
              <th>{k === "external" ? ABOUT[k] : n}</th>
              {SEMS.map((x) => (
                <td key={x}>
                  {map.items.filter((i) => rowOf(i.kind) === k && i.sem === x).map((i) => (
                    <p key={i.id} className={i.done ? "d" : ""}>
                      {i.done ? "✓ " : ""}{i.title}
                      {gpa && i.grade ? ` ${i.grade}` : i.points ? ` ${i.points}pt` : i.kind === "system" && i.credits ? ` ${i.credits}학점` : ""}
                    </p>
                  ))}
                </td>
              ))}
            </tr>
          ))}
          <tr><th>졸업 후 5년</th><td colSpan={8} className="pre">{map.after || "작성 전"}</td></tr>
        </tbody>
      </table>
      {(map.goals.why || map.goals.ask || todo.length > 0) && (
        <div className="sheet-notes">
          {map.goals.why && <section><h3>고른 이유</h3><p className="pre">{map.goals.why}</p></section>}
          {todo.length > 0 && <section><h3>아직 부족한 점</h3><ul>{todo.map((c) => <li key={c.text}>{c.text}</li>)}</ul></section>}
          {map.goals.ask && <section><h3>상담 질문</h3><p className="pre">{map.goals.ask}</p></section>}
        </div>
      )}
      <p className="sheet-foot">✓ 이수·완료, 표시가 없으면 계획. 학생이 직접 작성한 자료이며 학교의 졸업 판정이 아닙니다.</p>
    </article>
  );
}
