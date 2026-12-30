import { pagesToText, type Page } from "../shared/layout.ts";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

/** 성적 화면을 인쇄해 저장한 PDF에서 글자를 그대로 꺼낸다. 브라우저 안에서만 읽고 서버로 보내지 않는다 */
export async function readPdf(file: File): Promise<string> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) throw new Error("PDF 파일만 읽을 수 있어요. 위 순서대로 PDF로 저장해 올려 주세요.");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  // 비밀번호를 묻는 창을 띄우지 않고 바로 알린다
  task.onPassword = () => { void task.destroy(); };
  try {
    const doc = await task.promise.catch(() => { throw new Error("열 수 없는 PDF예요. 비밀번호가 걸려 있으면 풀고 올려 주세요."); });
    if (doc.numPages > 20) throw new Error("쪽이 너무 많아요. 성적 화면만 저장한 PDF를 올려 주세요.");
    const pages: Page[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), { width, height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push({ width, words: items.flatMap((i) => { if (!("str" in i) || !i.str.trim()) return []; const h = i.height || Math.abs(i.transform[3]); return [{ text: i.str, x: i.transform[4], y: height - i.transform[5] - h, w: i.width, h }]; }) });
    }
    const text = pagesToText(pages);
    if (!text.trim()) throw new Error("글자가 들어 있지 않은 PDF예요. 사진이나 스캔이 아니라 성적 화면을 ‘PDF로 저장’한 파일을 올려 주세요.");
    return text;
  } finally { void task.destroy(); }
}
