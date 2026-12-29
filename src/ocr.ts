const AT = "/assets/ocr";
const fail = "이미지를 읽지 못했어요. 성적 화면의 글자를 복사해 붙여 넣어 주세요.";

/** 작은 글자를 놓치지 않게 키우고 흑백으로 바꾼다. 어두운 화면 캡처는 뒤집는다 */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file).catch(() => { throw new Error("열 수 없는 이미지예요. PNG나 JPG로 올려 주세요."); });
  const k = Math.min(3, Math.max(1, 2400 / img.width), Math.sqrt(16e6 / (img.width * img.height)));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  const w = c.width, h = c.height, v = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] = p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114;
  const dark = sum / v.length < 110;
  // 옅은 표 배경과 선은 하얗게, 글자는 진하게 편다
  for (let i = 0; i < v.length; i++) v[i] = ((dark ? 255 - v[i] : v[i]) - 50) * 2.1;
  // 글자보다 훨씬 긴 가로줄과 세로줄은 표 선으로 보고 지운다. 선이 남으면 옆 글자와 붙어 읽힌다
  const wipe = (n: number, m: number, at: (a: number, b: number) => number, min: number) => { for (let a = 0; a < n; a++) for (let b = 0, from = 0; b <= m; b++) if (b === m || v[at(a, b)] > 215) { if (b - from > min) for (let x = from; x < b; x++) line[at(a, x)] = 1; from = b + 1; } };
  const line = new Uint8Array(v.length);
  wipe(h, w, (y, x) => y * w + x, w * 0.06); wipe(w, h, (x, y) => y * w + x, 26 * k);
  for (let i = 0; i < v.length; i++) p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = line[i] ? 255 : v[i];
  g.putImageData(d, 0, 0);
  return c;
}

/**
 * 브라우저 안에서만 성적표 이미지(스크린샷)의 글자를 읽는다.
 * 이미지는 서버로 보내지 않고, 필요한 파일도 외부 사이트가 아니라 우리 서버에서 처음 쓸 때만 받는다(tools/ocr_files.ts).
 */
export async function readTranscriptImage(file: File, onProgress?: (pct: number, status: string) => void): Promise<string> {
  onProgress?.(3, "이미지 준비 중…");
  const image = await prepare(file);
  const { createWorker, PSM } = await import("tesseract.js");
  let broken: (e: Error) => void = () => {};
  const dead = new Promise<never>((_, no) => { broken = no; });
  dead.catch(() => {});
  // 준비 단계에서 막히면 끝없이 기다리지 않고 알린다
  const timer = setTimeout(() => broken(new Error(fail)), 90_000);
  const made = createWorker(["kor", "eng"], 1, {
    workerPath: `${AT}/worker.min.js`, corePath: AT, langPath: AT, workerBlobURL: false,
    errorHandler: () => broken(new Error(fail)),
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(Math.min(99, Math.round(30 + m.progress * 69)), "성적표 글자 읽는 중…");
      else if (m.progress > 0) onProgress?.(Math.max(5, Math.round(m.progress * 30)), "글자 읽는 도구 준비 중…");
    },
  });
  try {
    const worker = await Promise.race([made, dead]);
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const { data } = await Promise.race([worker.recognize(image), dead]);
    onProgress?.(100, "읽기 완료");
    return data.text ?? "";
  } catch (e) {
    throw e instanceof Error && e.message ? e : new Error(fail);
  } finally {
    clearTimeout(timer);
    void made.then((w) => w.terminate(), () => {});
  }
}
