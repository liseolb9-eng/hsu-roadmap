import { emptyNote, type Note } from "../shared/note.ts";
import { NoteSheet } from "./Notes.tsx";

const SAMPLE: Note = {
  ...emptyNote("sample", "자료구조", "2-1"), insight: "빠른 코드는 문법보다 데이터에 맞는 구조를 고르는 데서 나온다.",
  works: [{ id: "1", kind: "프로젝트", title: "캠퍼스 길찾기 앱", what: "계단을 피하는 길을 찾으려고 지도를 그래프로 바꾸고 최단 경로를 구했다.", role: "4명 중 경로 탐색을 맡았다.", result: "길찾기 시간을 8초에서 0.3초로 줄였다.", link: "" }],
  troubles: [{ id: "1", problem: "건물이 200개를 넘자 길찾기에 8초가 걸렸다.", tried: "", fix: "우선순위 큐로 바꿔 0.3초로 줄였다.", learned: "고치기 전에 어디가 느린지 먼저 재야 한다." }],
};
/** 로드맵이 없을 때, 이 메뉴가 무엇을 해 주는지 예시와 함께 보여 준다 */
export function Intro({ page }: { page: "term" | "portfolio" }) {
  const term = page === "term";
  return (
    <div className="flow">
      <section className="ask intro-page" key={page}>
        <h1>{term ? "이번 학기에 할 일만 모아 봐요" : "졸업할 때 꺼내 쓸 기록을 만들어요"}</h1>
        <p className="lead">{term ? "지금 듣는 과목의 성적을 넣고, 과제와 시험에서 배운 것을 그때그때 적어 두는 곳이에요." : "과목과 활동에서 한 일을 적어 두면 취업용 포트폴리오와 면접 노트가 돼요. 상담용 로드맵도 여기서 뽑아요."}</p>
        <div className="ask-foot"><a className="btn main big" href="#/">로드맵 먼저 만들기</a></div>
        <p className="muted small">로드맵을 만들면 이 화면에 내 과목이 나와요. 질문 몇 개면 돼요.</p>
        <figure className="sample" aria-label="예시 화면"><figcaption>예시</figcaption>
          {term ? <table className="plain"><thead><tr><th>과목</th><th>성적</th><th>배운 것</th></tr></thead><tbody><tr><td>자료구조</td><td>A+</td><td><span className="btn small noted">기록 5/5</span></td></tr><tr><td>컴퓨터응용디자인</td><td>미입력</td><td><span className="btn small noted">기록 2/5</span></td></tr><tr><td>객체지향언어1</td><td>미입력</td><td><span className="btn small">기록하기</span></td></tr></tbody></table> : <NoteSheet n={SAMPLE} />}
        </figure>
      </section>
    </div>
  );
}
