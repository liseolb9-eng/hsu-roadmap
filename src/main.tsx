import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./styles.css";
import "./theme.css";
import { App } from "./App.tsx";
import { load } from "./store.ts";
void load();
createRoot(document.getElementById("root")!).render(<App />);
