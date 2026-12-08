"""Serve recorded factory states over loopback; official scores come from the supplied report."""
import errno
import json
import mimetypes
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from .reports import META, html_report

UI = Path(__file__).resolve().parent / "ui"
WEB = UI.parents[1] / "plant/web"


def open_viewer(port):
    requested = 8641 if port is None else port
    if not 0 <= requested <= 65535:
        raise ValueError("Порт должен быть от 0 до 65535")
    try:
        return ThreadingHTTPServer(("127.0.0.1", requested), BaseHTTPRequestHandler)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE or port is not None:
            raise
        return ThreadingHTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler)


def check_side(side):
    if not isinstance(side, dict) or side.get("format") != "trianglebench.result/1":
        raise ValueError("Требуется результат отдельного испытания")
    if not isinstance(side.get("summary"), dict) or not isinstance(side.get("trials"), dict):
        raise ValueError("В записи отсутствуют результаты испытания")
    return side


def read_match(path):
    record = json.loads(path.read_text(encoding="utf-8"))
    if record.get("format") != "trianglebench.match/1" or len(record.get("sides", [])) != 2:
        raise ValueError("Требуется запись матча двух версий")
    return [check_side(side) for side in record["sides"]]


def read_side(path):
    return check_side(json.loads(path.read_text(encoding="utf-8")))


def compatible(sides):
    left, right = [side["trials"].get("standard") for side in sides]
    if not left or not right or not left.get("frames") or not right.get("frames"):
        return False
    ticks = [f["tick"] for f in left["frames"]]
    other_ticks = [f["tick"] for f in right["frames"]]
    fields = ("seed", "ticks", "inputDigest", "revision", "profile", "restart")
    if ticks != other_ticks or any(left[k] != right[k] for k in fields):
        raise ValueError("Для сравнения нужны одинаковые входы, ревизия и такты")
    return True


def serve(server, sides, *, practice=False):
    paired = compatible(sides)
    legacy = paired and sides[0]["trials"]["standard"]["revision"] == "shift/1.0"
    lock = threading.RLock()

    class Handler(BaseHTTPRequestHandler):
        def local(self):
            return self.headers.get("Host", "").split(":")[0].lower() in ("127.0.0.1", "localhost")

        def reply(self, body, mime, attachment=None):
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            if attachment:
                self.send_header("Content-Disposition", f'attachment; filename="{attachment}"')
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def obj(self, value, filename=None):
            self.reply(json.dumps(value, ensure_ascii=False).encode(), "application/json", filename)

        def do_GET(self):
            if not self.local():
                return self.send_error(403)
            path = urlsplit(self.path).path
            with lock:
                if path == "/api/match":
                    return self.obj(dict(sides=sides, canLive=False, practice=practice,
                                         compatible=paired, fields=META))
                if not practice and path == "/export/result.json":
                    return self.obj({"format": "trianglebench.match/1", "sides": sides}, "TriangleBench.json")
                if not practice and path == "/export/result.html":
                    return self.reply(html_report(sides).encode(), "text/html; charset=utf-8", "TriangleBench.html")
            if path == "/api/layout":
                root, name = UI, "legacy/layout.json" if legacy else "layout.json"
            elif path in ("/", "/compare.js", "/compare.css"):
                root, name = UI, path[1:] or "index.html"
            elif legacy and path in ("/world.js", "/signals.js"):
                root, name = UI / "legacy", path[1:]
            else:
                root, name = WEB, path.lstrip("/")
            file = (root / name).resolve()
            if root not in file.parents or not file.is_file():
                return self.send_error(404)
            self.reply(file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")

        def do_POST(self):
            origin = self.headers.get("Origin")
            if not self.local() or (origin and origin != "http://" + self.headers["Host"]):
                return self.send_error(403)
            if practice or self.path != "/api/metadata":
                return self.send_error(404)
            if self.headers.get_content_type() != "application/json":
                return self.send_error(415)
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= 8192:
                    raise ValueError
                data = json.loads(self.rfile.read(length))
                i = data["side"]
                if type(i) is not int or i not in (0, 1):
                    raise ValueError
                name = data.get("name", "").strip()[:100]
                values = {k: str(v)[:150] for k, v in data.get("metadata", {}).items()
                          if k in META and v not in ("", None)}
                with lock:
                    if name:
                        sides[i]["name"] = name
                    sides[i]["metadata"] = values
            except (KeyError, ValueError, TypeError, AttributeError):
                return self.send_error(400)
            self.obj({"ok": True})

        def log_message(self, *args):
            pass

    server.RequestHandlerClass = Handler
    print(f"TriangleBench · http://127.0.0.1:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
