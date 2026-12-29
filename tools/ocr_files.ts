import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** 성적표 이미지 읽기(tesseract.js)에 필요한 파일. 외부 사이트에서 받지 않고 우리 서버에서 함께 내보낸다 */
const DIR = "assets/ocr";
const FILES = [
  "tesseract.js/dist/worker.min.js",
  ...["", "-simd", "-relaxedsimd"].map((k) => `tesseract.js-core/tesseract-core${k}-lstm.wasm.js`),
  ...["kor", "eng"].map((l) => `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`),
];
const at = (f: string) => new URL(`../node_modules/${f}`, import.meta.url);
const name = (f: string) => f.split("/").at(-1)!;
export function ocrFiles(): Plugin {
  return {
    name: "ocr-files",
    generateBundle() { for (const f of FILES) this.emitFile({ type: "asset", fileName: `${DIR}/${name(f)}`, source: readFileSync(at(f)) }); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const f = FILES.find((x) => req.url?.split("?")[0] === `/${DIR}/${name(x)}`);
        if (!f) return next();
        res.setHeader("Content-Type", f.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        res.end(readFileSync(at(f)));
      });
    },
  };
}
