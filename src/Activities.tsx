import { useMemo, useState } from "react";
import activitiesJson from "../data/activities.json";
import { pace, planActivities, suggestActivities, type Activity, type GroupId } from "../shared/activity.ts";
import { rules } from "../shared/plan.ts";
import { guardActivities } from "../shared/verify.ts";
import { SEMS, semName } from "../shared/types.ts";
import { activities, newId, setItems, track, trackName, type SavedMap } from "./store.ts";
import { RulesBox } from "./Guard.tsx";
import { Modal } from "./ui.tsx";

const GROUP: Record<GroupId, [string, string]> = {
  career: ["내 진로와 전공에 도움", "희망 진로나 트랙과 이어지는 활동"], year: ["지금 학년에 하기 좋은 활동", "이 시기에 도움이 되는 상담과 프로그램"],
  gap: ["부족한 역량 채우기", "학교가 공개한 핵심역량 점수로 비교"], english: ["영어 실력 키우기", "영어가 필요할 때만 고르세요"], easy: ["부담 없이 포인트 채우기", "진로와 직접 이어지지는 않아요"],
};
/** 한 학기에 할 만한 활동을 추천 이유와 함께 보여 주고 하나씩 담게 한다 */
export function PickActivities({ map, now, onClose }: { map: SavedMap; now: string; onClose: () => void }) {
  const [auto, setAuto] = useState(false), [sem, setSem] = useState(now), [more, setMore] = useState<GroupId[]>([]);
  // 담을 때마다 목록이 움직이지 않게, 학기를 바꿀 때만 다시 고른다
  const { groups, had } = useMemo(() => ({
    groups: suggestActivities(activities.extras, activities.competencies, { items: map.items, sem, career: map.career, tracks: [trackName(map.track1), trackName(map.track2)].filter(Boolean) }),
    had: map.items.filter((i) => i.kind === "extra" && i.sem === sem),
  }), [sem, map.id, map.career]);
  if (auto) return <FillRest map={map} now={now} onClose={onClose} onBack={() => setAuto(false)} />;
  const sems = SEMS.slice(SEMS.indexOf(now)), v = pace(map.items, now), here = map.items.reduce((n, i) => n + (i.sem === sem ? i.points ?? 0 : 0), 0);
  const mine = (a: Activity) => map.items.find((i) => i.kind === "extra" && i.sem === sem && i.title === a.name);
  const toggle = (a: Activity) => {
    const old = mine(a);
    if (old) return setItems(map.items.filter((i) => i.id !== old.id), `비교과를 뺐어요: ${a.name}`);
    setItems([...map.items, { id: newId(), kind: "extra", sem, title: a.name, credits: 0, points: a.points }], `${semName(sem)}에 담았어요: ${a.name}`); track("비교과 고르기");
  };
  return (
    <Modal title="비교과 고르기" onClose={onClose} wide>
      <div className="act-pace" aria-live="polite">
        <p><b>{v.total}pt</b> <span>/ {rules.points}pt 계획</span></p>
        <div className="track" aria-hidden="true"><i style={{ width: `${Math.min(100, (v.total / rules.points) * 100)}%` }} /></div>
        <p>{v.left ? <>{semName(sem)}에는 <b>{here}pt</b>를 담았어요. 남은 {v.sems}학기 동안 학기마다 {v.per > rules.pointsPerSem ? <>{v.per}pt가 필요한데 {rules.pointsPerSem}pt까지만 인정돼요. 학생성공·전공설계센터에 상담해 보세요.</> : <>약 {v.per}pt면 {rules.points}pt를 채워요.</>}</> : <>졸업에 필요한 포인트를 모두 계획했어요.</>}</p>
      </div>
        <div className="chips" role="group" aria-label="학기">{sems.map((s) => <button key={s} aria-pressed={s === sem} onClick={() => { setSem(s); setMore([]); }}>{semName(s)}</button>)}</div>
      {here > rules.pointsPerSem && <p className="note">한 학기에 {rules.pointsPerSem}pt까지만 인정돼요. 일부를 다른 학기로 옮겨 보세요.</p>}
      {had.length > 0 && <p className="muted small">이미 담아 둔 활동: {had.map((i) => i.title).join(", ")}</p>}
      {groups.map((g) => { const open = more.includes(g.id), list = open ? g.list : g.list.slice(0, 2); return (
        <section key={g.id} className={"act-group g-" + g.id}><h3>{GROUP[g.id][0]}<small>{GROUP[g.id][1]}</small></h3>
          <ul>{list.map(({ a, why }) => { const on = !!mine(a); return (
            <li key={a.name} className={on ? "on" : ""}><div><b>{a.name}</b><p>{why.text}</p>
              <small>{a.points}pt{a.big ? ", 선발이나 준비가 필요해요" : ""}{a.ref ? <>, <a href={activities.portal.view + a.ref} target="_blank" rel="noreferrer">학교 안내 보기</a></> : ""}<span>근거: {why.by === "학교" ? "학교 자료" : "개발팀 분류"}</span></small></div>
              <button className={"btn" + (on ? "" : " main")} aria-pressed={on} aria-label={`${a.name} ${on ? "빼기" : "담기"}`} onClick={() => toggle(a)}>{on ? "빼기" : "담기"}</button></li>); })}</ul>
          {g.list.length > 2 && <button className="link" onClick={() => setMore(open ? more.filter((x) => x !== g.id) : [...more, g.id])}>{open ? "접기" : `${g.list.length - 2}개 더 보기`}</button>}
        </section>); })}
      {!groups.length && <p className="note">이 학기에 새로 권할 활동이 없어요. 로드맵의 비교과 칸에서 +를 누르면 전체 목록을 볼 수 있어요.</p>}
      {!groups.some((g) => g.id === "gap") && <p className="muted small">활동을 담고 다시 열면 부족한 핵심역량을 채우는 활동도 찾아 드려요.</p>}
      <p className="muted small">포인트와 핵심역량 점수는 {activities.portal.checked}에 확인한 학교 포털의 최근 회차 값이에요. 신청 기간과 대상은 신청 전에 확인하세요.</p>
      <div className="row between"><button className="btn" onClick={() => setAuto(true)}>나머지 학기 자동으로 채워 보기</button><button className="btn main" onClick={onClose}>다 골랐어요</button></div>
    </Modal>
  );
}
/** 남은 학기를 한꺼번에 채워 보는 보조 기능. 담기 전에 활동마다 뺄 수 있다 */
function FillRest({ map, now, onClose, onBack }: { map: SavedMap; now: string; onClose: () => void; onBack: () => void }) {
  const [focus, setFocus] = useState<number[]>([]), [big, setBig] = useState(false), [english, setEnglish] = useState(true), [skipNow, setSkipNow] = useState(false), [perSem, setPerSem] = useState(3), [off, setOff] = useState<string[]>([]);
  const names = activities.competencies;
  const { p, items, g, on, total } = useMemo(() => {
    const p = planActivities(activities.extras, names, { items: map.items, now, career: map.career, focus, big, english, skipNow, perSem });
    const on = p.picks.filter((x) => !off.includes(x.sem + x.a.name));
    const items = [...map.items, ...p.items.filter((i) => !off.includes(i.sem + i.title)).map((i) => ({ ...i, id: newId() }))];
    return { p, items, on, total: pace(items, now).total, g: guardActivities(activitiesJson, map.items, items, now) };
  }, [map.items, map.career, now, focus, big, english, skipNow, perSem, off]);
  const sems = SEMS.slice(SEMS.indexOf(now));
  const apply = () => { setItems(items, `비교과 ${on.length}개를 담았어요.`); track("비교과 채우기"); onClose(); };
  const toggle = (k: number) => setFocus(focus.includes(k) ? focus.filter((x) => x !== k) : [...focus, k].slice(-2));
  return (
    <Modal title="나머지 학기 자동으로 채워 보기" onClose={onClose} wide>
      <div><button className="link" onClick={onBack}>직접 고르기로 돌아가기</button></div>
      <p>담아 둔 활동은 그대로 두고, 졸업에 필요한 {rules.points}pt까지 모자란 만큼을 나눠 본 초안이에요. 하고 싶지 않은 활동은 체크를 빼고 담으세요.</p>
      <details className="fill-set"><summary>채우는 기준 바꾸기</summary>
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
      </details>
      <section aria-live="polite" className="opt-out">
        {!g.ok ? <p className="note">자동 검사를 통과하지 못해 결과를 쓰지 않았어요: {g.blocked.join(", ")}. 지금 계획은 바뀌지 않아요.</p>
          : p.total.before >= rules.points ? <p className="note">이미 {p.total.before}pt를 계획했어요. 더 넣지 않아도 돼요.</p> : <>
          <p className="fill-sum"><b>{p.total.before}pt</b> → <b>{total}pt</b> <span className="muted">/ {rules.points}pt</span></p>
          {off.length > 0 && total < rules.points && <p className="note">고른 활동만 담으면 {rules.points - total}pt가 모자라요. 남은 만큼은 나중에 더 골라도 돼요.</p>}
          {p.short > 0 && !off.length && <p className="note">이 조건으로는 {p.short}pt가 모자라요. {!big || !english ? "위에서 넣을 활동을 늘리거나 " : ""}{perSem < 5 ? "한 학기 활동 수를 늘려 보세요." : `한 학기에 ${rules.pointsPerSem}pt까지만 인정돼서 남은 학기로는 채우기 어려울 수 있어요. 학생성공·전공설계센터에 상담해 보세요.`}</p>}
          <div className="fill-sems">{sems.filter((s) => p.picks.some((x) => x.sem === s)).map((s) => <section key={s}><h3>{semName(s)}</h3><ul>{p.picks.filter((x) => x.sem === s).map((x) => (
            <li key={x.a.name} className={off.includes(s + x.a.name) ? "off" : ""}><label className="pick"><input type="checkbox" aria-label={`${x.a.name} 담기`} checked={!off.includes(s + x.a.name)} onChange={() => setOff(off.includes(s + x.a.name) ? off.filter((k) => k !== s + x.a.name) : [...off, s + x.a.name])} /></label><b>{x.a.ref ? <a href={activities.portal.view + x.a.ref} target="_blank" rel="noreferrer">{x.a.name}</a> : x.a.name}</b><span>예상 {x.a.points}pt</span><small>{x.why.join(" · ")}</small></li>))}</ul></section>)}</div>
          <p className="muted small">역량 점수는 학교가 프로그램마다 공개한 값이고, 값이 없는 활동은 더하지 않았어요. 넣을 활동은 {p.tried.toLocaleString()}가지 배치를 비교해 골랐어요. 대상이 정해진 활동은 자동으로 넣지 않아요. 인원 마감이나 선발 결과는 알 수 없어요.</p>
          <RulesBox list={g.rules} />
        </>}
      </section>
      <div className="row"><button className="btn main" disabled={!g.ok || !on.length} onClick={apply}>{on.length ? `고른 ${on.length}개 담기` : "담기"}</button><button className="btn" onClick={onClose}>닫기</button></div>
    </Modal>
  );
}
