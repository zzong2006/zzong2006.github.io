"""Local-only writing comparison studio. Python 3.10+, standard library."""

import argparse
import hashlib
import json
import os
import threading
import uuid
import webbrowser
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent
FEEDBACK = BASE.parent / "feedback"
COMPARISONS = BASE.parent / "comparisons"
parser = argparse.ArgumentParser(description="문장 작업실을 이 컴퓨터에서 실행합니다.")
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--style", action="store_true", help="문단, 글 구성, A/B 검수 (기본)")
mode.add_argument("--draft", action="store_true", help="초기 문장 수정 기록 열기")
mode.add_argument("--review", action="store_true", help="초기 재검수 기록 열기")
parser.add_argument("--open", action="store_true", help="브라우저에서 열기")
parser.add_argument(
    "--check", action="store_true", help="저장된 검수 기록의 연결을 확인하고 종료"
)
args = parser.parse_args()
STYLE = not (args.draft or args.review)
REVIEW = not args.draft
PORT = int(
    os.getenv("STUDIO_PORT", "48330" if STYLE else "48328" if REVIEW else "48326")
)
HOST = f"127.0.0.1:{PORT}"
URL = "http://" + HOST
DATA = FEEDBACK / (
    "style-review.json" if STYLE else "review.json" if REVIEW else "edits.json"
)
lock = threading.Lock()
files = {
    "/": ("index.html", "text/html"),
    "/ui.js": ("ui.js", "text/javascript"),
    "/style.css": ("style.css", "text/css"),
}
if STYLE:
    files.update(
        {
            "/compare": ("compare.html", "text/html"),
            "/compare.js": ("compare.js", "text/javascript"),
            "/compare.css": ("compare.css", "text/css"),
        }
    )
    files.update(
        {
            "/flow": ("flow.html", "text/html"),
            "/flow.js": ("flow.js", "text/javascript"),
            "/flow.css": ("flow.css", "text/css"),
            "/flow-content": (FEEDBACK / "flow-content.json", "application/json"),
        }
    )
FLOW = FEEDBACK / "flow-reviews.json"
CHOICES = COMPARISONS / "compare-reviews.json"


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2).encode()


def persist(state, path=DATA):
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(encode(state))
    os.replace(tmp, path)


def flow_notes():
    return json.loads(FLOW.read_bytes()) if FLOW.exists() else {}


def comparisons():
    pairs = json.loads((COMPARISONS / "compare-content.json").read_bytes())
    for pair in pairs:
        pair["version"] = hashlib.sha256(encode(pair)).hexdigest()
    notes = json.loads(CHOICES.read_bytes()) if CHOICES.exists() else {}
    return pairs, notes


def save_choice(body):
    pairs, notes = comparisons()
    pair = next(p for p in pairs if p["id"] == field(body, "id", 120))
    prev = notes.get(pair["id"], {})
    if (
        pair["version"] != body["version"]
        or prev.get("revision", 0) != body["revision"]
        or prev.get("version", pair["version"]) != pair["version"]
    ):
        return 409, {"error": "비교 문항이나 선택이 바뀌었어요. 새로고침해 주세요."}
    choice = field(body, "choice", 10)
    if choice not in ("A", "B", "both", "neither", "skip"):
        raise ValueError()
    row = dict(
        pair,
        choice=choice,
        revision=body["revision"] + 1,
        updated=datetime.now(timezone.utc).isoformat(),
    )
    notes[pair["id"]] = row
    persist(notes, CHOICES)
    return 200, row


class PassageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pieces = []

    def handle_data(self, text):
        self.pieces.append(text)


def passage_index(source):
    # Same order and UTF-16 offsets as the reader's DOM. Omit review controls.
    text = bytearray()
    starts = []

    def append(key, title, value):
        if text:
            text.extend(b"\n\x00")
        starts.append((len(text) // 2, key, title))
        text.extend(value.encode("utf-16-le"))

    append("title", "제목", source["title"])
    for s in source["sections"]:
        parser = PassageText()
        parser.feed(s["html"])
        parser.close()
        append(s["id"], s["title"], s["title"] + "\n" + "".join(parser.pieces))
    return text, starts


def passage_info(key, value, index):
    text, starts = index
    start, end = value["start"], value["end"]
    if (
        type(start) is not int
        or type(end) is not int
        or not 0 <= start < end <= len(text) // 2
        or key != f"q{start}-{end}"
    ):
        raise ValueError()
    quote = text[start * 2 : end * 2].decode("utf-16-le")
    if not quote.strip() or quote != value["quote"]:
        raise ValueError()

    def section(pos):
        return next(
            (sid, title) for offset, sid, title in reversed(starts) if offset <= pos
        )

    first, a = section(start)
    last, b = section(end - 1)
    return dict(
        title=a if first == last else f"{a} ~ {b}",
        section=first,
        endSection=last,
        start=start,
        end=end,
        quote=quote,
    )


def save_flow(body):
    notes = flow_notes()
    key = field(body, "id", 120)
    source = next(
        r
        for r in json.loads((FEEDBACK / "flow-content.json").read_bytes())
        if r["id"] == key
    )
    if notes.get(key, {}).get("revision", 0) != body["revision"]:
        return 409, {
            "error": "다른 창에서 수정했어요. 메모를 복사한 뒤 새로고침해 주세요."
        }
    parts = body["parts"]
    allowed = {"all": "글 전체", **{s["id"]: s["title"] for s in source["sections"]}}
    if not isinstance(parts, dict):
        raise ValueError()
    clean = {}
    index = passage_index(source)
    for k, v in parts.items():
        note = field(v, "note", 2000)
        good, weak = v["good"] is True, v["weak"] is True
        if good or weak or note.strip():
            info = dict(title=allowed[k]) if k in allowed else passage_info(k, v, index)
            clean[k] = dict(**info, good=good, weak=weak, note=note)
    done = body["done"] is True
    if done and not clean:
        raise ValueError()
    row = dict(
        id=key,
        title=source["title"],
        source=source["url"],
        commit=source["commit"],
        parts=clean,
        done=done,
        revision=body["revision"] + 1,
        updated=datetime.now(timezone.utc).isoformat(),
    )
    notes[key] = row
    persist(notes, FLOW)
    return 200, row


def load():
    return json.loads(DATA.read_bytes())


def field(body, key, limit=12000):
    value = body[key]
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError(key)
    return value


def save(body):
    state = load()
    if body.get("add") is True:
        if REVIEW:
            raise ValueError()
        title = field(body, "title", 60).strip()
        original = field(body, "original")
        if not title or not original.strip():
            raise ValueError()
        row = dict(
            id=uuid.uuid4().hex,
            title=title,
            article="직접 추가한 문단",
            source="",
            original=original,
            revised=original,
            reason="",
            confirmed=False,
            revision=0,
        )
        state["items"].append(row)
    else:
        row = next(r for r in state["items"] if r["id"] == body["id"])
        if row["revision"] != body["revision"]:
            return 409, {
                "error": "다른 창에서 수정한 문단입니다. 작성한 내용을 복사한 뒤 새로고침하세요."
            }
        revised = field(body, "revised")
        reason = field(body, "reason", 2000)
        confirmed = body["confirmed"] is True
        if confirmed and (
            not revised.strip()
            or (not REVIEW and revised.strip() == row["original"].strip())
        ):
            raise ValueError()
        if REVIEW:
            decision = field(body, "decision", 20)
            if decision not in ("", "accepted", "rewrite") or confirmed != (
                decision == "accepted"
            ):
                raise ValueError()
            row["decision"] = decision
        row.update(
            revised=revised,
            reason=reason,
            confirmed=confirmed,
            revision=row["revision"] + 1,
        )
    row["updated"] = datetime.now(timezone.utc).isoformat()
    persist(state)
    return 200, row


class Studio(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data, mime="application/json"):
        if not isinstance(data, bytes):
            data = encode(data)
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'",
        )
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.reply(403, {})
        if self.path in files:
            name, mime = files[self.path]
            return self.reply(200, (BASE / name).read_bytes(), mime)
        if self.path == "/ready":
            return self.reply(200, b"zzong-studio-v1", "text/plain")
        if STYLE and self.path == "/notes":
            notes = {}
            for n, filename in enumerate(("edits.json", "review.json"), 1):
                path = FEEDBACK / filename
                if not path.exists():
                    continue
                for row in json.loads(path.read_bytes())["items"]:
                    if row["reason"].strip():
                        notes.setdefault(row["id"], []).append(
                            [n, row["reason"].strip()]
                        )
            return self.reply(200, notes)
        if STYLE and self.path == "/comparisons":
            with lock:
                pairs, notes = comparisons()
                return self.reply(200, dict(items=pairs, answers=notes))
        if STYLE and self.path == "/flow-notes":
            with lock:
                return self.reply(200, flow_notes())
        if self.path == "/edits":
            with lock:
                return self.reply(200, load())
        self.reply(404, {})

    def do_POST(self):
        flow = STYLE and self.path == "/flow-notes"
        compare = STYLE and self.path == "/comparisons"
        if (
            (self.path != "/edits" and not flow and not compare)
            or self.headers.get("Host") != HOST
            or self.headers.get("Origin") != URL
            or self.headers.get_content_type() != "application/json"
        ):
            return self.reply(403, {})
        try:
            length = int(self.headers["Content-Length"])
            if not 0 < length <= (2000000 if flow else 150000):
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError()
            with lock:
                status, row = (
                    save_choice(body)
                    if compare
                    else save_flow(body)
                    if flow
                    else save(body)
                )
        except (ValueError, TypeError, KeyError, StopIteration):
            return self.reply(400, {"error": "내용과 글자 수를 확인해 주세요."})
        except OSError:
            return self.reply(
                500, {"error": "파일 저장 실패. 디스크와 쓰기 권한을 확인해 주세요."}
            )
        self.reply(status, row)


def check_records():
    def index(rows, parent):
        by_id = {row["id"]: row for row in rows}
        if len(by_id) != len(rows):
            raise ValueError(f"{parent} 목록에 중복 ID가 있습니다.")
        for row in rows:
            if row.get(parent) and row[parent] not in by_id:
                raise ValueError(f"{row['id']}의 {parent}가 없습니다.")
        return by_id

    paragraphs = {}
    for filename in ("edits.json", "review.json", "style-review.json"):
        rows = json.loads((FEEDBACK / filename).read_bytes())["items"]
        paragraphs.update(index(rows, "reviewOf"))
        print(filename, len(rows))

    articles = index(
        json.loads((FEEDBACK / "flow-content.json").read_bytes()), "originalId"
    )
    for key, note in flow_notes().items():
        doc = articles[key]
        if note["id"] != key or note["commit"] != doc["commit"]:
            raise ValueError(f"{key}의 글 버전이 다릅니다.")
        sections = {s["id"] for s in doc["sections"]} | {"all"}
        text = passage_index(doc)
        for part, value in note["parts"].items():
            if part not in sections:
                passage_info(part, value, text)

    pairs, notes = comparisons()
    by_id = index(pairs, "followUpOf")
    for pair in pairs:
        if pair["sourceId"] not in paragraphs and pair["sourceId"] not in articles:
            raise ValueError(f"{pair['id']}의 출처가 없습니다.")
    for key, note in notes.items():
        if any(note[k] != v for k, v in by_id[key].items()):
            raise ValueError(f"{key}의 선택 당시 문항이 변경됐습니다.")
    print(
        f"글 {len(articles)}개, 비교 {len(pairs)}개, 응답 {len(notes)}개 연결 확인 완료"
    )


if __name__ == "__main__":
    if args.check:
        check_records()
        raise SystemExit
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Studio)
    except OSError as exc:
        parser.error(
            f"{URL} 실행 실패 ({exc}). 기존 작업실을 종료하거나 STUDIO_PORT를 바꿔 주세요."
        )
    with server:
        load()
        print(f"{URL}  |  {DATA}  |  종료 Ctrl+C", flush=True)
        if args.open:
            webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
