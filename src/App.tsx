import { useEffect, useState } from "react";
import { api, current, hideCode, ix, load, loadLetters, newCode, removeAccount, resume, signOut, toast, undo, useStore } from "./store.ts";
import { Menu, Modal, go, useRoute } from "./ui.tsx";
import { Start } from "./Start.tsx";
import { Board } from "./Board.tsx";
import { Term } from "./Term.tsx";
import { Explore } from "./Explore.tsx";
import { Tracks } from "./Tracks.tsx";
import { Portfolio } from "./Portfolio.tsx";
import { Admin } from "./Admin.tsx";
import { AdvisorPage } from "./Advisor.tsx";
import { Intro } from "./Intro.tsx";
import { NotePage } from "./Notes.tsx";
import { rules } from "../shared/plan.ts";
import { trackStage } from "../shared/trackrules.ts";

const NAV = [["", "로드맵"], ["term", "이번 학기"], ["explore", "둘러보기"], ["tracks", "트랙 찾기"], ["portfolio", "포트폴리오"]];
const SAVE = { saved: "저장됨", saving: "저장 중", offline: "연결 끊김 · 다시 저장할게요" };

export function App() {
  const s = useStore();
  const [path] = useRoute();
  const [dlg, setDlg] = useState<"resume" | "delete" | null>(null);
  const page = path.split("/")[0];
  const signed = s.phase === "ready";
  // 다른 창에 있다 돌아오면 새 피드백이 왔는지 다시 본다
  useEffect(() => {
    if (!signed) return;
    const f = () => void loadLetters();
    f(); addEventListener("focus", f);
    return () => removeEventListener("focus", f);
  }, [signed, s.tag]);
  if (page === "admin") return <Admin />;
  if (page === "advisor") return <AdvisorPage />;
  const fresh = s.letters.some((l) => l.replied && !l.seen), ready = signed, mine = ready && trackStage(ix, s.now, current(s)) !== "find";
  // 기록은 로드맵과 따로 남으므로, 로드맵을 모두 지웠어도 면접 노트는 볼 수 있다
  const bare = !ready || !s.maps.length, kept = ready && s.notes.length > 0, note = path === "term/note";
  return (
    <>
      <header className="top">
        <a className="logo" href="#/"><span className="hsu" role="img" aria-label="한성대학교" /><b>진로로드맵</b></a>
        <nav aria-label="주 메뉴">{NAV.map(([p, n]) => <a key={p} href={"#/" + p + (p === "portfolio" && fresh ? "?form=plan" : "")} aria-current={page === p ? "page" : undefined}>{p === "tracks" && mine ? "내 트랙" : n}{p === "portfolio" && fresh && <i className="new-dot"><span>새 피드백</span></i>}</a>)}</nav>
        {ready ? (
          <div className="top-end">
            <span className={"save " + s.save} role="status">{SAVE[s.save]}</span>
            <Menu label="내 계정" className="btn quiet">
              <button onClick={() => void newCode().catch((e) => toast(e.message))}>이어하기 코드 새로 받기</button>
              <button onClick={() => setDlg("resume")}>다른 코드로 열기</button>
              <button onClick={() => void signOut().catch((e) => toast(e.message))}>이 기기에서 나가기</button>
              <button className="danger" onClick={() => setDlg("delete")}>내 데이터 모두 지우기</button>
            </Menu>
          </div>
        ) : <div className="top-end"><button className="btn quiet" onClick={() => setDlg("resume")}>이어하기 코드 입력</button></div>}
      </header>
      <main id="main">
        {s.phase === "loading" ? <p className="page muted">불러오는 중이에요.</p>
          : s.phase === "down" ? <div className="page"><h1>서버에 연결하지 못했어요</h1><p>인터넷 연결을 확인한 뒤 다시 불러와 주세요. 저장하지 못한 내용은 이 기기에 남아 있어요.</p><button className="btn main" onClick={() => void load()}>다시 불러오기</button></div>
          : bare && page === "" ? <Start /> : bare && (page === "term" || page === "portfolio") && !(kept && (note || page === "portfolio")) ? <Intro page={page} />
          : note ? <NotePage />
          : page === "" ? <Board /> : page === "new" ? <Start /> : page === "term" ? <Term /> : page === "explore" ? <Explore /> : page === "tracks" ? <Tracks /> : page === "portfolio" ? <Portfolio />
          : <div className="page"><h1>없는 화면이에요</h1><button className="btn" onClick={() => go("")}>로드맵으로 가기</button></div>}
      </main>
      <footer className="foot">
        <p>{rules.basis}. 개인의 졸업 판정은 학교 종합정보시스템과 학과 안내를 따르세요.</p>
        <p>{rules.sources.map(([n, u]) => <a key={u} href={u} target="_blank" rel="noreferrer">{n}</a>)}</p>
      </footer>
      {s.toast && <div className="toast" role="status">{s.toast.text}{s.toast.undo && <button onClick={undo}>되돌리기</button>}</div>}
      {s.code && ready && (
        <Modal title="이어하기 코드" onClose={hideCode}>
          <p>다른 기기에서 열거나 쿠키가 지워졌을 때 이 코드로 이어서 쓸 수 있어요. 이름과 학번은 받지 않으므로 코드를 잃어버리면 되찾을 수 없어요.</p>
          <p className="code">{s.code}</p>
          <div className="row"><button className="btn main" onClick={() => void navigator.clipboard.writeText(s.code!).then(() => toast("코드를 복사했어요."), () => toast("복사하지 못했어요. 코드를 직접 적어 두세요."))}>코드 복사</button></div>
        </Modal>
      )}
      {dlg === "resume" && <Resume onClose={() => setDlg(null)} />}
      {dlg === "delete" && (
        <Modal title="내 데이터 모두 지우기" onClose={() => setDlg(null)}>
          <p>로드맵 {s.maps.length}개와 이수내역 {s.record.length}개, 과목 기록 {s.notes.length}개, 교수님께 보낸 로드맵과 피드백 {s.letters.length}개를 서버에서 지워요. 되돌릴 수 없어요.</p>
          <div className="row"><button className="btn danger" onClick={() => void removeAccount().then(() => { setDlg(null); go(""); toast("모두 지웠어요."); }, (e) => toast(e.message))}>모두 지우기</button><button className="btn" onClick={() => setDlg(null)}>그대로 두기</button></div>
        </Modal>
      )}
    </>
  );
}
function Resume({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(""), [err, setErr] = useState("");
  return (
    <Modal title="이어하기 코드 입력" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); resume(code).then(() => { onClose(); go(""); }, (x) => setErr(x.message)); }}>
        <label className="field">코드 16자리<input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKMN-PQRS" autoComplete="off" /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn main" disabled={code.replace(/[^a-z0-9]/gi, "").length < 16}>이어서 하기</button></div>
      </form>
    </Modal>
  );
}
export { api };
