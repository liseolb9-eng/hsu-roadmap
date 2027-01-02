import { useEffect, useMemo, useState } from "react";
import { LETTER, homeName, type Inbox, type LetterDoc } from "../shared/advisor.ts";
import { summarize } from "../shared/plan.ts";
import { semName } from "../shared/types.ts";
import { when } from "./Consult.tsx";
import { Plan } from "./Portfolio.tsx";
import { ApiError, api, ix, pairName, type SavedMap } from "./store.ts";
import { Empty } from "./ui.tsx";

interface Box { name: string; unit: string; demo: boolean; list: Inbox[] }
interface Opened { id: string; name: string; title: string; sent: number; reply: string; replied: number; doc: LetterDoc }

/** 교수님 화면. 받은 로드맵을 읽고 피드백을 적는다 */
export function AdvisorPage() {
  const [box, setBox] = useState<Box | null>(null), [boot, setBoot] = useState(true), [code, setCode] = useState(""), [err, setErr] = useState(""), [open, setOpen] = useState<Opened | null>(null);
  const load = () => api<Box>("GET", "/advisor").then(setBox);
  const fail = (e: Error) => { setErr(e.message); if (e instanceof ApiError && e.status === 401) { setBox(null); setOpen(null); } };
  useEffect(() => { load().catch(() => {}).finally(() => setBoot(false)); }, []);
  const show = (id: string) => { setErr(""); return api<Opened>("POST", `/advisor/letters/${id}/open`).then((o) => { setOpen(o); scrollTo(0, 0); return load(); }).catch((e) => { setOpen(null); fail(e); return load().catch(() => {}); }); };
  if (boot) return null;
  if (!box) return <main className="page admin-login"><h1>교수님 화면</h1><form onSubmit={(e) => { e.preventDefault(); setErr(""); api("POST", "/advisor/login", { code }).then(load).catch(fail); }}><label className="field">교수님 코드<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKMN-PQRS" autoComplete="off" /></label>{err && <p className="err" role="alert">{err}</p>}<button className="btn main">들어가기</button></form><p className="muted">학교 담당자에게 받은 16자리 코드예요. 학생이 보낸 로드맵을 보고 피드백을 적을 수 있어요.</p></main>;
  const wait = box.list.filter((l) => !l.replied).length;
  return (
    <main className="page advisor">
      <div className="page-head no-print"><div><h1>{box.name} 교수님{box.demo && <span className="tag line">예시</span>}</h1><p className="muted">{homeName(box.unit)} · {wait ? `피드백을 기다리는 학생 ${wait}명` : "기다리는 학생이 없어요"}</p></div>
        <div className="row">{!open && <button className="btn" onClick={() => void load().catch(fail)}>새로 온 것 보기</button>}<button className="btn quiet" onClick={() => void api("POST", "/advisor/end").then(() => { setBox(null); setOpen(null); setCode(""); }, fail)}>나가기</button></div></div>
      {err && <p className="err no-print" role="alert">{err}</p>}
      {open ? <Read key={open.id + open.sent} o={open} onBack={() => setOpen(null)} onSaved={() => void load().catch(fail)} onStale={() => void show(open.id)} />
        : box.list.length ? <ul className="inbox">{box.list.map((l) => <li key={l.id}><button onClick={() => void show(l.id)}><span><b>{l.name}</b> {semName(l.now)}</span><span>{l.career || "진로 탐색 중"} · {pairName(l)}</span><small>{when(l.sent)} 도착 · {l.replied ? "피드백 보냄" : l.opened ? "읽음, 피드백 전" : "새로 왔어요"}</small></button></li>)}</ul>
          : <Empty>아직 학생이 보낸 로드맵이 없어요.</Empty>}
    </main>
  );
}
function Read({ o, onBack, onSaved, onStale }: { o: Opened; onBack: () => void; onSaved: () => void; onStale: () => void }) {
  const [text, setText] = useState(o.reply), [done, setDone] = useState(o.replied), [saved, setSaved] = useState(o.reply), [err, setErr] = useState("");
  const d = o.doc, map = useMemo(() => ({ id: o.id, title: o.title, career: d.career, track1: d.track1, track2: d.track2, items: d.items, after: d.after, goals: { why: d.why, ask: d.ask }, version: 0, rep: false, public: false, badge: "" }) as SavedMap, [o]), s = useMemo(() => summarize(ix, map), [map]);
  const send = () => { setErr(""); api<{ replied: number }>("POST", `/advisor/letters/${o.id}/reply`, { reply: text, sent: o.sent }).then((r) => { setDone(r.replied); setSaved(text.trim()); setText(text.trim()); onSaved(); }, (e) => { setErr(e.message); if (e instanceof ApiError && e.status === 409) setTimeout(onStale, 1500); }); };
  return (
    <>
      <div className="no-print"><button className="link" onClick={() => { if (text.trim() === saved || confirm("적던 피드백을 보내지 않고 나갈까요?")) onBack(); }}>← 받은 목록으로</button></div>
      {d.ask && <section className="note no-print"><b>{o.name} 학생의 질문</b><p className="pre">{d.ask}</p></section>}
      <div className="sheet-wrap"><Plan map={map} name={o.name} gpa={d.gpa} s={s} now={d.now} /></div>
      <section className="next-term no-print" aria-label="피드백 적기">
        <label className="field">{o.name} 학생에게 피드백<textarea rows={5} maxLength={LETTER.reply} value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 3학년 2학기에 과목이 많으니 하나를 4학년으로 옮겨 보세요." /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn main" disabled={!text.trim() || text.trim() === saved} onClick={send}>{done ? "고쳐 보내기" : "피드백 보내기"}</button>{done > 0 && text.trim() === saved && <span role="status">{when(done)}에 보냈어요. 학생이 바로 볼 수 있어요.</span>}</div>
      </section>
    </>
  );
}
