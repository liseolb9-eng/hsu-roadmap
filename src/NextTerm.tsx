import { useMemo, useState } from "react";
import { adjust, lighter, type Ask } from "../shared/adjust.ts";
import { summarize } from "../shared/plan.ts";
import { SEMS, semName } from "../shared/types.ts";
import { SchoolActs } from "./Drawer.tsx";
import { RulesBox } from "./Guard.tsx";
import { addItems, ix, setItems, systemOf, track, type SavedMap } from "./store.ts";
import { Modal, SemSelect } from "./ui.tsx";

/** 지금 듣는 학기에는 과목을 더 넣을 수 없으므로 다음 학기부터 바꾼다. 지금 학기를 물을 때만 지금 학기부터다 */
const since = (now: string, sem: string) => (sem === now ? now : SEMS[SEMS.indexOf(now) + 1]);

/** 어떤 과목이 어느 학기로 가는지 말로 보여 주고, 누르기 전에는 아무것도 바꾸지 않는다 */
function Moves({ map, ask, onDone, onCancel }: { map: SavedMap; ask: Ask; onDone: () => void; onCancel: () => void }) {
  const a = useMemo(() => adjust(ix, map, ask), [map.items, map.track1, map.track2, ask.from, ask.since, ask.cap, ask.missed?.join()]);
  if (!a.ok) return <div className="moves-out" aria-live="polite"><p className="note">{a.reason}{ask.missed && " 계절학기나 대신 들을 수 있는 과목이 있는지 학과에 물어보세요."}</p></div>;
  if (!a.moved.length) return <div className="moves-out" aria-live="polite"><p className="note">옮기지 않아도 돼요. 지금 계획 그대로 괜찮아요.</p></div>;
  const open = new Set(map.items.filter((i) => i.open).map((i) => i.id));
  const apply = () => { setItems(a.items, `${a.moved.length}과목을 다른 학기로 옮겼어요.`); track("다음 학기 맞추기"); onDone(); };
  return (
    <div className="moves-out" aria-live="polite">
      <h3>{a.moved.length}과목을 옮기면 돼요</h3>
      <ul>{a.moved.map((m) => <li key={m.id}><b>{m.title}{open.has(m.id) && <small>아직 안 고른 자리</small>}</b><span>{semName(m.from)} → {semName(m.to)}</span></li>)}</ul>
      <p className="muted small">그러면 {semName(ask.from)}는 {summarize(ix, { ...map, items: a.items }).sems[ask.from].credits}학점이 돼요. 빼는 과목은 없어요.</p>
      <RulesBox list={a.rules} />
      <div className="row"><button className="btn main" onClick={apply}>이대로 바꾸기</button><button className="btn" onClick={onCancel}>그만두기</button></div>
    </div>
  );
}

/** 휴학이나 계절학기를 그 학기에 적어 둔다 */
function Jot({ map, name, sem }: { map: SavedMap; name: string; sem: string }) {
  return map.items.some((i) => i.title === name && i.sem === sem) ? <span className="muted">로드맵에 적어 뒀어요.</span>
    : <button className="link" aria-label={`${name} ${semName(sem)}에 적어 두기`} onClick={() => addItems([{ kind: "system", title: name, credits: 0, sem }])}>로드맵에 적어 두기</button>;
}

type Answer = "same" | "less" | "missed" | "rest";
/** 수강신청 앞뒤로 계획이 틀어졌을 때. 방법이 아니라 상황을 묻는다 */
export function NextTerm({ map, now }: { map: SavedMap; now: string }) {
  const [pick, setPick] = useState<string | null>(null), [answer, setAnswer] = useState<Answer | null>(null), [cap, setCap] = useState<number | null>(null), [missed, setMissed] = useState<string[]>([]), [acts, setActs] = useState(false);
  const next = SEMS[SEMS.indexOf(now) + 1], sem = pick ?? next ?? now;
  const reset = () => { setAnswer(null); setCap(null); setMissed([]); };
  const courses = map.items.filter((i) => i.kind === "course" && i.sem === sem && !i.done), credits = summarize(ix, map).sems[sem].credits;
  const caps = lighter(map.items, sem), named = courses.filter((i) => !i.open);
  // 마지막 학기에는 옮길 다음 학기가 없다
  if (!next) return null;
  const say = (k: Answer, title: string, why: string) => <button className="opt" aria-pressed={answer === k} onClick={() => { reset(); setAnswer(k); }}><b>{title}</b>{why && <small>{why}</small>}</button>;
  return (
    <section className="next-term" aria-label="다음 학기 준비">
      <div className="next-head"><div><h2>{sem === next ? "다음 학기" : sem === now ? "이번 학기" : semName(sem)}, 이대로 들을 수 있어요?</h2><p>{(sem === next || sem === now) && `${semName(sem)} · `}{courses.length ? `${courses.length}과목 ${credits}학점` : "아직 담은 과목이 없어요"}</p></div>
        <label className="inline">학기 <SemSelect label="준비할 학기" value={sem} from={Number(now[0]) * 2 + Number(now[2]) - 3} onChange={(s) => { reset(); setPick(s); }} /></label></div>
      {!courses.length ? <p><a href="#/">로드맵에서 과목 담기</a></p> : <>
        <div className="opts next-opts two-opts">{say("same", "네, 이대로 들을게요", "")}{say("less", "좀 적게 듣고 싶어요", "인턴, 실습, 알바 등")}{say("missed", "못 듣게 된 과목이 있어요", "수강신청 실패 등")}{say("rest", "한 학기 쉬고 싶어요", "휴학")}</div>
        {answer === "same" && <p className="note" aria-live="polite">좋아요. {semName(sem)}는 지금 계획 그대로 가면 돼요.</p>}
        {answer === "less" && <div className="next-more"><h3>몇 학점까지 들을까요?</h3>
          {caps.length ? <div className="opts wrap">{caps.map((c) => <button key={c} className="opt-chip" aria-pressed={cap === c} onClick={() => setCap(c)}>{c}학점</button>)}</div> : <p className="note">이미 {credits}학점이라 더 줄일 과목이 없어요.</p>}</div>}
        {answer === "less" && <p className="note">실습이나 해외 활동 때문이라면, 그 활동으로 학점을 받을 수도 있어요. <button className="link" onClick={() => setActs(true)}>어떤 게 있는지 보기</button></p>}
        {answer === "rest" && <p className="note" aria-live="polite">{systemOf("휴학")!.good} {systemOf("휴학")!.note} 과목 계획은 그대로 두고, 돌아와서 {semName(sem)}부터 이어 가면 돼요. <Jot map={map} name="휴학" sem={sem} /></p>}
        {answer === "missed" && <div className="next-more"><h3>어떤 과목이에요?</h3>
          {named.length ? <div className="opts wrap">{named.map((i) => <button key={i.id} className="opt-chip" aria-pressed={missed.includes(i.id)} onClick={() => setMissed(missed.includes(i.id) ? missed.filter((x) => x !== i.id) : [...missed, i.id])}>{i.title}</button>)}</div> : <p className="note">이 학기에는 아직 고른 과목이 없어요. <a href="#/">로드맵에서 고르기</a></p>}</div>}
        {answer === "less" && cap !== null && <Moves map={map} ask={{ from: sem, since: since(now, sem), cap }} onDone={reset} onCancel={reset} />}
        {answer === "missed" && missed.length > 0 && <Moves map={map} ask={{ from: sem, since: since(now, sem), missed }} onDone={reset} onCancel={reset} />}
        {(answer === "less" || answer === "missed") && <p className="muted small">모자란 학점은 방학에 계절학기로도 채울 수 있어요. <Jot map={map} name="계절학기" sem={sem} /></p>}
        {acts && <Modal title={`${semName(sem)}에 해볼 수 있는 활동`} onClose={() => setActs(false)}><SchoolActs sem={sem} /></Modal>}
      </>}
    </section>
  );
}

/** ‘확인할 것’에서 학점이 넘친 학기를 눌렀을 때 */
export function SpreadOver({ map, now, sem, onClose }: { map: SavedMap; now: string; sem: string; onClose: () => void }) {
  return <Modal title={`${semName(sem)}에서 넘친 과목 옮기기`} onClose={onClose}><p>과목은 그대로 두고, 들을 수 있는 다른 학기로 옮겨요.</p><Moves map={map} ask={{ from: sem, since: since(now, sem) }} onDone={onClose} onCancel={onClose} /></Modal>;
}
