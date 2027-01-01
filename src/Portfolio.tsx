import { useMemo, useState, type ReactNode } from "react";
import { check, rules, summarize } from "../shared/plan.ts";
import { SEMS, type Item } from "../shared/types.ts";
import { ix, pairName, patchMap, track, trackName, useStore, view } from "./store.ts";
import { ROWS } from "./Board.tsx";
import { CreditBar } from "./CreditBar.tsx";
import { Interview } from "./Notes.tsx";
import { Empty, go, useRoute } from "./ui.tsx";

const NAME = "roadmap.name";
const FORMS = [["plan", "로드맵 + 이수내역"], ["story", "한 장 포트폴리오"], ["notes", "면접 노트"]] as const;
export function Portfolio() {
  const st = useStore(), [, q] = useRoute(), want = q.get("form");
  const form = !st.maps.length || want === "notes" ? "notes" : want === "story" ? "story" : "plan";
  const tabs = <div className="chips" role="group" aria-label="서식">{FORMS.filter(([k]) => k === "notes" || st.maps.length).map(([k, n]) => <button key={k} aria-pressed={form === k} onClick={() => go(`portfolio?form=${k}`)}>{n}</button>)}</div>;
  return form === "notes" ? <div className="page port"><div className="page-head no-print"><h1>포트폴리오</h1></div><div className="no-print">{tabs}</div><Interview /></div> : <Papers form={form} tabs={tabs} />;
}
function Papers({ form, tabs }: { form: "plan" | "story"; tabs: ReactNode }) {
  const st = useStore();
  const [id, setId] = useState((st.maps.find((m) => m.rep) ?? st.maps[0]).id);
  const [name, setName] = useState(() => localStorage.getItem(NAME) ?? ""), [gpa, setGpa] = useState(true), [intro, setIntro] = useState("");
  const map = useMemo(() => view(st, st.maps.find((m) => m.id === id) ?? st.maps[0]), [st.maps, st.record, id]);
  const s = useMemo(() => summarize(ix, map), [map]);
  return (
    <div className="page port">
      <div className="no-print">
        <div className="page-head"><h1>포트폴리오</h1><button className="btn main" onClick={() => { track("포트폴리오 저장"); window.print(); }}>인쇄하거나 PDF로 저장</button></div>
        <div className="port-opts">
          {tabs}
          <label className="inline">로드맵 <select value={map.id} onChange={(e) => setId(e.target.value)}>{st.maps.map((m) => <option key={m.id} value={m.id}>{m.title}{m.rep ? " (대표)" : ""}</option>)}</select></label>
          <label className="inline">이름 <input value={name} maxLength={20} placeholder="이 기기에만 저장돼요" onChange={(e) => { setName(e.target.value); localStorage.setItem(NAME, e.target.value); }} /></label>
          <label className="pick"><input type="checkbox" checked={gpa} onChange={(e) => setGpa(e.target.checked)} />성적 넣기</label>
        </div>
        <div className="port-text">
          <label className="field">이 진로와 트랙을 고른 이유<textarea rows={3} maxLength={500} value={map.goals.why ?? ""} onChange={(e) => patchMap({ goals: { ...map.goals, why: e.target.value } }, map.id)} placeholder="예: 물류 회사에서 일하며 재고 예측에 관심이 생겨 산업공학과 데이터를 함께 골랐어요." /></label>
          {form === "plan" && <label className="field">상담에서 묻고 싶은 것<textarea rows={3} maxLength={500} value={map.goals.ask ?? ""} onChange={(e) => patchMap({ goals: { ...map.goals, ask: e.target.value } }, map.id)} placeholder="예: 3학년 2학기에 인턴을 가면 전공필수는 언제 듣는 게 좋을까요?" /></label>}
        </div>
        {form === "story" && <label className="field">한 줄 소개<input value={intro} maxLength={80} onChange={(e) => setIntro(e.target.value)} placeholder="예: 데이터로 물류 문제를 푸는 산업공학도" /></label>}
      </div>
      <style>{`@media print{@page{size:A4 ${form === "plan" ? "landscape" : "portrait"};margin:${form === "plan" ? 9 : 13}mm}}`}</style>
      <div className="sheet-wrap">{form === "plan" ? <Plan map={map} name={name} gpa={gpa} s={s} now={st.now} /> : <Story map={map} name={name} gpa={gpa} intro={intro} s={s} />}</div>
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
function Story(p: P & { intro: string }) {
  const { map, gpa, s, intro } = p;
  const done = map.items.filter((i) => i.done);
  const courses = done.filter((i) => i.kind === "course"), acts = done.filter((i) => i.kind !== "course");
  // 모듈이 있는 트랙은 모듈별로, 없는 트랙은 트랙별로 이수 학점을 묶는다
  const groups = new Map<string, number>();
  const put = (k: string, i: Item) => groups.set(k, (groups.get(k) ?? 0) + i.credits);
  for (const i of courses) {
    const z = s.zoneOf.get(i.id)?.zone;
    if (z === "gen") put("교양", i);
    else if (z === "t1" || z === "t2") { const t = ix.tracks.get(z === "t1" ? map.track1 : map.track2)!; put(t.modules.find((m) => i.code && m.courses.includes(i.code))?.name ?? t.name.replace(/트랙$/, " 전공"), i); }
    else put("자유선택", i);
  }
  const bars = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 8), max = Math.max(1, ...bars.map((b) => b[1]));
  const best = courses.filter((i) => ["A+", "A0"].includes(i.grade ?? "") && s.zoneOf.get(i.id)?.zone !== "gen").slice(0, 6);
  if (!done.length) return <Empty>이수하거나 완료한 항목이 있어야 포트폴리오를 만들 수 있어요. 로드맵에서 체크하거나 성적을 붙여 넣어 주세요.</Empty>;
  return (
    <article className="sheet port-sheet"><Head {...p} />{intro && <p className="intro">{intro}</p>}
      {map.goals.why && <section><h3>이 길을 고른 이유</h3><p className="pre">{map.goals.why}</p></section>}
      <CreditBar s={s} names={{ t1: trackName(map.track1), t2: trackName(map.track2) }} />
      <div className="story-cols"><section><h3>배운 분야</h3><table className="hbars"><tbody>{bars.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td><i style={{ width: `${(v / max) * 100}%` }} /></td><td className="n">{v}학점</td></tr>)}</tbody></table></section>
        <section><h3>{gpa && best.length ? "잘한 전공 과목" : "주요 전공 과목"}</h3><ul>{(gpa && best.length ? best : courses.filter((i) => ["t1", "t2"].includes(s.zoneOf.get(i.id)?.zone ?? "")).slice(0, 6)).map((i) => <li key={i.id}>{i.title}{gpa && i.grade ? <b>{i.grade}</b> : null}</li>)}</ul></section></div>
      <h3>활동 기록</h3>{acts.length ? <ol className="line">{SEMS.filter((x) => acts.some((i) => i.sem === x)).map((x) => <li key={x}><b>{x[0]}학년 {x[2]}학기</b><span>{acts.filter((i) => i.sem === x).map((i) => i.title + (i.points ? ` (${i.points}pt)` : "")).join(", ")}</span></li>)}</ol> : <p>완료한 활동이 아직 없어요.</p>}
      {map.after && <><h3>졸업 후 계획</h3><p className="pre">{map.after}</p></>}
      <p className="sheet-foot">학생이 직접 작성한 자료입니다.</p></article>
  );
}
