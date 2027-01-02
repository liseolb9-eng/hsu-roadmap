import { useMemo, useState } from "react";
import { GRADES, nextOpen, rules, summarize, trunc2 } from "../shared/plan.ts";
import { SEMS, semName } from "../shared/types.ts";
import { activities, current, ix, moveItems, patchItem, patchMap, setItems, setNow, toast, track, trackName, useStore } from "./store.ts";
import { Grade } from "./Board.tsx";
import { CreditBar } from "./CreditBar.tsx";
import { NextTerm } from "./NextTerm.tsx";
import { NoteButton } from "./Notes.tsx";
import { Empty, SemSelect, go } from "./ui.tsx";

const norm = (s: string) => s.replace(/\s*\(.*\)$/, "").replace(/\s/g, "");
export function Term() {
  const st = useStore(), map = current(st)!;
  const s = useMemo(() => summarize(ix, map), [st.record, map.items, map.track1, map.track2]);
  const now = st.now, here = map.items.filter((i) => i.sem === now), courses = here.filter((i) => i.kind === "course"), acts = here.filter((i) => i.kind !== "course");
  const c = s.sems[now], next = SEMS[SEMS.indexOf(now) + 1];
  const [goal, setGoal] = useState("4.0");
  const left = Math.max(0, rules.total - s.gradedCredits);
  const need = s.gpa === null || !left ? null : (Number(goal) * (s.gradedCredits + left) - s.gpa * s.gradedCredits) / left;
  const close = () => {
    setItems(map.items.map((i) => (i.sem === now && !i.open ? { ...i, done: true } : i)));
    track("학기 마치기");
    if (next) setNow(next);
    toast(next ? `${semName(now)}를 마치고 ${semName(next)}로 넘어왔어요.` : "모든 학기를 마쳤어요. 졸업을 축하해요!");
  };
  const did = (l: typeof here) => l.filter((i) => i.done).length;
  const talent = (["창의", "포용", "글로벌"] as const).map((area) => {
    const names = new Set(activities.extras.filter((e) => e.area === area).map((e) => norm(e.name)));
    const mine = map.items.filter((i) => i.kind === "extra" && names.has(norm(i.title)));
    const d = mine.filter((i) => i.done);
    return { area, pt: d.reduce((a, i) => a + (i.points ?? 0), 0), n: new Set(d.map((i) => i.title)).size, plan: mine.length - d.length };
  });
  return (
    <div className="page term">
      <div className="page-head"><div><h1>이번 학기</h1><p className="muted">{map.title} 기준</p></div><label className="inline">지금 학기 <SemSelect label="지금 학기" value={now} onChange={setNow} /></label></div>
      <CreditBar s={s} names={{ t1: trackName(map.track1), t2: trackName(map.track2) }} />
      {map.items.length > 0 && <p className="progress">로드맵 {map.items.length}개 중 {did(map.items)}개 완료 ({Math.round((did(map.items) / map.items.length) * 100)}%){here.length > 0 && <span className="muted"> · 이번 학기 {here.length}개 중 {did(here)}개</span>}</p>}
      <NextTerm key={map.id + now} map={map} now={now} />
      <div className="cols">
        <section>
          <h2>듣는 과목 <small>{c.credits}/{rules.creditsPerSem}학점</small></h2>
          {courses.length ? <div className="fit"><table className="plain courses"><thead><tr><th>과목</th><th>학점</th><th>성적</th><th>배운 것</th><th><span className="sr">옮기기</span></th></tr></thead><tbody>{courses.map((i) => {
            const to = nextOpen(ix, i.code, now);
            return <tr key={i.id}><td>{i.title}</td><td>{i.credits}<span className="unit">학점</span></td><td>{i.open ? <button className="link" onClick={() => go("")}>로드맵에서 고르기</button> : <Grade i={i} />}</td><td>{!i.open && <NoteButton i={i} />}</td>
              <td>{!i.done && to && <button className="link" onClick={() => moveItems([{ id: i.id, sem: to }], `${i.title}: ${semName(to)}로 보냈어요.`)}>{to}로 미루기</button>}</td></tr>;
          })}</tbody></table></div> : <Empty>이번 학기에 담은 과목이 없어요. <a href="#/">로드맵에서 담기</a></Empty>}
          {courses.some((i) => !i.open) && <p className="muted small">과제, 막혔던 점, 시험, 공부 방법을 적어 두면 <a href="#/portfolio?form=notes">면접 노트</a>에 모여요. 지난 학기 과목도 거기에서 적을 수 있어요.</p>}
          <h2>활동 <small>비교과 {c.points}/{rules.pointsPerSem}pt</small></h2>
          {acts.length ? <ul className="todo">{acts.map((i) => <li key={i.id}><label className="pick"><input type="checkbox" checked={!!i.done} onChange={(e) => patchItem(i.id, { done: e.target.checked })} />{i.title}</label>{i.kind === "extra" && <span className="pt-edit"><input type="number" aria-label={`${i.title} 포인트`} min={0} max={300} value={i.points ?? ""} onChange={(e) => patchItem(i.id, { points: Number(e.target.value) || undefined })} />pt</span>}</li>)}</ul> : <Empty>담은 활동이 없어요. 800pt를 8학기로 나누면 한 학기에 100pt예요. <a href="#/">로드맵에서 담기</a></Empty>}
        </section>
        <section>
          <h2>이번 학기 목표</h2>
          <textarea rows={3} aria-label="이번 학기 목표" maxLength={200} value={map.goals[now] ?? ""} onChange={(e) => patchMap({ goals: { ...map.goals, [now]: e.target.value } })} placeholder="예: 자료구조 A 이상, SQLD 접수하기" />
          <h2>목표 평점 계산</h2>
          {s.gpa === null ? <p className="muted">성적을 하나 이상 넣으면 졸업까지 필요한 평균을 계산해요.</p> : <p className="calc">졸업 평점 <select aria-label="목표 평점" value={goal} onChange={(e) => setGoal(e.target.value)}>{["3.0", "3.3", "3.5", "3.7", "4.0", "4.2"].map((g) => <option key={g}>{g}</option>)}</select> 이상이 되려면 남은 {left}학점에서 {need !== null && need > GRADES["A+"] ? <b>4.5를 모두 받아도 닿기 어려워요. 재수강을 함께 생각해 보세요.</b> : <>평균 <b>{Math.max(0, Math.ceil((need ?? 0) * 100) / 100).toFixed(2)}</b>이 필요해요.</>} <span className="muted">지금 평점 {trunc2(s.gpa).toFixed(2)}, 성적이 들어간 학점 {s.gradedCredits}</span></p>}
          <h2>한성인재인증</h2>
          <table className="plain"><thead><tr><th>영역</th><th>완료 포인트</th><th>프로그램</th><th>계획</th></tr></thead><tbody>{talent.map((t) => <tr key={t.area}><td>{t.area}</td><td>{t.pt}/250pt</td><td>{t.n}/2개</td><td>{t.plan}개</td></tr>)}</tbody></table>
          <p className="muted small">비교과 조건만 계산해요. 영역별 교양 3학점과 캡스톤디자인 수강 조건은 <a href={activities.source} target="_blank" rel="noreferrer">학교 안내</a>에서 확인하세요.</p>
          <div className="finish"><p>성적이 나왔다면 이번 학기 항목을 모두 이수로 표시하고 다음 학기로 넘어가세요.</p><button className="btn main" disabled={!here.some((i) => !i.done && !i.open)} onClick={close}>{semName(now)} 마치기</button></div>
        </section>
      </div>
    </div>
  );
}
