import { useMemo, useState } from "react";
import { optimize, type Goal } from "../shared/optimize.ts";
import { rules } from "../shared/plan.ts";
import { guard, verify, type Rule } from "../shared/verify.ts";
import { SEMS, semName } from "../shared/types.ts";
import { ix, setItems, track, type SavedMap } from "./store.ts";
import { Modal } from "./ui.tsx";

export function Rules({ list }: { list: Rule[] }) {
  const rows = (st: Rule["status"]) => list.filter((r) => r.status === st).map((r) => (
    <li key={r.id}><b>{r.name}</b><span>{r.detail}</span>{r.source?.[1] && <a href={r.source[1]} target="_blank" rel="noreferrer">{r.source[0]}</a>}</li>));
  const bad = rows("fail"), ask = rows("ask"), good = rows("pass");
  return (
    <div className="rules">
      {bad.length > 0 && <><h3 className="bad">맞지 않는 것 {bad.length}개</h3><ul>{bad}</ul></>}
      {ask.length > 0 && <><h3>직접 확인할 것 {ask.length}개</h3><ul>{ask}</ul></>}
      {good.length > 0 && <><h3 className="good">자동 검사 통과 {good.length}개</h3><ul>{good}</ul></>}
    </div>
  );
}
/** 한 줄 요약을 누르면 검사 항목과 규정 출처가 펼쳐진다 */
export function RulesBox({ list }: { list: Rule[] }) {
  const n = (st: Rule["status"]) => list.filter((r) => r.status === st).length;
  return <details className={"rules-box" + (n("fail") ? " has-bad" : "")}><summary>자동 검사 {n("pass")}개 통과{n("fail") > 0 && ` · 맞지 않는 것 ${n("fail")}개`}{n("ask") > 0 && ` · 직접 확인할 것 ${n("ask")}개`}</summary><Rules list={list} /></details>;
}
export function Verify({ map, onClose }: { map: SavedMap; onClose: () => void }) {
  return (
    <Modal title="검사 결과와 근거" onClose={onClose} wide>
      <p>화면의 ‘확인할 것’과 따로, 학교 교육과정과 학사 규정만 보고 처음부터 다시 계산한 결과예요. 앱이 확인할 수 없는 것은 통과로 표시하지 않아요.</p>
      <Rules list={verify(ix.catalog, map)} />
    </Modal>
  );
}

const GOALS: [Goal, string, string][] = [
  ["keep", "지금 계획을 되도록 그대로", "조건에 맞지 않는 과목만 옮겨요. 수강신청에 실패했거나 바쁜 학기가 생겼을 때 맞아요."],
  ["balance", "학기마다 고르게", "학점이 한 학기에 몰리지 않게 나눠요."],
  ["early", "4학년을 여유 있게", "들을 수 있는 과목을 앞당겨 취업 준비와 실습 시간을 만들어요."],
];
export function Optimize({ map, now, onClose }: { map: SavedMap; now: string; onClose: () => void }) {
  const [goal, setGoal] = useState<Goal>("keep"), [caps, setCaps] = useState<Record<string, number>>({}), [hold, setHold] = useState(false);
  const sems = SEMS.slice(SEMS.indexOf(now));
  const { o, g } = useMemo(() => {
    const limit = Object.fromEntries(Object.entries(caps).filter(([s, c]) => c < rules.creditsPerSem && !(hold && s === now)));
    const pins = hold ? map.items.filter((i) => i.sem === now).map((i) => i.id) : [];
    const o = optimize(ix, map, now, { goal, caps: limit, pins });
    return { o, g: guard(ix.catalog, map, { ...map, items: o.items }, { caps: limit, sameCourses: true }) };
  }, [map.items, map.track1, map.track2, now, goal, caps, hold]);
  const usable = o.ok && g.ok, gap = o.bound > 0 ? ((o.cost - o.bound) / o.bound) * 100 : 0;
  const apply = () => { setItems(o.items, `${o.moved.length}개 항목의 학기를 옮겼어요.`); track("계획 최적화"); onClose(); };
  return (
    <Modal title="학기 배치 최적화" onClose={onClose} wide>
      <p>담은 과목은 그대로 두고 어느 학기에 들을지만 다시 정해요. 이수한 과목은 옮기지 않아요.</p>
      <fieldset className="paths"><legend>무엇이 가장 중요한가요?</legend>
        {GOALS.map(([k, n, d]) => <label key={k} className="pick goal"><input type="radio" name="goal" checked={goal === k} onChange={() => setGoal(k)} /><span><b>{n}</b><small>{d}</small></span></label>)}
      </fieldset>
      <fieldset className="paths"><legend>적게 듣고 싶은 학기가 있나요?</legend>
        <div className="caps">{sems.map((s) => <label key={s}>{semName(s)}<select value={caps[s] ?? rules.creditsPerSem} disabled={hold && s === now} onChange={(e) => setCaps({ ...caps, [s]: Number(e.target.value) })}>{[18, 15, 12, 9, 6, 3].map((c) => <option key={c} value={c}>{c === 18 ? "18학점까지" : `${c}학점까지`}</option>)}</select></label>)}</div>
        <label className="pick"><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />이번 학기 과목은 옮기지 않기</label>
      </fieldset>
      <section aria-live="polite" className="opt-out">
        {!o.ok ? <p className="note">{o.reason}</p> : !g.ok ? <p className="note">자동 검사를 통과하지 못해 결과를 쓰지 않았어요: {g.blocked.join(", ")}. 지금 계획은 바뀌지 않아요.</p> : <>
          <div className="scroll"><table className="plain opt"><thead><tr><th>학점</th>{sems.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead><tbody>
            <tr><th scope="row">지금</th>{sems.map((s) => <td key={s}>{o.before[s]}</td>)}</tr>
            <tr><th scope="row">바꾼 뒤</th>{sems.map((s) => <td key={s} className={o.after[s] !== o.before[s] ? "diff" : ""}>{o.after[s]}</td>)}</tr></tbody></table></div>
          {o.moved.length ? <details className="moves" open={o.moved.length <= 6}><summary>옮기는 항목 {o.moved.length}개</summary><ul>{o.moved.map((m) => <li key={m.id}>{m.title}<span>{m.from} → {m.to}</span></li>)}</ul></details> : <p className="note">지금 배치가 이 조건에서 이미 가장 좋아요.</p>}
          <p className="muted small">{o.proven ? "이 기준으로 더 나은 배치가 없다는 것까지 계산으로 확인했어요." : `계산을 중간에 멈춘 결과예요. 가장 좋은 배치와의 차이는 ${Math.max(0.1, gap).toFixed(1)}% 이내예요.`} 과목의 난이도는 자료가 없어 반영하지 못했어요.</p>
          <RulesBox list={g.rules} />
        </>}
      </section>
      <div className="row"><button className="btn main" disabled={!usable || !o.moved.length} onClick={apply}>이대로 바꾸기</button><button className="btn" onClick={onClose}>닫기</button></div>
    </Modal>
  );
}
