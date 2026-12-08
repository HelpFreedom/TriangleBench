#!/usr/bin/env python3
import argparse
import asyncio
import copy
import json
import sys
import subprocess
from pathlib import Path
import tempfile

from factory.engine import Plant
from factory.scenarios import NAMES
from factory.storage import Archive

async def execute(archive, payload):
    plant = Plant(archive, payload.get("init"), payload.get("resume",False))
    plant.cold_boundary = bool(payload.get("handoff",False))
    samples, frames, replies = {}, [], []
    stride = int(payload.get("frames",0))
    def capture():
        f = plant.frame()
        # History accompanies live snapshots. Trace frames carry only new log records.
        f.pop("series")
        since = frames[-1]["seq"] if frames else 0
        f["log"] = [e for e in f["log"] if e["seq"] > since]
        f["seq"] = plant.s["seq"]
        frames.append(f)
    if stride:
        capture()
    for block in payload.get("program",[]):
        if "lock" in block:
            archive.lock(block["lock"])
        if "ops" in block:
            replies.append(await plant.request(block["ops"]))
        for _ in range(block.get("advance",0)):
            await plant.tick()
            if stride and plant.s["tick"] % stride == 0:
                capture()
        if block.get("checkpoint"):
            plant.checkpoint()
        if "sample" in block:
            samples[block["sample"]] = copy.deepcopy(plant.s)
    if not plant.checkpoint():
        raise RuntimeError("Архив остаётся занят")
    if stride and frames[-1]["tick"] != plant.s["tick"]:
        capture()
    return dict(protocol="TB/1",replies=replies,samples=samples,state=plant.s,frames=frames,events=plant.events)

async def stream(archive):
    plant = None
    for line in sys.stdin:
        message = json.loads(line)
        if plant is None:
            plant = Plant(archive,message.get("init"),message.get("resume",False))
        intermediate=[]
        for block in message.get("program",[]):
            if "ops" in block:
                await plant.request(block["ops"])
            for _ in range(block.get("advance",0)):
                await plant.tick()
                if message.get("timeline"):
                    f=plant.frame()
                    f["seq"]=plant.s["seq"]
                    f.pop("series");f["log"]=[e for e in f["log"] if e["tick"]==f["tick"]]
                    intermediate.append(f)
        if not plant.checkpoint():
            raise RuntimeError("Не удалось подтвердить состояние")
        frame = plant.frame()
        frame["seq"] = plant.s["seq"]
        if intermediate:frame["between"]=intermediate[:-1]
        print(json.dumps(frame,ensure_ascii=False,separators=(",",":")),flush=True)
        plant.events.clear()

def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode",choices=["batch","headless","stream"])
    p.add_argument("--db")
    p.add_argument("--resume",action="store_true",help="продолжить headless-смену из --db")
    p.add_argument("--seed",type=int,default=42)
    p.add_argument("--ticks",type=int,default=240)
    p.add_argument("--scenario",choices=NAMES,default="normal")
    a = p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        filename = a.db or tmp+"/plant.sqlite"
        beginning=0
        if a.mode=="headless":
            if a.ticks<0 or (a.resume and not a.db):
                p.error("Для продолжения нужен --db. Число тактов должно быть неотрицательным")
            existing=Archive(filename)
            try:
                saved=existing.read()
            finally:
                existing.close()
            if bool(saved)!=a.resume:
                p.error("Для непустого архива укажи --resume, для новой смены выбери новый файл")
            if saved:
                beginning=saved["tick"]
                a.scenario=saved["config"]["scenario"]
        if a.mode == "headless" and a.scenario == "restart" and a.ticks > 0:
            previous=beginning
            end=beginning+a.ticks
            stops=[n for n in range(57,end+1,120) if n>beginning]
            for boundary in sorted({*stops,end}):
                payload=dict(init=dict(seed=a.seed,scenario=a.scenario),resume=a.resume or previous>beginning,handoff=True,
                             program=[dict(advance=boundary-previous)])
                proc=subprocess.run([sys.executable,"-EsB",str(Path(__file__).resolve()),"batch","--db",filename],
                                    input=json.dumps(payload),text=True,capture_output=True,check=True)
                state=json.loads(proc.stdout)["state"]
                previous=boundary
            print(json.dumps({k:state[k] for k in ("tick","config","trips","counts","finished_orders")},separators=(",",":")))
            return
        db = Archive(filename)
        try:
            if a.mode == "stream":
                asyncio.run(stream(db))
                return
            payload = json.load(sys.stdin) if a.mode=="batch" else dict(resume=a.resume,init=dict(seed=a.seed,scenario=a.scenario),program=[dict(advance=a.ticks),dict(lock=False)])
            result = asyncio.run(execute(db,payload))
            if a.mode == "headless":
                s = result["state"]
                result = {k:s[k] for k in ("tick","config","trips","counts","finished_orders")}
            print(json.dumps(result,ensure_ascii=False,separators=(",",":")))
        finally:
            db.close()

if __name__ == "__main__":
    main()
