import { useEffect, useState } from "react";
import { api, current, hideCode, ix, load, loadLetters, loginStudent, newCode, registerStudent, removeAccount, resume, signOut, toast, undo, useStore } from "./store.ts";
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

const NAV = [["", "로드맵"], ["term", "이번 학기"], ["explore", "로드맵 광장"], ["tracks", "트랙 찾기"], ["portfolio", "포트폴리오"]];
const SAVE = { saved: "저장됨", saving: "저장 중", offline: "연결 끊김 · 다시 저장할게요" };

export function App() {
  const s = useStore();
  const [path] = useRoute();
  const [dlg, setDlg] = useState<"login" | "register" | "delete" | null>(null);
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
            <Menu label={s.studentId ? `학번 ${s.studentId}` : "내 계정"} className="btn quiet">
              {!s.studentId && <button onClick={() => setDlg("register")}>학번으로 계정 연결</button>}
              <button onClick={() => setDlg("login")}>다른 학번으로 로그인</button>
              {!s.studentId && <button onClick={() => void newCode().catch((e) => toast(e.message))}>이어하기 코드 새로 받기</button>}
              <button onClick={() => void signOut().then(() => { go(""); toast("로그아웃했어요."); }, (e) => toast(e.message))}>로그아웃</button>
              <button className="danger" onClick={() => setDlg("delete")}>내 데이터 모두 지우기</button>
            </Menu>
          </div>
        ) : <div className="top-end"><button className="btn main" onClick={() => setDlg("login")}>학번 로그인</button></div>}
      </header>
      <main id="main">
        {s.phase === "loading" ? <p className="page muted">불러오는 중이에요.</p>
          : s.phase === "down" ? <div className="page"><h1>서버에 연결하지 못했어요</h1><p>인터넷 연결을 확인한 뒤 다시 불러와 주세요. 저장하지 못한 내용은 이 기기에 남아 있어요.</p><button className="btn main" onClick={() => void load()}>다시 불러오기</button></div>
          : bare && page === "" ? <Start onLogin={() => setDlg("login")} /> : bare && (page === "term" || page === "portfolio") && !(kept && (note || page === "portfolio")) ? <Intro page={page} />
          : note ? <NotePage />
          : page === "" ? <Board /> : page === "new" ? <Start onLogin={() => setDlg("login")} /> : page === "term" ? <Term /> : page === "explore" ? <Explore /> : page === "tracks" ? <Tracks /> : page === "portfolio" ? <Portfolio />
          : <div className="page"><h1>없는 화면이에요</h1><button className="btn" onClick={() => go("")}>로드맵으로 가기</button></div>}
      </main>
      <footer className="foot">
        <p>{rules.basis}. 개인의 졸업 판정은 학교 종합정보시스템과 학과 안내를 따르세요.</p>
        <p>{rules.sources.map(([n, u]) => <a key={u} href={u} target="_blank" rel="noreferrer">{n}</a>)}</p>
      </footer>
      {s.toast && <div className="toast" role="status">{s.toast.text}{s.toast.undo && <button onClick={undo}>되돌리기</button>}</div>}
      {s.code && ready && !s.studentId && (
        <Modal title="이어하기 코드" onClose={hideCode}>
          <p>비로그인 상태로 시작했어요. 다른 기기에서도 쓰려면 학번·비밀번호로 계정을 연결하거나 아래 코드를 보관해 주세요.</p>
          <p className="code">{s.code}</p>
          <div className="row">
            <button className="btn main" onClick={() => { hideCode(); setDlg("register"); }}>학번으로 연결하기</button>
            <button className="btn" onClick={() => void navigator.clipboard.writeText(s.code!).then(() => toast("코드를 복사했어요."), () => toast("복사하지 못했어요. 코드를 직접 적어 두세요."))}>코드 복사</button>
          </div>
        </Modal>
      )}
      {(dlg === "login" || dlg === "register") && <AuthModal initialMode={dlg} onClose={() => setDlg(null)} />}
      {dlg === "delete" && (
        <Modal title="내 데이터 모두 지우기" onClose={() => setDlg(null)}>
          <p>로드맵 {s.maps.length}개와 이수내역 {s.record.length}개, 과목 기록 {s.notes.length}개, 교수님께 보낸 로드맵과 피드백 {s.letters.length}개를 서버에서 지워요. 되돌릴 수 없어요.</p>
          <div className="row"><button className="btn danger" onClick={() => void removeAccount().then(() => { setDlg(null); go(""); toast("모두 지웠어요."); }, (e) => toast(e.message))}>모두 지우기</button><button className="btn" onClick={() => setDlg(null)}>그대로 두기</button></div>
        </Modal>
      )}
    </>
  );
}
function AuthModal({ initialMode, onClose }: { initialMode: "login" | "register"; onClose: () => void }) {
  const s = useStore();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [studentId, setStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const linkingGuest = mode === "register" && s.phase === "ready" && !s.studentId;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (mode === "login") {
        await loginStudent(studentId, password);
        toast(`학번 ${studentId.trim()}으로 로그인했어요.`);
      } else {
        await registerStudent(studentId, password);
        toast(linkingGuest ? `현재 로드맵을 학번 ${studentId.trim()} 계정에 연결했어요.` : `학번 ${studentId.trim()} 등록을 마쳤어요.`);
      }
      onClose();
      go("");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="한성 진로로드맵 로그인" onClose={onClose}>
      <div className="chips auth-tabs" role="group" aria-label="로그인 방식">
        <button type="button" aria-pressed={mode === "login"} onClick={() => { setMode("login"); setErr(""); }}>로그인</button>
        <button type="button" aria-pressed={mode === "register"} onClick={() => { setMode("register"); setErr(""); }}>{linkingGuest ? "현재 로드맵에 학번 연결" : "처음 이용 (학번 등록)"}</button>
      </div>
      <p className="muted small">
        {mode === "login"
          ? "이 앱에서 정한 비밀번호로 로그인해요. 학교 포털 비밀번호가 아니에요."
          : linkingGuest
            ? "지금까지 만든 로드맵을 학번에 연결해요. 이 앱에서만 쓸 비밀번호를 정하고, 학교 포털 비밀번호는 넣지 마세요."
            : "학번과 이 앱에서만 쓸 비밀번호(4자 이상)를 정해 주세요. 학교 포털 비밀번호는 넣지 마세요."}
      </p>
      <form className="auth-form" onSubmit={(e) => void submit(e)}>
        <label className="field">학번
          <input
            autoFocus
            inputMode="numeric"
            maxLength={12}
            value={studentId}
            onChange={(e) => setStudentId(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="예: 2612345"
            autoComplete="username"
          />
        </label>
        <label className="field">비밀번호
          <input
            type="password"
            maxLength={100}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호 입력 (4자 이상)"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row">
          <button className="btn main" disabled={busy || studentId.length < 6 || password.length < 4}>
            {busy ? "처리 중…" : mode === "login" ? "로그인" : linkingGuest ? "학번 연결하기" : "학번 등록하고 시작"}
          </button>
        </div>
      </form>
      <details className="auth-legacy">
        <summary>예전 이어하기 코드(16자리)로 열기</summary>
        <form className="auth-legacy-form" onSubmit={(e) => { e.preventDefault(); setErr(""); resume(code).then(() => { onClose(); go(""); }, (x) => setErr((x as Error).message)); }}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKMN-PQRS" autoComplete="off" aria-label="이어하기 코드 16자리" />
          <button className="btn" disabled={code.replace(/[^a-z0-9]/gi, "").length < 16}>열기</button>
        </form>
      </details>
    </Modal>
  );
}
export { api };
