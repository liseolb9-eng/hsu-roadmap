#!/usr/bin/env python3
"""한성대 홈페이지의 공개 교육과정 표를 읽어 data/catalog.json을 만듭니다.

매년 교육과정이 바뀌면:  python3 tools/build_catalog.py --refresh
외부 패키지 없이 python3와 curl만 사용합니다. 받은 페이지는 .cache/에 보관합니다.
"""
import concurrent.futures as cf, hashlib, html, json, re, subprocess, sys, time
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
BASE = "https://www.hansung.ac.kr"
REFRESH = "--refresh" in sys.argv

COLLEGES = {"ENG": "IT공과대학", "SOC": "미래융합사회과학대학", "DES": "디자인대학", "HUM": "크리에이티브인문예술대학", "CRE": "창의융합대학"}
# (단과대학, 이름, 소개 페이지, 교육과정 페이지)
def seq(college, site, items, d=2):
    return [(college, n, f"{site}/{i}", f"{site}/{i + d}") for n, i in items]
TRACKS = (
    seq("ENG", "Engineering", [("모바일소프트웨어트랙", 4887), ("빅데이터트랙", 4894), ("디지털콘텐츠·가상현실트랙", 4901), ("웹공학트랙", 4908), ("전자트랙", 4915), ("시스템반도체트랙", 4922), ("기계시스템디자인트랙", 4929), ("AI로봇융합트랙", 4936), ("산업공학트랙", 4992), ("응용산업데이터공학트랙", 5020)])
    + seq("SOC", "SclScn", [("국제무역트랙", 5260), ("글로벌비즈니스트랙", 5267), ("기업·경제분석트랙", 5274), ("경제금융투자트랙", 5281), ("공공행정트랙", 5295), ("법&정책트랙", 5303), ("부동산트랙", 5313), ("스마트도시·교통계획트랙", 5321), ("기업경영트랙", 5328), ("비즈니스애널리틱스트랙", 5336), ("회계·재무경영트랙", 5344)])
    + seq("DES", "Design", [("패션마케팅트랙", 5103), ("패션디자인트랙", 5110), ("패션크리에이티브디렉션트랙", 5117), ("미디어디자인트랙", 5124), ("시각디자인트랙", 5145), ("영상·애니메이션디자인트랙", 5131), ("UX/UI디자인트랙", 5173), ("인테리어디자인트랙", 5159), ("VMD·전시디자인트랙", 5152), ("게임그래픽디자인트랙", 5166), ("뷰티디자인매니지먼트학과", 5180)])
    + seq("HUM", "HmnArt", [("영미문화콘텐츠트랙", 5641), ("영미언어정보트랙", 5577), ("한국어교육트랙", 5584), ("역사문화큐레이션트랙", 5627), ("역사콘텐츠트랙", 5634), ("지식정보문화트랙", 5613), ("디지털인문정보학트랙", 5620), ("동양화전공", 5648), ("서양화전공", 5655), ("한국무용전공", 5662), ("현대무용전공", 5669), ("발레전공", 5676)])
    + seq("CRE", "CreCon", [("문학문화콘텐츠학과", 2768)], 3)
    + seq("CRE", "CreCon", [("AI응용학과", 2777), ("융합보안학과", 2787), ("미래모빌리티학과", 2796), ("창업트랙", 7498)])
)
GENERAL = {"교양필수": "LibArt/5417", "선택필수교양": "LibArt/5432", "일반교양": "LibArt/5437"}

# 학교 페이지가 표 대신 그림으로 올려 둔 트랙. 그림을 보고 옮겨 적었고, 과목코드가 없어 직접 붙인 임시 코드(X…)를 씁니다.
FROM_IMAGE = {
    "기계시스템디자인트랙": ("XMD", [("창의적기계설계", "전기", "1-1 1-2"), ("재료역학", "전필", "2-1"), ("공업수학", "전선", "2-1"), ("열역학", "전필", "2-2"), ("CAD기초", "전필", "2-2"), ("유체역학", "전필", "3-1"), ("기계설계", "전선", "3-1"), ("CAD응용", "전필", "3-1"), ("기계제작법", "전선", "3-2"), ("응용기계설계", "전선", "3-2"), ("CAE설계해석", "전선", "3-2"), ("기계실험및측정", "전선", "4-1"), ("기계시스템디자인캡스톤디자인", "전필", "4-1"), ("기계재료학", "전선", "4-2"), ("엔지니어링디자인", "전선", "4-2")]),
    "AI로봇융합트랙": ("XRB", [("로봇공학기초", "전기", "1-1 1-2"), ("동역학", "전필", "2-1"), ("프로그래밍기초", "전필", "2-1"), ("로봇선형대수", "전선", "2-2"), ("AI로봇 프로그래밍응용", "전필", "2-2"), ("기구학", "전선", "3-1"), ("자동제어", "전선", "3-1"), ("계측제어", "전필", "3-1"), ("진동학", "전선", "3-2"), ("AI수치해석응용", "전선", "3-2"), ("로봇메카트로닉스", "전필", "3-2"), ("AI로봇비전시스템", "전선", "4-1"), ("AI로봇융합캡스톤디자인", "전필", "4-1"), ("재난 및 안전과 로봇", "전선", "4-2"), ("AI로봇응용실습", "전선", "4-2")]),
}
TYPE = {"전공기초": "전기", "전공필수": "전필", "전공선택": "전선", "교양필수": "교필", "선택필수교양": "선필교", "일반교양": "일교", "전선(상호)": "전선"}


def fetch(path, suffix="/subview.do"):
    f = CACHE / (path.replace("/", "_") + ".html")
    if f.exists() and f.stat().st_size > 5000 and not REFRESH:
        return f.read_text("utf8", "ignore")
    r = subprocess.run(["curl", "-sSLf", "--retry", "3", "--retry-all-errors", "--retry-delay", "2", "--max-time", "25", "-A", "Mozilla/5.0", f"{BASE}/{path}{suffix}"], capture_output=True)
    if r.returncode:
        raise SystemExit(f"{path} 받기 실패: {r.stderr.decode()[:200]}")
    CACHE.mkdir(exist_ok=True)
    f.write_bytes(r.stdout)
    time.sleep(0.3)
    return r.stdout.decode("utf8", "ignore")


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def table(t):
    out = []
    for tr in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", t):
        td = [clean(x) for x in re.findall(r"(?s)<t[dh][^>]*>(.*?)</t[dh]>", tr)]
        if len(td) >= 7 and re.match(r"^\d$", td[0]) and td[1] in "12" and td[5].isdigit():
            out.append(dict(slot=f"{td[0]}-{td[1]}", type=TYPE.get(td[2], td[2]), code=td[3], name=td[4], credits=int(td[5])))
    return out


def modules(t):
    if "hsu-mc" not in t:
        return [], [], []
    t = re.sub(r'onclick="[^"]*"', "", t)
    mods, extra = [], []
    for a in re.findall(r'(?s)<article class="modcard".*?</article>', t):
        cs = []
        for li in re.findall(r'(?s)<li class="course">(.*?)</li>', a):
            yr = clean(re.search(r'(?s)class="yr">(.*?)</span>', li).group(1))
            req = clean(re.search(r'(?s)class="req[^>]*>(.*?)</span>', li).group(1))
            m = re.search(r"artclList\.do#(\w+)-\d+", li)
            name = clean(re.sub(r'(?s)<span class="(?:yr|req)[^>]*>.*?</span>', "", li))
            cs.append((m.group(1) if m else None, name))
            extra.append((m.group(1) if m else None, name, yr, TYPE.get(req, req)))
        comps = re.search(r'(?s)<div class="comps">(.*?)</div>', a)
        mods.append(dict(id=clean(re.search(r'(?s)class="mcode[^>]*>(.*?)</span>', a).group(1)), name=clean(re.search(r"(?s)<h4>(.*?)</h4>", a).group(1)),
                         kind=clean(re.search(r'(?s)class="ttag[^>]*>(.*?)</span>', a).group(1)), topics=[clean(x) for x in re.findall(r"(?s)<span>(.*?)</span>", comps.group(1))] if comps else [], _c=cs))
    paths = []
    for c in re.split(r'<div class="combo">', t)[1:]:
        ids = lambda s: [clean(x).split(" ")[0] for x in re.findall(r'(?s)<div class="fmod[^>]*>(.*?)<small', s)]
        main, _, more = c.partition('class="cblock"')
        paths.append(dict(career=clean(re.search(r'(?s)class="cname">(.*?)</div>', c).group(1)), core=ids(main), plus=ids(more)))
    return mods, paths, extra


HEADS = ["소개", "교육목표", "목표양성인력", "졸업후진로", "전공역량", "연계트랙", "필수교과목", "주요교과목", "자격증", "기타"]
def intro(t):
    t = re.sub(r"(?s)<(script|style|header|nav)\b.*?</\1>", "", t)
    t = t[t.find("_JW_"):]
    t = re.sub(r"(?i)</(tr|p|li|div|h\d|dt|dd|t[dh])>|<br[^>]*>", "\n", t)
    sec, cur = {}, None
    for l in (clean(x) for x in t.split("\n")):
        if "개인정보처리방침" in l:
            break
        k = l.replace(" ", "")
        h = next((h for h in HEADS if k.endswith(h) and len(k) <= len(h) + 4), None)
        if h:
            cur = h
        elif l and cur:
            sec.setdefault(cur, []).append(l)
    jobs = []
    for l in sec.get("졸업후진로", []):
        l = re.sub(r"^[^:]{2,14}:\s*|^\[[^\]]*\]\s*|^주요 직업\s*", "", l)
        if re.match(r"^\d+\. .*분야$", l):
            continue
        jobs += [j.strip(" .-∙·*") for j in re.split(r"[,，]\s*(?![^(]*\))", l)]
    jobs = [re.sub(r"\s*등$", "", j) for j in jobs]
    certs = [re.sub(r"^[-∙·\s]+", "", c) for c in sec.get("자격증", []) if "관련 자격" not in c]
    return [j for j in dict.fromkeys(jobs) if 1 < len(j) <= 32 and j not in ("IT", "게임", "영화", "방송", "제조", "금융", "인사", "전략", "로봇")][:16], certs[:8]


def main():
    paths = sorted({p for t in TRACKS for p in t[2:]} | set(GENERAL.values()))
    with cf.ThreadPoolExecutor(3) as ex:
        pages = dict(zip(paths, ex.map(fetch, paths)))
    lists = {}
    for p in paths:
        for m in re.findall(r"/(curriculum/\w+/\d+)/artclList\.do", pages[p]):
            if "hsu-mc" in pages[p]:
                lists.setdefault(p, m)
    courses, tracks, gen = {}, [], {}

    def add(row, bag):
        c = courses.setdefault(row["code"], dict(name=row["name"], credits=row["credits"]))
        c["credits"] = row["credits"]
        e = bag.setdefault(row["code"], dict(code=row["code"], type=row["type"], slots=[]))
        if row["slot"] not in e["slots"]:
            e["slots"] = sorted(e["slots"] + [row["slot"]])

    def code_for(name, code):
        """코드가 비었거나 코드 칸에 다른 값(수업방식)이 들어간 표를 위한 임시 코드"""
        if code and re.match(r"^[A-Z]{1,4}[0-9A-Z]{4,}$", code):
            return code
        for k, v in courses.items():
            if v["name"].replace(" ", "") == name.replace(" ", ""):
                return k
        return "XN" + hashlib.md5(name.replace(" ", "").encode()).hexdigest()[:6].upper()  # 이름이 같으면 해마다 같은 코드

    for p in GENERAL.values():
        for r in table(pages[p]):
            add(r, gen)
    for i, (col, name, ip, cp) in enumerate(TRACKS):
        bag, source = {}, "table"
        mods, combos, extra = modules(pages[cp])
        rows = table(fetch(lists[cp], "/artclList.do")) if cp in lists else table(pages[cp])
        for r in rows:
            r["code"] = code_for(r["name"], r["code"])
            add(r, bag)
        if name in FROM_IMAGE:
            pre, items = FROM_IMAGE[name]
            source = "image"
            for n, (cn, ty, slots) in enumerate(items, 1):
                for s in slots.split():
                    add(dict(code=f"{pre}{n:04d}", name=cn, credits=3, type=ty, slot=s), bag)
        by_name = {courses[c]["name"].replace(" ", ""): c for c in bag}
        for code, cn, yr, ty in extra:  # 목록 표에는 없고 모듈 안에만 있는 과목
            m = re.match(r"^(\d)-(\d)(?:·(\d))?", yr)
            if (code in bag) or cn.replace(" ", "") in by_name or not m or ty not in ("전기", "전필", "전선"):
                continue
            code = code_for(cn, code)
            for s in filter(None, m.groups()[1:]):
                add(dict(code=code, name=cn, credits=courses.get(code, {}).get("credits", 3), type=ty, slot=f"{m.group(1)}-{s}"), bag)
            by_name[cn.replace(" ", "")] = code
        for m in mods:
            m["courses"] = list(dict.fromkeys(c for c in ((code if code in bag else by_name.get(cn.replace(" ", ""))) for code, cn in m.pop("_c")) if c))
        jobs, certs = intro(pages[ip])
        tracks.append(dict(id=f"T{i + 1:02d}", name=name, college=col, source="none" if not bag else source, url=f"{BASE}/{cp}/subview.do", jobs=jobs, certs=certs,
                           courses=sorted(bag.values(), key=lambda c: (c["slots"][0], c["type"], c["code"])), modules=mods, paths=combos))
    used = {c["code"] for t in tracks for c in t["courses"]} | set(gen)
    out = dict(updated=date.today().isoformat(), colleges=COLLEGES, courses={k: v for k, v in sorted(courses.items()) if k in used}, general=sorted(gen.values(), key=lambda c: (c["type"], c["slots"][0], c["code"])), tracks=tracks)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/catalog.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf8")
    print(f"과목 {len(out['courses'])}개, 트랙 {len(tracks)}개")
    for t in tracks:
        cr = lambda ty: sum(courses[c["code"]]["credits"] for c in t["courses"] if c["type"] in ty)
        print(f"{t['id']} {t['name']:<16} {t['source']:<6} 기초{cr(['전기']):>3} 필수{cr(['전필']):>3} 선택{cr(['전선']):>4} 모듈{len(t['modules'])} 진로조합{len(t['paths'])} 직업{len(t['jobs'])} 자격{len(t['certs'])}")


main()
