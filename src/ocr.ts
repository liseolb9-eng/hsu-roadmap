/**
 * 브라우저 안에서만 성적표 이미지(스크린샷)의 글자를 읽는다.
 * 이미지는 서버로 보내지 않으며, tesseract.js 워커는 처음 사용할 때만 동적으로 불러온다.
 */
export async function readTranscriptImage(file: File, onProgress?: (pct: number, status: string) => void): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  onProgress?.(5, "문자 인식 준비 중…");
  const worker = await createWorker(["kor", "eng"], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") {
        onProgress?.(Math.min(99, Math.round(30 + m.progress * 69)), "성적표 글자 읽는 중…");
      } else if (m.progress > 0) {
        onProgress?.(Math.round(m.progress * 30), "언어 데이터 불러오는 중…");
      }
    },
  });
  try {
    const { data } = await worker.recognize(file);
    onProgress?.(100, "읽기 완료");
    return data.text ?? "";
  } finally {
    await worker.terminate();
  }
}
