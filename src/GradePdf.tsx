import { useState } from "react";
import { readPdf } from "./pdf.ts";
import { toast } from "./store.ts";

/** 성적표를 PDF로 저장하는 방법과 올리기 버튼. 파일은 브라우저 안에서만 읽고, 꺼낸 글자만 onText로 넘긴다 */
export function GradePdf({ onText }: { onText: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const open = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { onText(await readPdf(file)); } catch (e) { toast((e as Error).message || "파일을 읽지 못했어요."); } finally { setBusy(false); }
  };
  return (
    <div className="grade-pdf">
      <ol className="how">
        <li>컴퓨터의 크롬에서 <a href="https://info.hansung.ac.kr" target="_blank" rel="noreferrer">종합정보시스템</a>에 로그인해요.</li>
        <li><b>성적 → 성적조회(누적)</b>을 열어요.</li>
        <li><b>Ctrl+P</b>(맥은 <b>⌘P</b>)를 누르고, 대상을 <b>PDF로 저장</b>으로 바꿔 저장해요.</li>
        <li>저장한 파일을 아래에서 올려요.</li>
      </ol>
      <label className="btn main">
        {busy ? "읽는 중…" : "성적표 PDF 올리기"}
        <input type="file" accept="application/pdf,.pdf" hidden disabled={busy} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <p className="muted small">파일은 이 기기에서만 읽고 서버로 보내지 않아요.</p>
    </div>
  );
}
