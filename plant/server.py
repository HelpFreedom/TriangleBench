from collections import deque
from contextlib import closing, contextmanager
import argparse
import asyncio
import errno
import fcntl
import json
import os
import sys
import sqlite3
import signal
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import mimetypes

from factory.engine import Plant
from factory.handling import floor_data
from factory.scenarios import DURATION, NAMES
from factory.storage import Archive

WEB = Path(__file__).resolve().parent/"web"
PREVIEW_TICKS = 48


class StartupError(Exception):
    pass


@contextmanager
def shift_directory(directory):
    directory.mkdir(parents=True, exist_ok=True)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise StartupError(f"Смену в {directory.resolve()} уже открыл другой пульт. Для отдельной смены укажи другую папку --data.") from exc
        yield
    finally:
        os.close(fd)


async def replay_preview(archive, ticks):
    plant = Plant(archive, resume=True)
    plant.cold_boundary = True
    for _ in range(ticks):
        await plant.tick()
    return plant.checkpoint()


def check_journal(archive, saved, directory):
    """An older console could commit its initial preview before acquiring the port."""
    version_before = archive.db.execute("PRAGMA data_version").fetchone()
    last = archive.db.execute("SELECT seq,tick FROM receipts ORDER BY seq DESC LIMIT 1").fetchone()
    if last is None or (saved is not None and last[0] <= saved["seq"]):
        return
    mismatch = StartupError(
        f"Последняя запись журнала №{last[0]} опережает контрольную точку в {directory.resolve()}. "
        "Историю этой смены можно проверить по live.sqlite. Для отдельной смены укажи новую папку --data."
    )
    if not saved or saved["seq"] != 0 or saved["tick"] != 0 or not 0 < last[1] <= PREVIEW_TICKS:
        raise mismatch
    rows = "SELECT seq,tick,kind,entity,body FROM receipts ORDER BY seq"
    with closing(Archive(":memory:")) as scratch:
        scratch.checkpoint(saved)
        if not asyncio.run(replay_preview(scratch, last[1])):
            raise mismatch
        replayed = scratch.db.execute(rows).fetchall()
        if replayed != archive.db.execute(rows).fetchall():
            raise mismatch
        (restored,) = scratch.db.execute("SELECT body FROM checkpoint WHERE id=1").fetchone()

    # Keep the original checkpoint and every receipt before publishing the verified state.
    with tempfile.NamedTemporaryFile(dir=directory, prefix="before-recovery-", suffix=".sqlite",
                                     delete=False) as backup:
        name = backup.name
    with closing(sqlite3.connect(name)) as original:
        archive.db.backup(original)
    with archive.db:
        archive.db.execute("BEGIN IMMEDIATE")
        if archive.db.execute("PRAGMA data_version").fetchone() != version_before:
            raise StartupError("Хранилище изменилось во время восстановления. Закрой второй процесс и повтори запуск.")
        archive.db.execute("UPDATE checkpoint SET body=? WHERE id=1", (restored,))
    print(f"Восстановлен такт {last[1]}. Проверено записей: {len(replayed)}. Резервная копия: {name}", file=sys.stderr, flush=True)


class Console:
    def __init__(self, directory, archive, resume_clock=None):
        self.boot = str(time.monotonic_ns())
        self.history=deque(maxlen=96)
        self.port = None
        self.lock = threading.RLock()
        self.dir = directory
        self.saved = directory/"saved.sqlite"
        self.archive = archive
        self.running, self.speed, self.mode = True,1,"demo"
        self.until = None
        self.error = None
        clock_file=directory/"clock.json"
        if not resume_clock and clock_file.exists():
            resume_clock=json.loads(clock_file.read_text())
        if resume_clock:
            self.running,self.speed,self.mode,self.until = resume_clock
        saved = archive.read()
        check_journal(archive, saved, directory)
        self.plant = Plant(archive, resume=saved is not None)
        self.plant.cold_boundary = True
        if saved is None:
            asyncio.run(self.advance(PREVIEW_TICKS))
        if not self.plant.checkpoint():
            raise StartupError("SQLite занят другим писателем. Освободи хранилище и повтори запуск.")
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self.clock,daemon=True)
        self.thread.start()

    def persist_clock(self):
        tmp=self.dir/"clock.tmp"
        tmp.write_text(json.dumps([self.running,self.speed,self.mode,self.until]))
        os.replace(tmp,self.dir/"clock.json")

    async def advance(self,n):
        for _ in range(n):
            await self.plant.tick()
            frame=self.plant.frame()
            frame.pop("series")
            frame["log"]=[e for e in frame["log"] if e["tick"]==frame["tick"]]
            self.history.append(frame)
            self.plant.events.clear()
            if self.plant.restart_required:
                break
            if self.until is not None and self.plant.s["tick"] >= self.until:
                self.running = False
                self.persist_clock()
                break

    def clock(self):
        last = time.monotonic()
        credit = 0
        while not self.stop.wait(.035):
            with self.lock:
                if self.plant.restart_required and self.port is not None:
                    clock = json.dumps([self.running,self.speed,self.mode,self.until])
                    os.execv(sys.executable,[sys.executable,"-EsB",str(Path(__file__).resolve()),
                             "--port",str(self.port),"--data",str(self.dir.resolve()),"--resume-clock",clock])
                now = time.monotonic()
                credit += min(now-last,.25)*self.speed*2 if self.running else 0
                last = now
                if not self.running:
                    credit = 0
                count = min(20,int(credit))
                if count:
                    try:
                        asyncio.run(self.advance(count))
                    except Exception as e:
                        self.error = str(e)
                        self.running = False
                    credit -= count

    def journal(self,before,kind):
        kinds = ("incident",) if kind == "incident" else ("commission","incident","ship","output","order","return","cancel","fault","outage","closure","restart","failed","retry")
        latest = [e for e in reversed(self.archive.pending) if e["seq"] < before and e["kind"] in kinds][:81]
        if len(latest) < 81:
            marks = ",".join("?" for _ in kinds)
            rows = self.archive.db.execute(f"SELECT seq,tick,kind,entity,body FROM receipts WHERE seq<? AND kind IN ({marks}) ORDER BY seq DESC LIMIT ?",
                                           [before,*kinds,81-len(latest)])
            latest.extend(dict(seq=n,tick=t,kind=k,entity=e,data=json.loads(d)) for n,t,k,e,d in rows)
        return dict(events=latest[:80],more=len(latest)>80)

    def state(self):
        return dict(boot=self.boot,frame=self.plant.frame(),running=self.running,speed=self.speed,mode=self.mode,
                    until=self.until,error=self.error,hasSave=self.saved.exists())

    def reset(self, c):
        cfg = {**self.plant.s["config"],**{k:c[k] for k in ("seed","load","robots","scenario") if k in c}}
        cfg["seed"],cfg["load"],cfg["robots"] = int(cfg["seed"]),int(cfg["load"]),int(cfg["robots"])
        if cfg["scenario"] not in NAMES or not 1<=cfg["robots"]<=16 or not 1<=cfg["load"]<=5:
            raise ValueError("Проверь параметры смены")
        self.archive.lock(False)
        with self.archive.db:
            self.archive.db.execute("DELETE FROM receipts")
            self.archive.db.execute("DELETE FROM checkpoint")
        self.archive.pending.clear()
        self.history.clear()
        self.boot=str(time.monotonic_ns())
        self.plant = Plant(self.archive,cfg)
        self.plant.cold_boundary = True
        self.mode = c.get("mode","demo")
        self.until = DURATION[cfg["scenario"]] if self.mode=="trial" else None
        self.error = None
        self.plant.checkpoint()

    def control(self,c):
        action = c["action"]
        if action in ("pause","play"):
            self.running = action=="play" and (self.until is None or self.plant.s["tick"]<self.until)
        elif action == "step":
            self.running = False
            if self.until is None or self.plant.s["tick"]<self.until:
                asyncio.run(self.advance(1))
        elif action == "speed" and c["value"] in (1,2,5,10,50,100):
            self.speed = c["value"]
        elif action == "reset":
            self.reset(c)
            self.running = c.get("run",False)
        elif action == "save":
            if not self.plant.checkpoint():
                raise ValueError("Архив занят. Повтори сохранение после освобождения писателя")
            tmp = self.dir/"snapshot.tmp"
            with sqlite3.connect(tmp) as db:
                self.archive.db.backup(db)
                db.execute("CREATE TABLE IF NOT EXISTS playback(id INTEGER PRIMARY KEY,settings TEXT)")
                db.execute("INSERT OR REPLACE INTO playback VALUES(1,?)",(json.dumps([self.speed,self.mode,self.until]),))
            db.close()
            os.replace(tmp,self.saved)
        elif action == "load":
            if not self.saved.exists():
                raise ValueError("Нет сохранённой смены")
            self.archive.lock(False)
            self.archive.pending.clear()
            with sqlite3.connect(self.saved) as db:
                try:
                    settings=db.execute("SELECT settings FROM playback WHERE id=1").fetchone()
                except sqlite3.OperationalError:
                    settings=None
                db.backup(self.archive.db)
            db.close()
            self.history.clear()
            self.boot=str(time.monotonic_ns())
            self.plant = Plant(self.archive,resume=True)
            self.plant.cold_boundary = True
            self.running=False
            self.speed,self.mode,self.until=json.loads(settings[0]) if settings else (1,"demo",None)
        else:
            raise ValueError("Неизвестная команда")
        self.persist_clock()
        return self.state()

def serve(port, data, resume_clock=None):
    class Handler(BaseHTTPRequestHandler):
        def reply(self,status,body,mime):
            self.send_response(status)
            self.send_header("Content-Type",mime)
            self.send_header("Content-Length",str(len(body)))
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Cache-Control","no-cache")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError,ConnectionResetError):
                pass
        def obj(self,obj,code=200):
            self.reply(code,json.dumps(obj,ensure_ascii=False).encode(),"application/json; charset=utf-8")
        def do_GET(self):
            if self.headers.get("Host","").split(":")[0].lower() not in ("127.0.0.1","localhost"):
                return self.send_error(403)
            url = urlsplit(self.path).path
            if url == "/api/state":
                with console.lock:
                    data=console.state()
                    q=parse_qs(urlsplit(self.path).query)
                    since=q.get("since",[""])[0]
                    if since.isdecimal() and q.get("boot")==[console.boot]:
                        data["between"]=[f for f in console.history if int(since)<f["tick"]<data["frame"]["tick"]]
                self.obj(data)
            elif url == "/api/events":
                q=parse_qs(urlsplit(self.path).query)
                try:
                    before=min(2**63-1,int(q.get("before",[2**63-1])[0]))
                except ValueError:
                    return self.obj(dict(error="Номер события"),400)
                with console.lock:
                    self.obj(console.journal(before,q.get("kind",["all"])[0]))
            elif url == "/api/layout":
                self.obj(dict(**floor_data(),scenarios=NAMES))
            else:
                path = (WEB/(url.lstrip("/") or "index.html")).resolve()
                if WEB not in path.parents or not path.is_file():
                    self.send_error(404)
                else:
                    self.reply(200,path.read_bytes(),mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        def do_POST(self):
            if self.headers.get("Host","").split(":")[0].lower() not in ("127.0.0.1","localhost"):
                return self.send_error(403)
            if self.path != "/api/control":
                return self.send_error(404)
            origin=self.headers.get("Origin")
            if origin and origin != "http://"+self.headers.get("Host",""):
                return self.send_error(403)
            if self.headers.get_content_type()!="application/json":
                return self.send_error(415)
            try:
                length = int(self.headers.get("Content-Length","0"))
                if not 0<length<=8192:
                    raise ValueError("Размер команды")
                c=json.loads(self.rfile.read(length))
                with console.lock:
                    data=console.control(c)
                self.obj(data)
            except (ValueError,KeyError,TypeError) as e:
                self.obj(dict(error=str(e)),400)
        def log_message(self,*args):
            pass
    try:
        http = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE:
            raise StartupError(f"Порт {port} уже занят. Если завод уже работает, открой 127.0.0.1:{port} в браузере. "
                               "Для второго пульта укажи другой --port и отдельную папку --data.") from exc
        raise
    with http, shift_directory(data), closing(Archive(data / "live.sqlite")) as archive:
        console = Console(data, archive, resume_clock)
        signal.signal(signal.SIGTERM,lambda *_: threading.Thread(target=http.shutdown,daemon=True).start())
        console.port = http.server_port
        print(f"TriangleBench · http://127.0.0.1:{http.server_port}",flush=True)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            console.stop.set()
            console.thread.join()
            with console.lock:
                archive.lock(False)
                console.plant.checkpoint()
                console.persist_clock()

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--port",type=int,default=8640)
    p.add_argument("--data",type=Path,default=Path(".local"))
    p.add_argument("--resume-clock",help=argparse.SUPPRESS)
    a=p.parse_args()
    if not 0 <= a.port <= 65535:
        p.error("--port должен быть в пределах 0–65535")
    try:
        serve(a.port,a.data,json.loads(a.resume_clock) if a.resume_clock else None)
    except (StartupError, OSError, sqlite3.Error, ValueError) as exc:
        p.exit(1, f"TriangleBench · {exc}\n")
