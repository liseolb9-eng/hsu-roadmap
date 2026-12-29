import { useMemo, useState } from "react";
import { allocate, type Allocation, type Side } from "../shared/allocate.ts";
import { bridge, pitch } from "../shared/bridge.ts";
import { openDoors } from "../shared/doors.ts";
import { isDept, summarize } from "../shared/plan.ts";
import { canFirst, sameBasic, trackNotices, trackRules, units, type Notice } from "../shared/trackrules.ts";
import { guardAllocation } from "../shared/verify.ts";
import { semName, type Item } from "../shared/types.ts";
import { addItems, current, ix, patchMap, setItems, toast, track, trackName, useStore, type SavedMap } from "./store.ts";
import { RulesBox } from "./Guard.tsx";
import { Empty, TYPE_LABEL } from "./ui.tsx";

export function UnitSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const groups = [...new Set(units.map((u) => u.group))];
  return <select aria-label="입학한 모집단위" value={value} onChange={(e) => onChange(e.target.value)}><option value="">잘 모르겠어요</option>{groups.map((g) => <optgroup key={g} label={g}>{units.filter((u) => u.group === g).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>)}</select>;
}
const TAG = { bad: "안 돼요", do: "챙기기", info: "참고" };
export function Notices({ list }: { list: Notice[] }) {
  return list.length ? <ul className="notices">{list.map((n) => <li key={n.id} className={n.level}><span className="lv">{TAG[n.level]}</span><span>{n.text} <a href={n.source[1]} target="_blank" rel="noreferrer">{n.source[0]}</a></span></li>)}</ul> : null;
}

/** 트랙 두 개를 엮는 일을 한곳에: 고르기 전에는 문 열어두기, 고른 뒤에는 학점 배분과 두 트랙을 잇는 이야기 */
export function Weave() {
  const st = useStore(), map = current(st), early = st.now[0] === "1";
  const doors = <DoorsBox key="doors" map={map} />, rest = map && map.track1 ? [<Credits key="credits" map={map} />, <BridgeBox key="bridge" map={map} />] : [];
  return (
    <div className="weave">
      <p className="lead">한성대 학생은 트랙 두 개를 엮어 졸업해요. 고르기 전에는 여러 트랙을 열어 두고, 고른 뒤에는 학점과 이야기를 엮는 일을 도와요.</p>
      {map?.track1 && <Notices list={trackNotices(ix, { unit: map.goals.unit, track1: map.track1, track2: map.track2, items: map.items })} />}
      {early || !map ? [doors, ...rest] : [...rest, <details key="more" className="doors-more"><summary>1학년이라면: 트랙 정하기 전에 문 열어두기</summary>{doors}</details>]}
      <p className="muted small">트랙제 규칙은 {trackRules.checked}에 학교 공지와 학업이수가이드에서 확인했어요. 최종 판단은 학사운영팀(02-760-4219)과 학과에 확인하세요.</p>
    </div>
  );
}

function Credits({ map }: { map: SavedMap }) {
  const same = sameBasic(map.track1, map.track2);
  const [mine, setMine] = useState<Record<string, Side>>({});
  const a = useMemo(() => allocate(ix, map, mine, same), [map.items, map.track1, map.track2, mine]);
  const g = useMemo(() => a && guardAllocation(ix.catalog, map, Object.fromEntries(a.shared.map((s) => [s.id, s.now])), Object.fromEntries(a.shared.map((s) => [s.id, s.best]))), [a]);
  const name = { t1: trackName(map.track1), t2: trackName(map.track2) };
  const graded = map.items.some((i) => i.kind === "course" && i.done && i.grade);
  const mark = (pick: "now" | "best") => { const at = new Map(a!.shared.map((s) => [s.id, s[pick]])); setItems(map.items.map((i): Item => (at.has(i.id) ? { ...i, zone: at.get(i.id) } : i)), pick === "best" ? "바꾼 뒤의 트랙으로 표시했어요. 학교에는 따로 신청해야 해요." : "지금 학교에 등록된 트랙으로 표시했어요."); setMine({}); track("학점 배분"); };
  return (
    <section className="wbox">
      <h2>학점 배분 도우미</h2>
      <p>두 트랙이 모두 전공으로 인정하는 과목은 어느 트랙 학점으로 셀지 직접 바꿀 수 있어요. 남은 전공 학점이 가장 적어지는 배분을 찾아 드려요.</p>
      {!a ? <Empty>트랙 두 개를 고르면 계산할 수 있어요.</Empty> : !graded ? <Empty>성적이 나온 과목이 아직 없어요. <a href="#/">로드맵</a>에서 성적을 붙여 넣으면 바로 계산해요.</Empty> : !a.shared.length ? <Empty>지금까지 들은 과목 가운데 두 트랙이 함께 인정하는 과목이 없어요. 옮길 것이 없습니다.</Empty> : <>
        {g!.ok && <p className="fill-sum" aria-live="polite">{a.saved > 0 ? <>과목 {a.moves.length}개를 옮기면 남은 전공이 <b>{g!.left.before}학점</b> → <b>{g!.left.after}학점</b>으로 줄어요.</> : <>지금 배분이 이미 가장 좋아요. 남은 전공은 <b>{g!.left.after}학점</b>이에요.</>}</p>}
        <h3>학교에 지금 어느 트랙으로 되어 있나요?</h3>
        <p className="muted small">종합정보시스템 → 성적 → 성적조회(누적)에서 볼 수 있어요. 다르게 되어 있으면 눌러서 맞춰 주세요.</p>
        <ul className="swap">{a.shared.map((s) => <li key={s.id} className={s.best !== s.now ? "move" : ""}>
          <div><b>{s.title}</b><small>{s.credits}학점 · {name.t1}에서는 {TYPE_LABEL[s.type.t1]}, {name.t2}에서는 {TYPE_LABEL[s.type.t2]}</small></div>
          <div className="seg2" role="group" aria-label={`${s.title} 지금 트랙`}>{(["t1", "t2"] as const).map((k) => <button key={k} aria-pressed={s.now === k} onClick={() => setMine({ ...mine, [s.id]: k })}>{k === "t1" ? "1트랙" : "2트랙"}</button>)}</div>
          <span className="to">{s.best !== s.now ? `→ ${s.best === "t1" ? "1트랙" : "2트랙"}으로 옮기기` : "그대로"}</span></li>)}</ul>
        <section className="opt-out">
          {!g!.ok ? <p className="note">자동 검사를 통과하지 못해 결과를 쓰지 않았어요: {g!.blocked.join(", ")}</p> : <>
            <Table a={a} name={name} />
            <p className="muted small">옮길 수 있는 {a.shared.length}과목의 모든 경우를 따져 찾은 답이에요. 남은 학점이 같으면 옮기는 과목이 적은 쪽을 골랐어요.</p>
            <RulesBox list={g!.rules} />
            {a.saved > 0 && <ol className="how"><li>매 학기 열리는 ‘선택 트랙 간 전공과목 변경신청’ 기간을 <a href={trackRules.sources.swap[1]} target="_blank" rel="noreferrer">학사공지</a>에서 확인하세요.</li><li>종합정보시스템 → 성적 → 성적조회(누적)에서 하늘색으로 표시된 과목을 눌러 신청하세요.</li><li>휴학 중에는 신청할 수 없어요. 졸업 학기라면 각 트랙 학점을 한 번 더 확인하세요.</li></ol>}
          </>}
        </section>
        <div className="row">{a.saved > 0 && g!.ok && <button className="btn main" onClick={() => mark("best")}>학교에 신청했어요, 로드맵에도 표시하기</button>}<button className="btn" onClick={() => mark("now")}>지금 학교 기록대로 표시하기</button></div>
      </>}
    </section>
  );
}
function Table({ a, name }: { a: Allocation; name: Record<Side, string> }) {
  const cell = (x: number, y: number, need: number) => <td className={x !== y ? "diff" : ""}>{x === y ? y : `${x} → ${y}`}<small>/{need}</small></td>;
  return <div className="scroll"><table className="plain opt"><thead><tr><th>이수한 학점</th><th>전공기초</th><th>전공필수</th><th>전공 합계</th><th>더 들을 학점</th></tr></thead><tbody>{(["t1", "t2"] as const).map((k) => { const x = a.before[k], y = a.after[k]; return <tr key={k}><th scope="row">{name[k]}</th>{cell(x.전기, y.전기, 3)}{cell(x.전필, y.전필, 15)}{cell(x.total, y.total, 39)}<td className={x.left !== y.left ? "diff" : ""}><b>{x.left === y.left ? y.left : `${x.left} → ${y.left}`}</b></td></tr>; })}</tbody></table></div>;
}

function DoorsBox({ map }: { map: SavedMap | null }) {
  const st = useStore(), [wish, setWish] = useState<string[]>(() => [map?.track1, map?.track2].filter((x): x is string => !!x)), [limit, setLimit] = useState(3), [unit, setUnit] = useState(map?.goals.unit ?? "");
  const now = map && st.now[0] === "1" ? st.now : "1-1", first = st.now[0] === "1";
  const plan = map && first ? map.items.filter((i) => i.kind === "course" && i.sem[0] === "1" && i.grade !== "F") : [];
  const taken = plan.map((i) => i.code).filter((c): c is string => !!c);
  // 아직 과목을 정하지 않은 자리는 비켜 줄 수 있으므로 빼고 센다
  const load = useMemo(() => (map && first ? { "1-1": summarize(ix, { ...map, items: plan.filter((i) => !i.open) }).sems["1-1"].credits, "1-2": summarize(ix, { ...map, items: plan.filter((i) => !i.open) }).sems["1-2"].credits } : { "1-1": 8, "1-2": 5 }), [map?.items, first]);
  const d = useMemo(() => openDoors(ix, wish, limit, { taken, now, load }), [wish, limit, map?.items, now]);
  const had = new Set(wish.flatMap((t) => ix.tracks.get(t)!.courses.filter((o) => o.type === "전기" && taken.includes(o.code)).map((o) => o.code))).size;
  const firsts = d.open.filter((t) => canFirst(unit, t)), miss = d.doors.filter((x) => !x.sem), add = d.doors.filter((x) => x.sem);
  const put = () => {
    const drop = new Set<string>();
    for (const s of ["1-1", "1-2"]) { let over = summarize(ix, map!).sems[s].credits + add.filter((x) => x.sem === s).reduce((n, x) => n + x.credits, 0) - 18; for (const i of map!.items.filter((i) => i.open && i.sem === s)) if (over > 0) { drop.add(i.id); over -= i.credits; } }
    if (drop.size) setItems(map!.items.filter((i) => !drop.has(i.id)));
    addItems(add.map((x) => ({ kind: "course", sem: x.sem, title: x.name, credits: x.credits, code: x.code }))); track("문 열어두기");
  };
  return (
    <section className="wbox">
      <h2>1학년, 문 열어두기</h2>
      <p>아직 못 정했어도 괜찮아요. 관심 있는 트랙을 골라 두면, 적은 과목으로 가장 많은 트랙을 열어 두는 전공기초 조합을 찾아요. 트랙은 2학년이 될 때 정해요.</p>
      <div className="two">
        <label className="field">입학한 곳<UnitSelect value={unit} onChange={(v) => { setUnit(v); if (map) patchMap({ goals: { ...map.goals, unit: v } }); }} /></label>
        <label className="field">1학년에 들을 전공기초<select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}과목까지</option>)}</select></label>
      </div>
      <details className="wish" open={wish.length < 2}><summary>관심 있는 트랙 {wish.length}개{wish.length > 0 && `: ${wish.map(trackName).join(", ")}`}</summary>
        {Object.entries(ix.catalog.colleges).map(([k, n]) => <div key={k}><span className="flabel">{n}</span><div className="chips">{ix.catalog.tracks.filter((t) => t.college === k).map((t) => <button key={t.id} aria-pressed={wish.includes(t.id)} disabled={!wish.includes(t.id) && wish.length >= 6} onClick={() => setWish(wish.includes(t.id) ? wish.filter((x) => x !== t.id) : [...wish, t.id])}>{t.name}</button>)}</div></div>)}
        <p className="muted small">6개까지 고를 수 있어요. 먼저 고른 트랙을 더 중요하게 봐요.</p></details>
      {wish.length < 2 ? <Empty>관심 있는 트랙을 두 개 이상 골라 주세요.</Empty> : <section aria-live="polite" className="opt-out">
        <p className="fill-sum">{had > 0 && `이미 담은 전공기초 ${had}과목${d.doors.length ? "에 " : "으로 "}`}{d.doors.length > 0 && <><b>{d.doors.length}과목</b>{had ? "을 더하면 " : "으로 "}</>}<b>트랙 {d.open.length}개</b>가 열리고, 고를 수 있는 조합은 <b>{d.combos}가지</b>예요.</p>
        <ul className="doors">{d.doors.map((x) => <li key={x.code}><b>{x.name}</b><span>{x.sem ? semName(x.sem) : "자리가 없어요"} · {x.credits}학점{x.grade && ` · ${x.grade} 이상 필요`}</span><small>{x.opens.map(trackName).join(", ")}{x.extra.length > 0 && ` · 덤으로 ${x.extra.map(trackName).join(", ")}`}</small></li>)}</ul>
        {d.closed.length > 0 && <p className="note">{d.closed.map(trackName).join(", ")}은 열지 못했어요. 과목 수를 늘리거나 관심 트랙을 줄여 보세요.</p>}
        {miss.length > 0 && <p className="note">{miss.map((x) => x.name).join(", ")}은 18학점을 넘어 1학년에 넣을 자리가 없어요. 다른 과목을 먼저 옮겨 주세요.</p>}
        {unit && d.open.length > 0 && !firsts.length && <p className="note">열린 트랙이 모두 제2트랙으로만 고를 수 있는 곳이에요. 입학한 곳의 트랙을 하나 이상 넣어 주세요.</p>}
        {unit && firsts.length > 0 && firsts.length < d.open.length && <p className="muted small">제1트랙으로 고를 수 있는 곳: {firsts.map(trackName).join(", ")}</p>}
        <p className="muted small">고르지 않은 트랙의 기초 과목은 자유선택 학점이 돼요. 지금은 최대 {d.spare.max}학점이고 자유선택이 {d.limit}학점 있으니 {d.spare.max <= d.limit ? "이것 때문에 들을 학점이 늘지는 않아요." : "넘치는 만큼 더 들어야 해요."}{d.doors.some((x) => x.grade) && " 성적 조건이 있는 과목은 11월 트랙 신청 전에 성적이 나오도록 1학기에 먼저 놓았어요."}</p>
        {map && first && <div className="row"><button className="btn main" disabled={!add.length} onClick={put}>로드맵 1학년에 담기</button></div>}
      </section>}
    </section>
  );
}

function BridgeBox({ map }: { map: SavedMap }) {
  const b = useMemo(() => bridge(ix, map.track1, map.track2), [map.track1, map.track2]);
  if (!b) return isDept(ix.tracks.get(map.track1)) && !map.track2 ? null : <section className="wbox"><h2>두 트랙을 잇는 다리</h2><Empty>제2트랙을 고르면 두 트랙이 만나는 곳을 보여 드려요.</Empty></section>;
  const [A, B] = [trackName(map.track1), trackName(map.track2)], few = (l: string[], n = 5) => l.slice(0, n).join(", ") + (l.length > n ? ` 외 ${l.length - n}개` : "");
  return (
    <section className="wbox">
      <h2>두 트랙을 잇는 다리</h2>
      <p>“왜 이 두 트랙인가요?”라는 질문에 답할 수 있도록, 두 트랙이 만나는 곳을 보고 내 문장으로 적어 두세요.</p>
      <div className="bridge"><div><h3>{A}에서만</h3><p>{few(b.only[0]) || "따로 있는 필수 과목이 없어요"}</p></div>
        <div className="mid"><h3>둘이 만나는 과목 {b.shared.length}개</h3><p>{few(b.shared, 6) || "겹치는 과목이 없어요. 서로 다른 관점을 배우는 조합이에요."}</p></div>
        <div><h3>{B}에서만</h3><p>{few(b.only[1]) || "따로 있는 필수 과목이 없어요"}</p></div></div>
      {b.jobs.length > 0 && <><h3>양쪽 진로에 함께 나오는 말</h3><ul className="jobs">{b.jobs.map((j) => <li key={j.word}><b>{j.word}</b><span>{A}: {j.a}<br />{B}: {j.b}</span></li>)}</ul></>}
      {b.final.length > 0 && <><h3>두 분야를 함께 보여 줄 수 있는 마무리 과목</h3><p>{b.final.map((f) => `${f.name}(${f.track})`).join(", ")}</p></>}
      <p className="muted small">과목표와 학교 진로 안내에서 겹치는 부분을 찾은 것이에요. 학교가 정한 공식 융합 과목 목록은 아니에요.</p>
      <label className="field">이 조합을 고른 이유<textarea rows={4} maxLength={500} value={map.goals.why ?? ""} onChange={(e) => patchMap({ goals: { ...map.goals, why: e.target.value } })} placeholder="예: 앱을 만드는 기술에 경영의 눈을 더해, 직접 만든 서비스를 시장에 내놓고 싶어요." /></label>
      <div className="row">{!map.goals.why && <button className="btn" onClick={() => { patchMap({ goals: { ...map.goals, why: pitch(ix, map) } }); toast("내 과목으로 첫 문장을 넣었어요. 이유는 직접 고쳐 써 보세요."); }}>내 과목으로 첫 문장 넣기</button>}<a className="btn quiet" href="#/portfolio">포트폴리오에서 보기</a></div>
    </section>
  );
}
