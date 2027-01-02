import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { check, rules, summarize, type Check, type Summary } from "../shared/plan.ts";
import { SEMS, semName, type Item, type Kind } from "../shared/types.ts";
import { addItems, canUndo, createMap, current, deleteMap, ix, moveItems, noteOf, pairName, patchItem, patchMap, removeItem, setCredits, setCur, setItems, setRep, systemOf, toast, track, trackName, undo, useStore, type SavedMap } from "./store.ts";
import { CreditBar } from "./CreditBar.tsx";
import { Drawer, type AddTarget } from "./Drawer.tsx";
import { safeDraft } from "../shared/safe.ts";
import { Verify } from "./Guard.tsx";
import { SpreadOver } from "./NextTerm.tsx";
import { Paste } from "./Paste.tsx";
import { Notices, UnitSelect } from "./Weave.tsx";
import { ABOUT, ROWS, rowOf } from "../shared/more.ts";
import { trackNotices } from "../shared/trackrules.ts";
import { NoteButton } from "./Notes.tsx";
import { filled } from "../shared/note.ts";
import { PathPick } from "./Start.tsx";
import { CompareMapsModal } from "./MapCompare.tsx";
import { Down, Menu, Modal, Plus, SemSelect, TYPE_LABEL, TrackSelect, Undo, ZONE_LABEL, go } from "./ui.tsx";

export type DragData = { id: string; kind: Kind } | { add: Omit<Item, "id" | "sem">; code?: string };
let dragging: DragData | null = null;
const dragKind = () => (dragging ? ("id" in dragging ? dragging.kind : dragging.add.kind) : null);
export const startDrag = (e: DragEvent, d: DragData) => { dragging = d; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "roadmap"); };

type Dlg = "paste" | "verify" | "redraft" | "edit" | "delete" | "compare";

export function Board() {
  const st = useStore();
  const map = current(st)!;
  const s = useMemo(() => summarize(ix, map), [st.record, map.items, map.track1, map.track2]);
  const checks = useMemo(() => check(ix, map, st.now, s), [s, st.now]);
  const [add, setAdd] = useState<AddTarget | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [spread, setSpread] = useState<string | null>(null);
  const [mob, setMob] = useState(st.now);
  const [drag, setDrag] = useState<{ code?: string; kind: Kind } | null>(null);
  const [mark, setMark] = useState<string[]>([]);
  const item = map.items.find((i) => i.id === sel);

  useEffect(() => {
    const end = () => { dragging = null; setDrag(null); };
    const begin = () => setTimeout(() => {
      if (!dragging) return;
      const i = "id" in dragging ? map.items.find((x) => x.id === (dragging as { id: string }).id) : dragging.add;
      if (i) setDrag({ code: i.code, kind: i.kind });
    });
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "z" && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); undo(); } };
    addEventListener("dragstart", begin); addEventListener("dragend", end); addEventListener("keydown", key);
    return () => { removeEventListener("dragstart", begin); removeEventListener("dragend", end); removeEventListener("keydown", key); };
  }, [map.items]);

  const drop = (sem: string) => {
    if (!dragging) return;
    const late = SEMS.indexOf(sem);
    if ("id" in dragging) {
      const i = map.items.find((x) => x.id === (dragging as { id: string }).id);
      if (i && i.sem !== sem) moveItems([{ id: i.id, sem }], `${i.title}: ${semName(sem)}로 옮겼어요.`);
    } else if (late >= 0) addItems([{ ...dragging.add, sem }]);
    dragging = null; setDrag(null);
  };
  const open = (sem: string, kind: Kind, replace?: Item) => setAdd({ sem, kind, replace });
  const show = (c: Check) => { setMark(c.items ?? []); if (c.sem) setMob(c.sem); if (c.items?.[0]) document.getElementById("i-" + c.items[0])?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); };

  return (
    <div className={"board-page" + (add ? " with-drawer" : "")}>
      <div className="board-main">
        <MapStrip map={map} maps={st.maps} onCompare={() => setDlg("compare")} />
        <MapHead map={map} maps={st.maps} onDlg={setDlg} onAdd={() => open(mob, "course")} />
        <CreditBar s={s} names={{ t1: trackName(map.track1), t2: trackName(map.track2) }} />
        {map.track1 && !map.items.some((i) => i.kind === "course" && !i.done) && s.total.done < s.total.need && <section className="ask-box"><b>남은 학기에 담은 과목이 없어요. 졸업까지 들을 과목을 채워 드릴까요?</b><div className="row"><button className="btn main" onClick={() => setDlg("redraft")}>네, 채워 주세요</button></div></section>}
        <Checks list={checks} onWhy={() => setDlg("verify")} onFill={() => open(st.now, "extra")} onSpread={setSpread} now={st.now} onShow={show} onDone={(ids) => setItems(map.items.map((i) => (ids.includes(i.id) ? { ...i, done: true } : i)), `${ids.length}과목을 이수로 표시했어요.`)} onAdd={(c) => setAdd({ sem: st.now, kind: "course", codes: c.codes, note: c.text })} />

        <div className="sem-tabs" role="tablist" aria-label="학기">{SEMS.map((x) => <button key={x} role="tab" aria-selected={mob === x} className={drag?.kind === "course" && !ix.isOpen(drag.code, x) ? "closed" : ""} onClick={() => setMob(x)} onDragOver={(e) => { if (dragging) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); drop(x); }}>{x}{x === st.now && <i aria-label="지금 학기" />}</button>)}</div>
        <div className="grid-wrap">
          <table className="grid">
            <thead><tr><th className="rowhead" scope="col"><span className="sr">구분</span></th>
              {SEMS.map((x) => { const c = s.sems[x], over = c.credits > rules.creditsPerSem; return (
                <th key={x} scope="col" className={(x === st.now ? "now " : SEMS.indexOf(x) < SEMS.indexOf(st.now) ? "past " : "") + (mob === x ? "mob" : "")}>
                  <span className="sem-name">{x[0]}학년 {x[2]}학기{x === st.now && <em>지금</em>}</span>
                  <span className={"sem-credit" + (over ? " over" : "")}><b>{c.credits}</b>/{rules.creditsPerSem}학점{over && " 초과"}</span>
                  <span className="sem-credit pt"><b>{c.points}</b>/{rules.pointsPerSem}pt</span>
                </th>); })}
              <th scope="col" className="after-col">졸업 후 5년</th></tr></thead>
            <tbody>{ROWS.map(([kind, name], ri) => (
              <tr key={kind} className={"r-" + kind}><th scope="row" className="rowhead">{name}{ABOUT[kind] && <small>{ABOUT[kind]}</small>}</th>
                {SEMS.map((x) => {
                  const closed = drag?.kind === "course" && kind === "course" && !ix.isOpen(drag.code, x);
                  return <Cell key={x} sem={x} kind={kind} mob={mob === x} state={!drag ? "" : rowOf(drag.kind) !== kind ? "off" : closed ? "closed" : "ready"} onDrop={() => drop(x)}>
                    {map.items.filter((i) => rowOf(i.kind) === kind && i.sem === x).sort(order(s)).map((i) => <Card key={i.id} i={i} s={s} marked={mark.includes(i.id)} noted={filled(noteOf(st, i)) > 0} bad={checks.some((c) => c.level === "error" && c.items?.includes(i.id))} onOpen={() => (i.open ? open(x, "course", i) : setSel(i.id))} />)}
                    <button className="add" onClick={() => open(x, kind)} aria-label={`${semName(x)} ${name} 추가`}><Plus /></button>
                  </Cell>;
                })}
                {ri === 0 && <td rowSpan={ROWS.length} className="after-col"><textarea aria-label="졸업 후 5년 계획" maxLength={3000} value={map.after} onChange={(e) => patchMap({ after: e.target.value })} placeholder={"졸업 후 5년 동안 어디에서 어떤 일을 하고 싶나요?\n\n예: 1년 차에는 데이터 분석 직무로 입사해 실무를 익히고, 3년 차에는 …"} /></td>}
              </tr>))}
            </tbody>
          </table>
        </div>
      </div>
      {add && <Drawer key={(add.replace?.id ?? "") + add.kind + (add.codes?.join() ?? "")} target={add} map={map} s={s} onSem={(sem) => setAdd({ ...add, sem })} onClose={() => setAdd(null)} />}
      {item && <Detail i={item} s={s} map={map} onClose={() => setSel(null)} />}
      {dlg === "paste" && <Paste map={map} onClose={() => setDlg(null)} />}
      {spread && <SpreadOver map={map} now={st.now} sem={spread} onClose={() => setSpread(null)} />}
      {dlg === "verify" && <Verify map={map} onClose={() => setDlg(null)} />}
      {dlg === "redraft" && <Redraft map={map} now={st.now} onClose={() => setDlg(null)} />}
      {dlg === "edit" && <EditInfo map={map} onRedraft={() => setDlg("redraft")} onClose={() => setDlg(null)} />}
      {dlg === "compare" && <CompareMapsModal onClose={() => setDlg(null)} />}
      {dlg === "delete" && <Modal title="로드맵 지우기" onClose={() => setDlg(null)}><p>‘{map.title}’의 계획을 지워요. 이수내역은 다른 로드맵에 그대로 남아요. 되돌릴 수 없어요.</p><div className="row"><button className="btn danger" onClick={() => { setDlg(null); void deleteMap(map.id).then(() => toast("로드맵을 지웠어요."), (e) => toast(e.message)); }}>로드맵 지우기</button><button className="btn" onClick={() => setDlg(null)}>그대로 두기</button></div></Modal>}
    </div>
  );
}
const RANK = { t1: 0, t2: 1, gen: 2, free: 3 };
const order = (s: Summary) => (a: Item, b: Item) => Number(!!a.open) - Number(!!b.open) || RANK[s.zoneOf.get(a.id)?.zone ?? "free"] - RANK[s.zoneOf.get(b.id)?.zone ?? "free"];

/** 여러 로드맵 사이를 오가며 별(★)로 대표 로드맵을 지정하고, 나란히 비교할 수 있는 상단 바 */
function MapStrip({ map, maps, onCompare }: { map: SavedMap; maps: SavedMap[]; onCompare: () => void }) {
  return (
    <section className="map-strip" aria-label="내 로드맵 목록">
      <div className="map-strip-list" role="tablist" aria-label="저장된 로드맵">
        {maps.map((m) => {
          const active = m.id === map.id;
          return (
            <div key={m.id} className={"map-pill" + (active ? " active" : "") + (m.rep ? " is-rep" : "")}>
              <button
                type="button"
                className={"pill-star" + (m.rep ? " on" : "")}
                aria-label={m.rep ? `${m.title} (대표 로드맵)` : `${m.title}을(를) 대표 로드맵으로 선정`}
                title={m.rep ? "대표 로드맵" : "클릭해서 대표 로드맵으로 선정"}
                onClick={() => { if (!m.rep) void setRep(m.id).catch((e) => toast((e as Error).message)); }}
              >
                {m.rep ? "★" : "☆"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={active}
                className="pill-open"
                onClick={() => setCur(m.id)}
              >
                <b>{m.title}</b>
                <small>{pairName(m)}</small>
              </button>
            </div>
          );
        })}
      </div>
      <div className="map-strip-actions">
        {maps.length >= 2 && (
          <button type="button" className="btn" onClick={onCompare}>내 로드맵 비교 ({maps.length})</button>
        )}
        <button type="button" className="btn quiet" onClick={() => go("new")}>
          {maps.length >= 2 ? "+ 새 로드맵" : "+ 비교할 새 로드맵 만들기"}
        </button>
      </div>
    </section>
  );
}

function MapHead({ map, maps, onDlg, onAdd }: { map: SavedMap; maps: SavedMap[]; onDlg: (d: Dlg) => void; onAdd: () => void }) {
  const copy = () => void createMap({ ...map, title: `${map.title} 사본`.slice(0, 60) }).then(() => toast("사본을 만들었어요. 비교하면서 마음껏 바꿔 보세요."), (e) => toast(e.message));
  return (
    <div className="map-head">
      <div>
        <div className="map-title-row">
          <Menu className="map-title" label={<><h1>{map.title}</h1><Down /></>}>
            {maps.map((m) => <button key={m.id} aria-current={m.id === map.id} onClick={() => setCur(m.id)}>{m.rep ? "★ " : ""}{m.title}{m.rep && <span className="tag">대표</span>}{m.public && <span className="tag line">공개</span>}</button>)}
            <hr /><button onClick={() => go("new")}>새 로드맵 만들기</button>
          </Menu>
          <button
            type="button"
            className={"rep-star" + (map.rep ? " on" : "")}
            aria-pressed={map.rep}
            onClick={() => { if (!map.rep) void setRep(map.id).catch((e) => toast((e as Error).message)); }}
            title={map.rep ? "현재 대표 로드맵이에요" : "클릭해서 대표 로드맵으로 선정"}
          >
            {map.rep ? "★ 대표 로드맵" : "☆ 대표로 선정"}
          </button>
        </div>
        <p className="map-sub">{map.career ? `${map.career} · ` : ""}{pairName(map)} <button className="link" onClick={() => onDlg("edit")}>진로·트랙 바꾸기</button></p>
      </div>
      <div className="row tools">
        <button className="btn quiet icon-text" onClick={undo} disabled={!canUndo()}><Undo />되돌리기</button>
        <button className="btn" onClick={() => onDlg("paste")}>성적표 올리기</button>
        <Menu label="더 보기">
          <button onClick={copy}>사본 만들기</button>
          {maps.length >= 2 && <button onClick={() => onDlg("compare")}>내 로드맵 나란히 비교</button>}
          {!map.rep && <button onClick={() => void setRep(map.id).catch((e) => toast(e.message))}>★ 대표 로드맵으로 정하기</button>}
          <button onClick={() => { if (!map.public) track("로드맵 공개"); patchMap({ public: !map.public }); toast(map.public ? "공개를 껐어요." : "익명으로 공개했어요. 성적과 이수 여부는 보이지 않아요."); }}>{map.public ? "공개 끄기" : "익명으로 공개하기"}</button>
          <button className="danger" onClick={() => onDlg("delete")}>로드맵 지우기</button>
        </Menu>
        <button className="btn main icon-text" onClick={onAdd}><Plus />항목 담기</button>
      </div>
    </div>
  );
}

function Checks({ list, now, onWhy, onFill, onSpread, onShow, onAdd, onDone }: { list: Check[]; now: string; onWhy: () => void; onFill: () => void; onSpread: (sem: string) => void; onShow: (c: Check) => void; onAdd: (c: Check) => void; onDone: (ids: string[]) => void }) {
  const [all, setAll] = useState(false);
  if (!list.length) return <p className="checks ok">졸업요건에 맞는 계획이에요. 학점, 필수 과목, 개설 학기를 모두 확인했어요. <button className="link" onClick={onWhy}>검사 근거 보기</button></p>;
  const errors = list.filter((c) => c.level === "error").length;
  return (
    <section className="checks" aria-label="확인할 것">
      <h2>확인할 것 {list.length}개{errors > 0 && <span className="tag bad">꼭 고칠 것 {errors}개</span>}</h2>
      <ul>{(all ? list : list.slice(0, 3)).map((c) => (
        <li key={c.id} className={c.level}><span className="lv">{c.level === "error" ? "고치기" : c.level === "warn" ? "확인" : "참고"}</span>
          <span className="tx">{c.text}</span>
          {c.items && <button className="link" onClick={() => onShow(c)}>위치 보기</button>}
          {c.id === "points" && <button className="link" onClick={onFill}>비교과 담기</button>}
          {c.id.startsWith("over") && c.sem! >= now && <button className="link" onClick={() => onSpread(c.sem!)}>다른 학기로 옮기기</button>}
          {c.codes && <button className="link" onClick={() => onAdd(c)}>과목 고르기</button>}
          {!!c.done?.length && <button className="link" onClick={() => onDone(c.done!)}>모두 이수로 표시</button>}
          {c.fix && <button className="link" onClick={() => moveItems(c.fix!.move, "옮겼어요.")}>{c.fix.label}</button>}
        </li>))}</ul>
      <div className="row">{list.length > 3 && <button className="link" onClick={() => setAll(!all)}>{all ? "접기" : `${list.length - 3}개 더 보기`}</button>}<button className="link" onClick={onWhy}>검사 근거 보기</button></div>
    </section>
  );
}

function Cell({ sem, kind, mob, state, onDrop, children }: { sem: string; kind: Kind; mob: boolean; state: string; onDrop: () => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const n = useRef(0);
  // 화면이 다시 그려지기 전에 빠르게 놓아도 받을 수 있게, 그려진 상태가 아니라 끌고 있는 항목을 직접 본다
  const ok = () => { const k = dragKind(); return !!k && rowOf(k) === kind; };
  return <td data-sem={sem} className={`cell ${state} ${mob ? "mob" : ""} ${over && (state === "ready" || state === "closed") ? "over" : ""}`}
    onDragEnter={() => { n.current++; setOver(true); }} onDragLeave={() => { if (--n.current <= 0) { n.current = 0; setOver(false); } }}
    onDragOver={(e) => { if (ok()) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); n.current = 0; setOver(false); if (ok()) onDrop(); }}><div className="cell-in">{children}</div></td>;
}

function Card({ i, s, onOpen, bad, marked, noted }: { noted: boolean; i: Item; s: Summary; onOpen: () => void; bad: boolean; marked: boolean }) {
  const z = s.zoneOf.get(i.id);
  const cls = i.kind === "course" ? "z-" + (z?.zone ?? "free") : "k-" + i.kind;
  const type = i.kind !== "course" ? "" : z?.zone === "free" || !z?.type ? "자유" : z.type;
  return (
    <div id={"i-" + i.id} className={`card ${cls}${i.done ? " done" : ""}${i.open ? " open" : ""}${bad ? " bad" : ""}${marked ? " marked" : ""}`} draggable onDragStart={(e) => startDrag(e, { id: i.id, kind: i.kind })}>
      {/* Firefox는 button 안에서 끌기를 시작하지 못해 div로 둔다 */}
      <div className="card-body" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}>
        <span className="card-title">{i.title}</span>
        <span className="card-meta">{i.kind === "course" ? <><i className="dot" />{type} {i.credits}{i.grade && <b>{i.grade}</b>}{noted && <em>기록</em>}</> : i.points ? `${i.points}pt` : i.credits ? `${i.credits}학점` : systemOf(i.title)?.credits ? "학점 미정" : ""}</span>
      </div>
      {!i.open && <input type="checkbox" checked={!!i.done} onChange={(e) => patchItem(i.id, { done: e.target.checked, grade: e.target.checked ? i.grade : undefined })} aria-label={`${i.title} ${i.kind === "course" ? "이수" : "완료"}`} />}
      <button type="button" className="card-del" onClick={(e) => { e.stopPropagation(); removeItem(i.id); }} aria-label={`${i.title} 빼기`} title="빼기">×</button>
    </div>
  );
}

function Detail({ i, s, map, onClose }: { i: Item; s: Summary; map: SavedMap; onClose: () => void }) {
  const z = s.zoneOf.get(i.id);
  const mods = [map.track1, map.track2].flatMap((t) => ix.tracks.get(t)?.modules.filter((m) => i.code && m.courses.includes(i.code)).map((m) => `${trackName(t)} ${m.name}`) ?? []);
  const slots = ix.slots(i.code);
  return (
    <Modal title={i.title} onClose={onClose}>
      {i.kind === "course" && <dl className="facts">
        <div><dt>이수구분</dt><dd>{z ? `${ZONE_LABEL[z.zone]}${z.type ? ` ${TYPE_LABEL[z.type]}` : ""}` : "자유선택"} · {i.credits}학점</dd></div>
        {i.code && !i.code.startsWith("X") && <div><dt>과목코드</dt><dd>{i.code}</dd></div>}
        {slots.length > 0 && <div><dt>학교 권장 학기</dt><dd>{slots.map(semName).join(", ")}</dd></div>}
        {ix.general.get(i.code ?? "")?.area && <div><dt>교양 영역</dt><dd>{ix.general.get(i.code!)!.area}</dd></div>}
        {i.code && ix.catalog.timetable && ix.course(i.code) && <div><dt>실제로 열린 학기</dt><dd>{ix.course(i.code).open?.join(", ") ?? "최근 2년 시간표에 없어요. 학과에 확인하세요."}</dd></div>}
        {mods.length > 0 && <div><dt>모듈</dt><dd>{mods.join(", ")}</dd></div>}
      </dl>}
      {i.kind === "system" && <SystemInfo i={i} />}
      <p className="flabel">학기 옮기기</p>
      <div className="sem-pick">{SEMS.map((x) => <button key={x} aria-pressed={x === i.sem} className={ix.isOpen(i.code, x) ? "" : "closed"} title={ix.isOpen(i.code, x) ? "" : "이 학기에는 열리지 않아요"} onClick={() => moveItems([{ id: i.id, sem: x }])}>{x}</button>)}</div>
      {i.code && ix.terms(i.code).length === 1 && <p className="muted small">{ix.terms(i.code)[0]}학기에만 열리는 과목이에요.</p>}
      <label className="pick"><input type="checkbox" checked={!!i.done} onChange={(e) => patchItem(i.id, { done: e.target.checked, grade: e.target.checked ? i.grade : undefined })} />{i.kind === "course" ? "이수했어요" : "완료했어요"}</label>
      <div className="two">
        {i.kind === "course" && <label className="field">성적<Grade i={i} /></label>}
        {i.kind === "extra" && <label className="field">인정 포인트<input type="number" min={0} max={300} value={i.points ?? ""} onChange={(e) => patchItem(i.id, { points: Math.max(0, Number(e.target.value)) || undefined })} /></label>}
        {(i.kind === "course" || (i.kind === "system" && i.credits > 0)) && <label className="field">인정 영역<select value={i.zone ?? ""} onChange={(e) => patchItem(i.id, { zone: (e.target.value || undefined) as Item["zone"] })}><option value="">자동으로 정하기</option>{(["t1", "t2", "gen", "free"] as const).filter((x) => x !== "t2" || map.track2).map((x) => <option key={x} value={x}>{x === "t1" ? trackName(map.track1) || "1트랙" : x === "t2" ? trackName(map.track2) : ZONE_LABEL[x]}</option>)}</select></label>}
        {z?.type === "선필교" && !ix.general.get(i.code ?? "")?.area && <label className="field">선택필수교양 영역<select value={i.area ?? ""} onChange={(e) => patchItem(i.id, { area: e.target.value || undefined })}><option value="">모르겠어요</option>{rules.areas.map((a) => <option key={a}>{a}</option>)}</select></label>}
      </div>
      {i.kind !== "course" && !i.open && <div className="note-line"><span><b>이 활동에서 한 일</b><small>맡은 일과 결과를 적어 두면 포트폴리오에 쓸 수 있어요.</small></span><NoteButton i={i} /></div>}
      {i.kind === "course" && !i.open && <div className="note-line"><span><b>이 과목에서 배운 것</b><small>과제, 막혔던 점, 시험을 적어 면접 노트로 모아요.</small></span><NoteButton i={i} /></div>}
      <div className="row"><button className="btn main" onClick={onClose}>확인</button><button className="btn danger-line" onClick={() => { removeItem(i.id); onClose(); }}>로드맵에서 빼기</button></div>
    </Modal>
  );
}
/** 학사제도가 뭐에 좋은지 알려 주고, 학점을 주는 제도면 받을 학점을 정하게 한다 */
function SystemInfo({ i }: { i: Item }) {
  const x = systemOf(i.title);
  if (!x) return null;
  return <div className="sys-info"><p>{x.good}</p><p className="muted small">{x.note}{x.url && <> · <a href={x.url} target="_blank" rel="noreferrer">학교 안내</a></>}</p>
    {x.credits && <><label className="inline">받을 학점 <CreditSelect name={i.title} range={x.credits} value={i.credits} onChange={(n) => setCredits(i, n)} /></label>
      <p className="muted small">정하면 졸업 학점에 더해요. 실제로 인정되는 학점과 전공인지 자유선택인지는 담당 부서에 확인하세요.</p></>}</div>;
}
export const CreditSelect = ({ name, range, value, onChange }: { name: string; range: [number, number]; value: number; onChange: (n: number) => void }) => (
  <select aria-label={`${name} 학점`} value={value} onChange={(e) => onChange(Number(e.target.value))}><option value={0}>아직 몰라요</option>{Array.from({ length: range[1] - range[0] + 1 }, (_, k) => range[0] + k).map((n) => <option key={n} value={n}>{n}학점</option>)}</select>
);
export const Grade = ({ i }: { i: Item }) => (
  <select aria-label={`${i.title} 성적`} value={i.grade ?? ""} onChange={(e) => patchItem(i.id, { grade: e.target.value || undefined, ...(e.target.value ? { done: true } : {}) })}><option value="">미입력</option>{[...Object.keys(rules.grades), "P"].map((g) => <option key={g}>{g}</option>)}</select>
);

function Redraft({ map, now, onClose }: { map: SavedMap; now: string; onClose: () => void }) {
  const [p1, setP1] = useState(""), [p2, setP2] = useState(""), [from, setFrom] = useState(now);
  const plan = map.items.filter((i) => i.kind === "course" && !i.done).length;
  const run = () => {
    const d = safeDraft(ix, { track1: map.track1, track2: map.track2, career: map.career, now: from, path1: p1, path2: p2, keep: map.items });
    if (!d.ok) { toast(`새 초안이 자동 검사를 통과하지 못해 지금 계획을 그대로 두었어요: ${d.blocked.join(", ")}`); return; }
    setItems(d.items, plan ? "남은 과목을 다시 골랐어요." : "남은 학기에 과목을 채웠어요."); track("초안 만들기"); onClose(); };
  return (
    <Modal title={plan ? "남은 과목 다시 고르기" : "남은 과목 채우기"} onClose={onClose}>
      <p>{pairName(map)}에 맞춰 {plan ? `아직 안 들은 과목 ${plan}개를 새로 골라요. 직접 담은 과목도 바뀌어요.` : "졸업까지 들을 과목을 골라요."} 이수한 과목과 비교과·스펙 쌓기는 그대로예요. 바로 되돌릴 수 있어요.</p>
      <label className="field">어느 학기부터 채울까요?<SemSelect label="시작 학기" value={from} onChange={setFrom} /></label>
      <PathPick id={map.track1} value={p1} onChange={setP1} /><PathPick id={map.track2} value={p2} onChange={setP2} />
      <div className="row"><button className="btn main" disabled={!map.track1} onClick={run}>{plan ? "다시 고르기" : "채우기"}</button></div>
      {!map.track1 && <p className="muted">제1트랙을 먼저 골라 주세요.</p>}
    </Modal>
  );
}
function EditInfo({ map, onRedraft, onClose }: { map: SavedMap; onRedraft: () => void; onClose: () => void }) {
  const [was] = useState([map.track1, map.track2]), changed = !!map.track1 && (was[0] !== map.track1 || was[1] !== map.track2), plan = map.items.some((i) => i.kind === "course" && !i.done);
  return (
    <Modal title="진로·트랙 바꾸기" onClose={onClose}>
      <label className="field">로드맵 이름<input maxLength={60} value={map.title} onChange={(e) => patchMap({ title: e.target.value })} /></label>
      <label className="field">희망 진로<input maxLength={60} value={map.career} onChange={(e) => patchMap({ career: e.target.value })} /></label>
      <label className="field">입학한 곳<UnitSelect value={map.goals.unit ?? ""} onChange={(v) => patchMap({ goals: { ...map.goals, unit: v } })} /></label>
      <label className="field">제1트랙<TrackSelect label="제1트랙" value={map.track1} onChange={(v) => patchMap({ track1: v, track2: v === map.track2 ? "" : map.track2 })} /></label>
      <label className="field">제2트랙<TrackSelect label="제2트랙" value={map.track2} not={map.track1} empty="없음" onChange={(v) => patchMap({ track2: v })} /></label>
      <Notices list={trackNotices(ix, { unit: map.goals.unit, track1: map.track1, track2: map.track2, items: map.items })} />
      {changed && <div className="ask-box" aria-live="polite"><b>트랙이 바뀌었어요. {plan ? "남은 과목도 새 트랙에 맞게 다시 고를까요?" : "새 트랙에 맞는 과목을 채워 드릴까요?"}</b>
        <div className="row"><button className="btn main" onClick={onRedraft}>네, {plan ? "다시 골라" : "채워"} 주세요</button><button className="btn" onClick={onClose}>아니요, 그대로 둘게요</button></div></div>}
      <label className="field">고른 이유<textarea rows={3} maxLength={500} value={map.goals.why ?? ""} onChange={(e) => patchMap({ goals: { ...map.goals, why: e.target.value } })} placeholder="상담 때 매번 설명하지 않도록 적어 두면 상담용 서식에 함께 나와요." /></label>
      <p className="muted">트랙을 바꾸면 이미 담은 과목의 인정 영역을 새 트랙 기준으로 다시 계산해요. 먼저 비교하려면 <a href="#/tracks/switch">트랙 바꿔보기</a>를 쓰세요.</p>
      {!changed && <div className="row"><button className="btn main" onClick={onClose}>확인</button></div>}
    </Modal>
  );
}
