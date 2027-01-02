import { useEffect, useMemo, useState } from "react";
import { LETTER, homeName, homes, ownHomes, type Advisor, type Letter } from "../shared/advisor.ts";
import { trackRules } from "../shared/trackrules.ts";
import { api, loadLetters, seeLetter, toast, useStore, type SavedMap } from "./store.ts";

export const when = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };

/** 상담용 로드맵을 지도교수에게 보내고 피드백을 바로 본다 */
export function Consult({ map, name, setName, gpa, setAsk }: { map: SavedMap; name: string; setName: (v: string) => void; gpa: boolean; setAsk: (v: string) => void }) {
  const st = useStore(), [list, setList] = useState<Advisor[] | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const own = useMemo(() => ownHomes(map), [map.track1, map.track2]), last = st.letters[0];
  const [unitPick, setUnit] = useState<string | null>(null), [toPick, setTo] = useState<string | null>(null);
  useEffect(() => { api<{ list: Advisor[] }>("GET", "/advisors").then((d) => setList(d.list), (e) => setErr(e.message)); }, []);
  // 교수님이 답하면 새로고침하지 않아도 보이게 한다
  useEffect(() => {
    const f = () => { if (!document.hidden) void loadLetters(); };
    f(); const t = setInterval(f, 30_000);
    return () => clearInterval(t);
  }, []);
  // 지난번에 보낸 교수님이 있으면 그분을, 없으면 내 트랙이 속한 학부·학과를 먼저 고른다
  const unit = unitPick ?? list?.find((a) => a.id === last?.advisorId)?.unit ?? own[0]?.id ?? "";
  const here = (list ?? []).filter((a) => a.unit === unit), to = toPick ?? here.find((a) => a.id === last?.advisorId)?.id ?? "", pick = here.find((a) => a.id === to);
  const waiting = st.letters.find((l) => l.advisorId === to && !l.replied);
  const send = async () => {
    setBusy(true); setErr("");
    try {
      await api("POST", "/letters", { advisorId: to, name, gpa, now: st.now, title: map.title, career: map.career, track1: map.track1, track2: map.track2, items: map.items, after: map.after, why: map.goals.why, ask: map.goals.ask });
      await loadLetters();
      toast(`${pick!.name} 교수님께 보냈어요.`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="consult">
      {st.letters.length > 0 && <section className="replies" aria-label="지도교수 피드백"><h2>지도교수 피드백</h2><ul>{st.letters.map((l) => <Reply key={l.id} l={l} />)}</ul></section>}
      <section className="next-term" aria-label="교수님께 보내기">
        <div><h2>교수님께 보내기</h2><p className="muted small">아래 로드맵을 그대로 보내요. {st.now[0] === "1" ? "1학년은 희망 트랙의 팀상담 교수님을" : "배정받은 평생지도교수님을"} 고르세요. <a href={trackRules.sources.advisor[1]} target="_blank" rel="noreferrer">배정 규정</a></p></div>
        <div className="consult-fields">
          <label className="field">학부·학과<select value={unit} onChange={(e) => { setUnit(e.target.value); setTo(""); }}>
            <option value="">고르기</option>
            {own.length > 0 && <optgroup label="내 트랙이 속한 곳">{own.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</optgroup>}
            <optgroup label={own.length ? "다른 학부·학과" : "학부·학과"}>{homes.filter((h) => !own.includes(h)).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</optgroup>
          </select></label>
          <label className="field">지도교수<select value={to} disabled={!here.length} onChange={(e) => setTo(e.target.value)}>
            <option value="">{!unit ? "학부·학과를 먼저 고르세요" : list && !here.length ? "등록된 교수님이 없어요" : "교수님 고르기"}</option>
            {here.map((a) => <option key={a.id} value={a.id}>{a.name} 교수님{a.demo ? " (예시)" : ""}</option>)}
          </select></label>
          <label className="field">내 이름<input value={name} maxLength={LETTER.name} placeholder="홍길동" onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <label className="field">교수님께 여쭤볼 것 (선택)<textarea rows={2} maxLength={LETTER.ask} value={map.goals.ask ?? ""} placeholder="예: 3학년에 현장실습을 가도 졸업에 문제가 없을까요?" onChange={(e) => setAsk(e.target.value)} /></label>
        {list && unit && !here.length && <p className="note">{homeName(unit)} 교수님은 아직 등록되지 않았어요. ‘인쇄 / PDF 저장’으로 만든 파일을 메일로 보내 주세요.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn main" disabled={busy || !pick || !name.trim()} onClick={() => void send()}>{waiting ? "새 내용으로 다시 보내기" : "보내기"}</button>
          <span className="muted small">이름, 로드맵과 이수 과목{gpa ? ", 성적" : ""}이 이 교수님에게만 보여요.{gpa ? "" : " 성적은 빼고 보내요."}</span></div>
      </section>
    </div>
  );
}
function Reply({ l }: { l: Letter }) {
  // 처음 본 순간에만 ‘새 피드백’ 표시를 보여 주고 읽음으로 바꾼다
  const [fresh, setFresh] = useState(false);
  useEffect(() => { if (l.replied && !l.seen) { setFresh(true); seeLetter(l.id); } }, [l.replied, l.seen]);
  const drop = () => api("DELETE", `/letters/${l.id}`).then(loadLetters).then(() => toast(l.replied ? "기록을 지웠어요." : "보낸 로드맵을 거두었어요."), (e) => toast(e.message));
  return (
    <li>
      <div className="reply-top"><b>{l.advisor} 교수님</b><span className="muted small">{homeName(l.unit)} · {when(l.sent)}에 ‘{l.title}’ 보냄</span>{fresh && <span className="tag">새 피드백</span>}</div>
      {l.replied ? <><p className="pre reply-text">{l.reply}</p><small className="muted">{when(l.replied)}에 답하셨어요</small></> : <p className="muted">{l.opened ? "교수님이 읽으셨어요. 피드백을 기다리고 있어요." : "아직 읽지 않으셨어요."}</p>}
      <button className="link" onClick={() => void drop()}>{l.replied ? "기록 지우기" : "보내기 취소"}</button>
    </li>
  );
}
