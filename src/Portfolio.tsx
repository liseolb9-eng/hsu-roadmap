import { useMemo, useState, type ReactNode } from "react";
import { check, rules, summarize } from "../shared/plan.ts";
import { MAX_CASES, MAX_SKILLS, SKILL, cases, missing, otherActs, parseSkills, pickedCases, ranked, saveCases, saveSkills, skillIdeas, unsure, type Case, type Skill } from "../shared/portfolio.ts";
import { LIMIT, safeLink } from "../shared/note.ts";
import { SEMS, semName } from "../shared/types.ts";
import { ix, pairName, patchMap, patchNote, track, useStore, view } from "./store.ts";
import { ROWS } from "./Board.tsx";
import { Interview } from "./Notes.tsx";
import { go, useRoute } from "./ui.tsx";

const NAME = "roadmap.name", MAIL = "roadmap.mail", LINK = "roadmap.link";
const FORMS = [["job", "취업용 포트폴리오"], ["notes", "면접 노트"], ["plan", "상담용 로드맵"]] as const;
/** 이름과 연락처는 서버로 보내지 않고 이 기기에만 둔다 */
function useLocal(key: string) { const [v, set] = useState(() => localStorage.getItem(key) ?? ""); return [v, (x: string) => { set(x); localStorage.setItem(key, x); }] as const; }
export function Portfolio() {
  const st = useStore(), [, q] = useRoute(), want = q.get("form");
  const form = !st.maps.length || want === "notes" ? "notes" : want === "plan" ? "plan" : "job";
  const tabs = <div className="chips" role="group" aria-label="서식">{FORMS.filter(([k]) => k === "notes" || st.maps.length).map(([k, n]) => <button key={k} aria-pressed={form === k} onClick={() => go(`portfolio?form=${k}`)}>{n}</button>)}</div>;
  return form === "notes" ? <div className="page port"><div className="page-head no-print"><h1>포트폴리오</h1></div><div className="no-print">{tabs}</div><Interview /></div> : <Papers form={form} tabs={tabs} />;
}
function Papers({ form, tabs }: { form: "plan" | "job"; tabs: ReactNode }) {
  const st = useStore();
  const [id, setId] = useState((st.maps.find((m) => m.rep) ?? st.maps[0]).id);
  const [name, setName] = useLocal(NAME), [gpa, setGpa] = useState(true);
  const map = useMemo(() => view(st, st.maps.find((m) => m.id === id) ?? st.maps[0]), [st.maps, st.record, id]);
  const s = useMemo(() => summarize(ix, map), [map]);
  const goal = (k: string, v: string) => patchMap({ goals: { ...map.goals, [k]: v } }, map.id);
  return (
    <div className="page port">
      <div className="no-print">
        <div className="page-head"><h1>포트폴리오</h1><button className="btn main" onClick={() => { track("포트폴리오 저장"); window.print(); }}>인쇄하거나 PDF로 저장</button></div>
        <div className="port-opts">
          {tabs}
          {st.maps.length > 1 && <label className="inline">로드맵 <select value={map.id} onChange={(e) => setId(e.target.value)}>{st.maps.map((m) => <option key={m.id} value={m.id}>{m.title}{m.rep ? " (대표)" : ""}</option>)}</select></label>}
          {form === "plan" && <label className="inline">이름 <input value={name} maxLength={20} placeholder="이 기기에만 저장돼요" onChange={(e) => setName(e.target.value)} /></label>}
          <label className="pick"><input type="checkbox" checked={gpa} onChange={(e) => setGpa(e.target.checked)} />{form === "plan" ? "성적 넣기" : "평점 넣기"}</label>
        </div>
        {form === "plan" && <div className="port-text">
          <label className="field">이 진로와 트랙을 고른 이유<textarea rows={3} maxLength={500} value={map.goals.why ?? ""} onChange={(e) => goal("why", e.target.value)} placeholder="예: 물류 회사에서 일하며 재고 예측에 관심이 생겨 산업공학과 데이터를 함께 골랐어요." /></label>
          <label className="field">상담에서 묻고 싶은 것<textarea rows={3} maxLength={500} value={map.goals.ask ?? ""} onChange={(e) => goal("ask", e.target.value)} placeholder="예: 3학년 2학기에 인턴을 가면 전공필수는 언제 듣는 게 좋을까요?" /></label>
        </div>}
      </div>
      <style>{`@media print{@page{size:A4 ${form === "plan" ? "landscape" : "portrait"};margin:${form === "plan" ? 9 : 14}mm}}`}</style>
      {form === "plan" ? <div className="sheet-wrap"><Plan map={map} name={name} gpa={gpa} s={s} now={st.now} /></div> : <Job map={map} name={name} setName={setName} gpa={gpa} s={s} goal={goal} />}
    </div>
  );
}
type P = { map: ReturnType<typeof view>; name: string; gpa: boolean; s: ReturnType<typeof summarize> };
const Head = ({ map, name, gpa, s }: P) => (
  <header><h2>{name ? `${name}의 진로로드맵` : "진로로드맵"}</h2><dl><div><dt>희망 진로</dt><dd>{map.career || "탐색 중"}</dd></div><div><dt>트랙</dt><dd>{pairName(map)}</dd></div><div><dt>이수</dt><dd>{s.total.done}/{rules.total}학점, 비교과 {s.points.done}/{rules.points}pt</dd></div>{gpa && s.gpa !== null && <div><dt>평점</dt><dd>{s.gpa.toFixed(2)} / 4.5</dd></div>}</dl></header>
);
function Plan(p: P & { now: string }) {
  const { map, gpa, s, now } = p;
  const todo = check(ix, map, now, s).filter((c) => c.level !== "info" || c.text.includes("비교과")).slice(0, 5);
  return (
    <article className="sheet land"><Head {...p} />
      <table className="sheet-grid"><thead><tr><th />{SEMS.map((x) => <th key={x}>{x[0]}학년 {x[2]}학기<small>{s.sems[x].credits}학점 · {s.sems[x].points}pt</small></th>)}</tr></thead>
        <tbody>{ROWS.map(([k, n]) => <tr key={k}><th>{n}</th>{SEMS.map((x) => <td key={x}>{map.items.filter((i) => i.kind === k && i.sem === x).map((i) => <p key={i.id} className={i.done ? "d" : ""}>{i.done ? "✓ " : ""}{i.title}{gpa && i.grade ? ` ${i.grade}` : i.points ? ` ${i.points}pt` : i.kind === "system" && i.credits ? ` ${i.credits}학점` : ""}</p>)}</td>)}</tr>)}
          <tr><th>졸업 후 5년</th><td colSpan={8} className="pre">{map.after || "작성 전"}</td></tr></tbody></table>
      {(map.goals.why || map.goals.ask || todo.length > 0) && <div className="sheet-notes">
        {map.goals.why && <section><h3>고른 이유</h3><p className="pre">{map.goals.why}</p></section>}
        {todo.length > 0 && <section><h3>아직 부족한 점</h3><ul>{todo.map((c) => <li key={c.text}>{c.text}</li>)}</ul></section>}
        {map.goals.ask && <section><h3>상담 질문</h3><p className="pre">{map.goals.ask}</p></section>}</div>}
      <p className="sheet-foot">✓ 이수·완료, 표시가 없으면 계획. 학생이 직접 작성한 자료이며 학교의 졸업 판정이 아닙니다.</p>
    </article>
  );
}

const ASK = { what: ["문제와 만든 것", "works"], role: ["내 역할", "works"], fix: ["해결 과정", "troubles"], result: ["결과", "works"] } as const;
/** 취업용 포트폴리오. 왼쪽에서 고르고 채우면 오른쪽 종이에 바로 나온다 */
function Job({ map, name, setName, gpa, s, goal }: P & { setName: (v: string) => void; goal: (k: string, v: string) => void }) {
  const st = useStore(), [mail, setMail] = useLocal(MAIL), [link, setLink] = useLocal(LINK);
  const all = useMemo(() => cases(st.notes), [st.notes]), ideas = useMemo(() => skillIdeas(ix, map), [map]);
  const picked = pickedCases(all, map.goals.cases), auto = !map.goals.skills, skills = auto ? ideas.slice(0, MAX_SKILLS) : parseSkills(map.goals.skills);
  const raw = auto ? skills : map.goals.skills.split("\n").map((l) => { const [n = "", p = ""] = l.split("\t"); return { name: n, proof: p }; });
  const rows: Skill[] = Array.from({ length: MAX_SKILLS }, (_, i) => raw[i] ?? { name: "", proof: "" });
  const setSkill = (i: number, p: Partial<Skill>) => goal("skills", saveSkills(rows.map((x, k) => (k === i ? { ...x, ...p } : x))));
  const free = rows.findIndex((x) => !x.name && !x.proof), more = ideas.filter((x) => !rows.some((r) => r.name === x.name));
  const toggle = (c: Case) => { const ids = picked.map((x) => x.id); goal("cases", saveCases(ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id])); };
  const list = useMemo(() => ranked(all).map((c) => c.id).join(), [map.id, all.length]), shown = list.split(",").map((x) => all.find((c) => c.id === x)).filter((c): c is Case => !!c);
  return (
    <div className="job">
      <div className="job-edit no-print">
        <section><h2>소개</h2>
          <label className="field">한 줄 소개<input value={map.goals.intro ?? ""} maxLength={80} onChange={(e) => goal("intro", e.target.value)} placeholder="예: 데이터로 물류 문제를 푸는 산업공학도" /></label>
          <label className="field">희망 직무<input value={map.career} maxLength={60} onChange={(e) => patchMap({ career: e.target.value }, map.id)} placeholder="예: 데이터 분석가" /></label>
          <div className="two"><label className="field">이름<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label><label className="field">이메일<input value={mail} maxLength={80} inputMode="email" onChange={(e) => setMail(e.target.value)} /></label></div>
          <label className="field">링크<input value={link} maxLength={LIMIT.link} inputMode="url" onChange={(e) => setLink(e.target.value)} placeholder="GitHub, 블로그, 작품집 주소" /></label>
          <p className="muted small">이름, 이메일, 링크는 이 기기에만 저장돼요.</p>
        </section>
        <section><h2>대표 경험 <small>{picked.length}/{MAX_CASES}</small></h2>
          {!all.length ? <div className="job-none"><p>과목이나 활동에 적어 둔 기록이 있어야 골라 넣을 수 있어요. 프로젝트 하나부터 적어 보세요.</p><a className="btn" href="#/portfolio?form=notes">기록할 과목 고르기</a><p className="muted small">공모전과 비교과는 로드맵에서 활동을 눌러 적어요.</p></div> : <>
            <p className="muted small">희망 직무와 가장 가까운 것으로 두세 개만 고르세요.</p>
            <ul className="case-list">{shown.map((c) => { const on = picked.some((x) => x.id === c.id), gaps = missing(c).filter((k) => k !== "result"); return (
              <li key={c.id} className={on ? "on" : ""}>
                <label className="pick"><input type="checkbox" checked={on} disabled={!on && picked.length >= MAX_CASES} onChange={() => toggle(c)} /><span><b>{c.work.title.trim() || "이름 없음"}</b><small>{c.note.title}, {semName(c.note.sem)}</small></span></label>
                {on && <div className="case-fill">
                  <label className="field">결과<textarea rows={2} maxLength={LIMIT.result} value={c.work.result ?? ""} onChange={(e) => patchNote(c.note, { works: c.note.works.map((w) => (w.id === c.work.id ? { ...w, result: e.target.value } : w)) })} placeholder="숫자로 적을 수 있나요? 예: 8초에서 0.3초로 줄였다" /></label>
                  {gaps.length > 0 && <p className="small">비어 있어요: {gaps.map((k) => <a key={k} href={`#/term/note?k=${encodeURIComponent(c.note.key)}&s=${ASK[k][1]}`}>{ASK[k][0]} 적기</a>)}</p>}
                  {unsure(c) && <p className="small muted">이 과목은 프로젝트가 여러 개라 막혔던 점을 자동으로 잇지 못했어요. 필요하면 ‘내 역할’에 함께 적어 주세요.</p>}
                </div>}
              </li>); })}</ul></>}
        </section>
        <section><h2>핵심 역량</h2>
          <p className="muted small">{ideas.length ? "이수한 전공 과목을 묶어 먼저 채웠어요. 공고에 나온 말로 고쳐 쓰면 더 좋아요." : "이수한 전공 과목이 두 개 이상 모이면 자동으로 제안해요. 지금은 직접 적을 수 있어요."}</p>
          {rows.map((x, i) => <div key={i} className="skill-row"><input aria-label={`역량 ${i + 1}`} value={x.name} maxLength={SKILL.name} onChange={(e) => setSkill(i, { name: e.target.value })} placeholder="예: 데이터 분석" /><input aria-label={`역량 ${i + 1}의 근거`} value={x.proof} maxLength={SKILL.proof} onChange={(e) => setSkill(i, { proof: e.target.value })} placeholder="근거가 되는 과목, 활동, 자격증" /></div>)}
          {free >= 0 && more.length > 0 && <div className="chips" role="group" aria-label="역량 제안">{more.slice(0, 4).map((x) => <button key={x.name} onClick={() => setSkill(free, x)}>{x.name}</button>)}</div>}
        </section>
      </div>
      <div className="sheet-wrap"><JobSheet map={map} name={name} mail={mail} link={link} gpa={gpa} s={s} skills={skills} picked={picked} /></div>
    </div>
  );
}
function JobSheet({ map, name, mail, link, gpa, s, skills, picked }: P & { mail: string; link: string; skills: Skill[]; picked: Case[] }) {
  const acts = otherActs(map.items, picked), url = safeLink(link), intro = map.goals.intro?.trim();
  const Hole = ({ children }: { children: ReactNode }) => <p className="hole no-print">{children}</p>;
  return (
    <article className="sheet job-sheet">
      <div className="job-top">
        <div><h2>{name.trim() || "이름"}</h2><p className="job-goal">{map.career.trim() || "희망 직무"}</p></div>
        <ul>{mail.trim() && <li>{mail.trim()}</li>}{link.trim() && <li>{url ? <a href={url} target="_blank" rel="noreferrer noopener">{link.trim()}</a> : link.trim()}</li>}<li>한성대학교 {pairName(map)}</li>{gpa && s.gpa !== null && <li>평점 {s.gpa.toFixed(2)} / 4.5</li>}</ul>
      </div>
      {intro ? <p className="job-intro">{intro}</p> : <Hole>한 줄 소개를 적으면 여기에 나와요.</Hole>}
      {skills.length > 0 && <ul className="job-skills">{skills.map((x, i) => <li key={i}><b>{x.name}</b><span>{x.proof}</span></li>)}</ul>}
      {picked.length ? picked.map((c) => <CaseSheet key={c.id} c={c} />) : <Hole>대표 경험을 고르면 문제, 역할, 해결, 결과 순서로 나와요.</Hole>}
      {acts.length > 0 && <section className="job-acts"><h3>그 밖의 활동</h3><ul>{acts.map((i) => <li key={i.id}><span>{semName(i.sem)}</span>{i.title}</li>)}</ul></section>}
    </article>
  );
}
function CaseSheet({ c }: { c: Case }) {
  const { work: w, trouble: t, note } = c, url = safeLink(w.link);
  const rows: [string, string | undefined][] = [["문제", w.what], ["내 역할", w.role], ["막힌 점", t?.problem], ["해결", t?.fix]];
  return (
    <section className="case"><div className="case-top"><h3>{w.title.trim() || "이름 없음"}</h3><span>{note.title}, {semName(note.sem)}</span></div>
      <dl>{rows.filter(([, v]) => v?.trim()).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="pre">{v!.trim()}</dd></div>)}
        {w.result?.trim() && <div className="case-result"><dt>결과</dt><dd className="pre">{w.result.trim()}</dd></div>}
        {t?.learned.trim() && <div><dt>배운 점</dt><dd className="pre">{t.learned.trim()}</dd></div>}</dl>
      {w.link.trim() && <p className="case-link">{url ? <a href={url} target="_blank" rel="noreferrer noopener">{w.link.trim()}</a> : w.link.trim()}</p>}
    </section>
  );
}
