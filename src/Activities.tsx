import { useMemo, useState } from "react";
import activitiesJson from "../data/activities.json";
import { planActivities } from "../shared/activity.ts";
import { rules } from "../shared/plan.ts";
import { guardActivities } from "../shared/verify.ts";
import { SEMS, semName } from "../shared/types.ts";
import { activities, newId, setItems, track, type SavedMap } from "./store.ts";
import { RulesBox } from "./Guard.tsx";
import { Modal } from "./ui.tsx";

/** 모자란 비교과 포인트를 남은 학기에 나눠 채우고, 이유와 검사 결과를 함께 보여 준다 */
export function FillActivities({ map, now, onClose }: { map: SavedMap; now: string; onClose: () => void }) {
  const [focus, setFocus] = useState<number[]>([]), [big, setBig] = useState(false), [english, setEnglish] = useState(true), [skipNow, setSkipNow] = useState(false), [perSem, setPerSem] = useState(3);
  const names = activities.competencies;
  const { p, items, g } = useMemo(() => {
    const p = planActivities(activities.extras, names, { items: map.items, now, career: map.career, focus, big, english, skipNow, perSem });
    const items = [...map.items, ...p.items.map((i) => ({ ...i, id: newId() }))];
    return { p, items, g: guardActivities(activitiesJson, map.items, items, now) };
  }, [map.items, map.career, now, focus, big, english, skipNow, perSem]);
  const sems = SEMS.slice(SEMS.indexOf(now)), top = Math.max(1, ...p.comp.after);
  const apply = () => { setItems(items, `비교과 ${p.picks.length}개를 담았어요.`); track("비교과 채우기"); onClose(); };
  const toggle = (k: number) => setFocus(focus.includes(k) ? focus.filter((x) => x !== k) : [...focus, k].slice(-2));
  return (
    <Modal title="비교과 계획 채우기" onClose={onClose} wide>
      <p>담아 둔 활동은 그대로 두고, 졸업에 필요한 {rules.points}pt까지 모자란 만큼만 남은 학기에 나눠 넣어요.</p>
      <fieldset className="paths"><legend>키우고 싶은 역량이 있나요?</legend>
        <div className="chips" role="group" aria-label="핵심역량">{names.map((n, k) => <button key={n} aria-pressed={focus.includes(k)} onClick={() => toggle(k)}>{n}</button>)}</div>
        <p className="muted small">두 개까지 고를 수 있어요. 고르지 않으면 한 역량에 몰리지 않게 골라요.</p>
      </fieldset>
      <fieldset className="paths"><legend>어떤 활동까지 넣을까요?</legend>
        <label className="pick"><input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} />외국어 활동도 넣기 (영어 회화, 토익 등)</label>
        <label className="pick"><input type="checkbox" checked={big} onChange={(e) => setBig(e.target.checked)} />선발이 있거나 준비가 많은 활동도 넣기 (홍보대사, 봉사단, 대회, 해외 탐방 등)</label>
        <label className="pick"><input type="checkbox" checked={skipNow} onChange={(e) => setSkipNow(e.target.checked)} disabled={sems.length < 2} />이번 학기에는 새로 넣지 않기</label>
        <label className="inline">한 학기에 새로 넣을 활동 <select value={perSem} onChange={(e) => setPerSem(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}개까지</option>)}</select></label>
      </fieldset>
      <section aria-live="polite" className="opt-out">
        {!g.ok ? <p className="note">자동 검사를 통과하지 못해 결과를 쓰지 않았어요: {g.blocked.join(", ")}. 지금 계획은 바뀌지 않아요.</p>
          : p.total.before >= rules.points ? <p className="note">이미 {p.total.before}pt를 계획했어요. 더 넣지 않아도 돼요.</p> : <>
          <p className="fill-sum"><b>{p.total.before}pt</b> → <b>{p.total.after}pt</b> <span className="muted">/ {rules.points}pt</span></p>
          {p.short > 0 && <p className="note">이 조건으로는 {p.short}pt가 모자라요. {!big || !english ? "위에서 넣을 활동을 늘리거나 " : ""}{perSem < 5 ? "한 학기 활동 수를 늘려 보세요." : `한 학기에 ${rules.pointsPerSem}pt까지만 인정돼서 남은 학기로는 채우기 어려울 수 있어요. 학생성공·전공설계센터에 상담해 보세요.`}</p>}
          <div className="scroll"><table className="plain opt"><thead><tr><th>포인트</th>{sems.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead><tbody>
            <tr><th scope="row">지금</th>{sems.map((s) => <td key={s}>{p.before[s]}</td>)}</tr>
            <tr><th scope="row">채운 뒤</th>{sems.map((s) => <td key={s} className={p.after[s] !== p.before[s] ? "diff" : ""}>{p.after[s]}</td>)}</tr></tbody></table></div>
          <div className="fill-sems">{sems.filter((s) => p.picks.some((x) => x.sem === s)).map((s) => <section key={s}><h3>{semName(s)}</h3><ul>{p.picks.filter((x) => x.sem === s).map((x) => (
            <li key={x.a.name}><b>{x.a.ref ? <a href={activities.portal.view + x.a.ref} target="_blank" rel="noreferrer">{x.a.name}</a> : x.a.name}</b><span>예상 {x.a.points}pt</span><small>{x.why.join(" · ")}</small></li>))}</ul></section>)}</div>
          <div className="fill-comp" role="img" aria-label={"핵심역량 변화: " + names.map((n, k) => `${n} ${Math.round(p.comp.before[k])}에서 ${Math.round(p.comp.after[k])}`).join(", ")}>
            <h3>핵심역량이 이만큼 쌓여요</h3>
            {names.map((n, k) => <div key={n}><span>{n}</span><div className="track"><i className="done" style={{ width: `${(p.comp.before[k] / top) * 100}%` }} /><i className="plan" style={{ width: `${((p.comp.after[k] - p.comp.before[k]) / top) * 100}%` }} /></div><b>{Math.round(p.comp.after[k])}</b></div>)}
          </div>
          <p className="muted small">역량 점수는 학교가 프로그램마다 공개한 값이고, 값이 없는 활동은 더하지 않았어요. 넣을 활동은 {p.tried.toLocaleString()}가지 배치를 비교해 골랐어요. 대상이 정해진 활동은 자동으로 넣지 않아요. 인원 마감이나 선발 결과는 알 수 없어요.</p>
          <RulesBox list={g.rules} />
        </>}
      </section>
      <div className="row"><button className="btn main" disabled={!g.ok || !p.picks.length} onClick={apply}>{p.picks.length ? `${p.picks.length}개 담기` : "담기"}</button><button className="btn" onClick={onClose}>닫기</button></div>
    </Modal>
  );
}
