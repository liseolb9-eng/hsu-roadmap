"""종합정보시스템의 공개 시간표(tools/timetable.json)로 교육과정 자료를 보강한다. build_catalog.py를 다시 돌린 뒤에 실행한다.

학교 홈페이지 과목표가 기준이고, 시간표로는 확인되는 것만 더한다.
- courses[].open : 최근 2년 가운데 실제로 열린 학기(예: "2026-1", 계절학기는 "2026-여름"). 없으면 열린 기록이 없는 과목
- general[].area : 선택필수교양 영역
- 임시 코드(X로 시작)를 진짜 코드로 바꾸기: 이름, 이수구분, 학기가 모두 맞고 2026년에 열린 과목만
- 홈페이지에 과목표가 없는 트랙: 2026년에 열린 과목으로 채우고 source를 "timetable"로 적는다
시간표에만 있고 과목표에 없는 과목은 이전 교육과정일 수 있어 더하지 않는다.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AREA = {"인문학": "인문", "사회과학": "사회", "자연과학 및 정보기술": "과학기술", "예술과 체육": "예술·스포츠", "융합교양": "융합"}


def norm(s):
    return re.sub(r"[\s·ㆍ&()\-_:,.]", "", s).upper().replace("Ⅰ", "1").replace("Ⅱ", "2")


def regular(s):
    """정규학기만 "2026-1" 꼴로"""
    return [f"{t[:4]}-{t[4]}" for t in s.split() if t[4] in "12"]


def main():
    cat = json.loads((ROOT / "data/catalog.json").read_text("utf8"))
    tt = json.loads((ROOT / "tools/timetable.json").read_text("utf8"))
    courses, swap = cat["courses"], {}
    for t in cat["tracks"]:
        rows = tt["tracks"].get(t["name"], {})
        for o in t["courses"]:
            if not o["code"].startswith("X"):
                continue
            c, terms = courses[o["code"]], {s[2] for s in o["slots"]}
            hit = [k for k, (ty, _, opened) in rows.items() if norm(tt["courses"][k][0]) == norm(c["name"]) and tt["courses"][k][1] == c["credits"] and o["type"] in ty.split() and "2026" in opened and (not regular(opened) or terms & {x[5] for x in regular(opened)})]
            if len(hit) == 1:
                swap[o["code"]] = hit[0]
        if t["source"] in ("none", "timetable") and rows:
            t["source"], t["courses"] = "timetable", []
            for k, (ty, years, opened) in rows.items():
                terms = [x[5] for x in regular(opened) if x.startswith("2026")]
                ys = "1234" if "전학년" in years else re.sub(r"\D", "", years)
                if terms and ty in ("전기", "전필", "전선") and ys:
                    courses.setdefault(k, dict(name=tt["courses"][k][0], credits=tt["courses"][k][1]))
                    t["courses"].append(dict(code=k, type=ty, slots=sorted({f"{y}-{s}" for y in ys for s in terms})))
            t["courses"].sort(key=lambda c: (c["slots"][0], c["type"], c["code"]))
    # 같은 임시 코드는 모든 트랙에서 함께 바꾼다
    for t in cat["tracks"]:
        for o in t["courses"]:
            o["code"] = swap.get(o["code"], o["code"])
        for m in t["modules"]:
            m["courses"] = [swap.get(c, c) for c in m["courses"]]
    for old, new in swap.items():
        courses.setdefault(new, courses[old])
        courses.pop(old)
    for k, c in courses.items():
        c.pop("open", None)
        if k in tt["courses"]:
            c["open"] = [f"{t[:4]}-{dict(zip('1234', ['1', '2', '여름', '겨울']))[t[4]]}" for t in tt["courses"][k][2].split()]
    for o in cat["general"]:
        if a := AREA.get(tt["areas"].get(o["code"], "")):
            o["area"] = a
    cat["courses"] = dict(sorted(courses.items()))
    cat["timetable"] = dict(collected=tt["collected"], url=tt["source"], terms=regular(" ".join(tt["terms"])))
    (ROOT / "data/catalog.json").write_text(json.dumps(cat, ensure_ascii=False, separators=(",", ":")), "utf8")
    left = [c for t in cat["tracks"] for c in t["courses"] if c["code"].startswith("X")]
    print(f"진짜 코드로 바꾼 과목 {len(swap)}개, 남은 임시 코드 {len(left)}개, 영역을 안 교양 {sum('area' in o for o in cat['general'])}개, 열린 기록이 있는 과목 {sum('open' in c for c in courses.values())}/{len(courses)}개")


main()
