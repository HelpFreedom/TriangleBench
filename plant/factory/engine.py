from collections import Counter, defaultdict
from itertools import combinations
from math import ceil, dist, pi
from .handling import Handling, belt_section, deck, home, store_port
from .traffic import admission, cycles, wait_graph

from .layout import BELTS, CAPACITY, NODES, RECIPES, HOMES, LOAD_PORTS, RADIUS, edge, route, heading, position, turn_delta
from .operations import Operations
from .scenarios import inputs

class Plant(Handling, Operations):
    def __init__(self, archive, config=None, resume=False):
        self.archive = archive
        self.events = []
        self.cold_boundary = False
        self.restart_required = False
        if resume:
            saved = archive.read()
            if not saved:
                raise ValueError("Контрольная точка отсутствует")
            self.restore(saved)
            return
        config = {"seed":42,"load":1,"robots":6,"automatic":True,"dispatch":True,"scenario":"normal", **(config or {})}
        if not 1 <= config["robots"] <= 16 or not 1 <= config["load"] <= 5:
            raise ValueError("Недопустимые параметры смены")
        fleet = {}
        for i in range(config["robots"]):
            start = ("assembly","charge")[i] if i<2 else HOMES[i]
            fleet[f"R{i+1:02}"] = dict(node=start,to=None,step=0,travel=0,home=HOMES[i],
                yaw=0,distance=0,plan=[],battery=96-i*2,down=0,wait=0,mode="idle",standby=i<2,
                blockedBy=[],wanted=[],goal=None,returning=None)
        self.s = dict(version=2,motion={},armMotion={},armPose={},witness={},joining=[],moves=[],pendingMotion=False,zoneRequests={},config=config,tick=0,seq=0,serial=0,items={},received={},orders={},
                claims={},robots=fleet,machines={m:dict(down=0,active=False,cycles=0) for m in RECIPES},
                jobs={},done={},tools=5,belts={},power={},capacity=18,reserve=60,outage=0,
                lanes={},zones={},closed={},charger=None,log=[],series=[],trips=0,
                counts=dict(lost=0,repeat=0,consistency=0), expected=0,observed_lanes={},
                last_issues=[],ship_ticks=[],finished_orders=0,tracked={},operation_keys={})

    def restore(self, saved):
        self.s = saved
        for job in saved["jobs"].values():
            job["left"] = RECIPES[job["machine"]][2]
        saved["serial"] = max((int(k) for k in saved["items"]),default=0)
        saved.setdefault("tracked",{k:v["sku"] for k,v in saved["items"].items()})
        saved.setdefault("operation_keys",{})
        if saved["version"] == 1:
            self.upgrade_floor(saved)
        saved.setdefault("zoneRequests",{})
        for n in saved["tracked"].keys()-saved["items"].keys():
            saved["motion"].pop(n,None)
        if saved["version"] != 2:
            raise ValueError("Неподдерживаемый формат состояния")

        self.observe()

    def upgrade_floor(self,s):
        # Preserve material ownership, elapsed edge distance, receipts and production progress.
        s.update(version=2,motion={},armMotion={},armPose={},witness={},joining=[],moves=[],pendingMotion=False,zoneRequests={})
        # A floor change is an explicit commissioning boundary, recorded per vehicle.
        # The old file remains readable as a checkpoint; obsolete lane grants cannot travel with it.
        s["lanes"],s["zones"],s["observed_lanes"],s["charger"]={},{},{},None
        for i,(name,r) in enumerate(s["robots"].items()):
            source=dict(node=r["node"],to=r["to"],step=r["step"],travel=r["travel"])
            r.update(node=HOMES[i],to=None,step=0,travel=0,wait=0,mode="idle",home=HOMES[i],
                     yaw=0,distance=0,plan=[],blockedBy=[],wanted=[],goal=None,returning=None)
            self.record("commission",name,source=source,berth=r["node"])
        slots=Counter()
        for j in s["jobs"].values():
            m=j["machine"];j["slot"]=slots[m];slots[m]+=1
        from .handling import feeder,fixture,arm_path,section
        for k,item in s["items"].items():
            place=item["place"]
            if place.startswith("belt:"):
                b=s["belts"][k]
                xyz=belt_section(b["line"],0,b["step"]/b["length"])[-1][1];visible=True
            elif place.startswith("agv:"):
                xyz=deck(s["robots"][place[4:]]);visible=True
            elif place.startswith("job:"):
                j=s["jobs"][place[4:]];m=j["machine"];i=j["items"].index(item["id"])
                xyz=fixture(m,j["slot"],i)
                if m=="assembly":
                    phase=max(0,min(1,(7-j["left"]-2*i)/2))
                    if phase<.28:xyz=feeder(j["slot"],i)
                    elif phase<.79:xyz=section(arm_path(j["slot"],i),phase,phase)[0][1]
                    if 0<phase<1:s["armPose"][str(j["slot"])]=xyz
                visible=True
            else:
                xyz=store_port(place,item["sku"]);visible=False
            item["pose"]=[*xyz,int(visible)]
            s["witness"][k]=[place,xyz]
            if place.startswith("agv:") and place[4:] not in s["claims"]:
                s["robots"][place[4:]]["returning"]=item["id"]

    def checkpoint(self):
        stationary = {k:i for k,i in self.s["items"].items() if not i["place"].startswith("agv:")}
        return self.archive.checkpoint({**self.s, "items":stationary})

    def record(self, kind, entity, **data):
        s = self.s
        s["seq"] += 1
        rec = dict(seq=s["seq"],tick=s["tick"],kind=kind,entity=entity,data=data)
        self.events.append(rec)
        self.archive.append(rec)
        if kind in ("supply","belt","arrive","start","finish","abort","output","pickup","ship","return"):
            s["moves"].append([kind,entity,data])
        if kind in ("supply","output"):
            s["expected"] += 1
            number=str(data["item"])
            s["tracked"][number]=data["sku"]
            key=kind+"/"+str(data.get("key",data.get("job")))
            if key in s["operation_keys"]:
                self.incident("repeat",entity,"Повтор подтверждённой операции",item=data["item"])
            s["operation_keys"][key]=data["item"]
        if kind == "finish":
            s["expected"] -= len(data["items"])
            for number in data["items"]:
                s["tracked"].pop(str(number),None)
                s["witness"].pop(str(number),None)
        if kind == "ship":
            s["expected"] -= 1
            s["tracked"].pop(str(data["item"]),None)
            s["witness"].pop(str(data["item"]),None)
            s["trips"] += 1
            s["ship_ticks"].append(s["tick"])
            if s["orders"][data["order"]]["status"] == "done":
                s["finished_orders"] += 1
        if kind == "enter":
            previous = s["observed_lanes"].get(data["edge"])
            if previous and previous != entity:
                self.incident("consistency",entity,"Конфликт допуска на участок",edge=data["edge"],robots=[previous,entity])
            s["observed_lanes"][data["edge"]] = entity
        if kind == "leave" and s["observed_lanes"].get(data["edge"]) == entity:
            del s["observed_lanes"][data["edge"]]
        if kind in ("commission","incident","ship","output","order","return","cancel","fault","outage","closure","restart","failed","retry"):
            s["log"].append(rec)
            s["log"] = s["log"][-120:]

    def incident(self, category, entity, message, **data):
        self.s["counts"][category] += 1
        self.record("incident",entity,category=category,message=message,**data)

    def observe(self):
        s = self.s
        issues = {}
        owners = {}
        for r,c in s["claims"].items():
            n = c["item"]
            if n in owners:
                issues[f"multi/{n}/{r}"] = ("repeat",r,"Двойная бронь груза №"+str(n),{"robots":[owners[n],r],"item":n})
            owners[n] = r
            if not self.item(n):
                issues[f"assignment/{r}/{n}"] = ("consistency",r,"Назначение отсутствующего груза")
            if s["orders"][c["order"]]["status"] != "open":
                issues[f"stale/{r}/{n}"] = ("consistency",r,"Назначение закрытого заказа")
        for o in s["orders"].values():
            if o["status"] == "done" and o["sent"] != o["qty"]:
                issues["short/"+o["id"]] = ("consistency","dock","Неполная отгрузка")
        missing=s["tracked"].keys()-s["items"].keys()
        for number in sorted(missing):
            place,xyz=s["witness"].get(number,("archive",None))
            entity=place.removeprefix("agv:")
            extra={"item":int(number),"position":xyz} if xyz else {"item":int(number)}
            issues["lost/"+number] = ("lost",entity,"Отсутствует груз №"+number,extra)
        if s["expected"] != len(s["items"]) and not missing:
            issues["inventory"] = ("consistency","intake","Расхождение материального баланса")
        if sum(s["power"].values()) > s["capacity"]:
            issues["power"] = ("consistency","power","Превышен лимит мощности")
        for m in RECIPES:
            if sum(j["machine"] == m for j in s["jobs"].values()) > CAPACITY[m]:
                issues["cap/"+m] = ("consistency",m,"Превышена вместимость станка")
        if s["tools"] + len(s["jobs"]) != 5:
            issues["fixture"] = ("consistency","assembly","Нарушен баланс оснастки")
        for (a,r),(b,q) in combinations(s["robots"].items(),2):
            end=[v-w for v,w in zip(position(r),position(q))]
            starts=s.get("origins",{})
            begin=[v-w for v,w in zip(starts.get(a,position(r)),starts.get(b,position(q)))]
            change=[v-w for v,w in zip(end,begin)]
            norm=sum(v*v for v in change)
            fraction=max(0,min(1,-sum(v*w for v,w in zip(begin,change))/norm)) if norm else 0
            if sum((v+fraction*w)**2 for v,w in zip(begin,change))<(2*RADIUS)**2-1e-8:
                lanes=sorted({edge(bot["node"],bot["to"]) for bot in (r,q) if bot["to"]})
                issues[f"clearance/{a}/{b}"]=("consistency",a,"Нарушен защитный интервал",
                                              {"robots":[a,b],"edges":lanes})
        previous = set(s["last_issues"])
        graph=wait_graph(s)
        for group in cycles(graph):
            lanes=sorted({e for r in group for e in graph[r]["edges"]})
            issues["traffic/"+"/".join(group)]=("consistency",group[0],"Взаимная блокировка маршрутов",
                                                {"robots":list(group),"edges":lanes})
        for number,item in s["items"].items():
            if item.get("pose"):
                last=[item["place"],item["pose"][:3]]
                if s["witness"].get(number)!=last:s["witness"][number]=last
        for key, (cat,entity,msg,*details) in issues.items():
            if key not in previous:
                self.incident(cat,entity,msg,**(details[0] if details else {}))
        s["last_issues"] = list(issues)

    def begin_motion(self):
        if not self.s["pendingMotion"]:
            self.s.update(motion={},armMotion={},joining=[],moves=[],pendingMotion=True,
                          origins={n:position(r) for n,r in self.s["robots"].items()})

    async def request(self, commands):
        self.begin_motion()
        if any(c["op"] == "dispatch" for c in commands):
            if len(commands) != 1:
                raise ValueError("dispatch требует отдельной волны")
            await self.dispatch()
            self.observe()
            return
        replies = await self.wave(commands)
        self.observe()
        return replies

    async def dispatch(self):
        s = self.s
        demand = self.queued_orders()
        available = [i["id"] for i in s["items"].values() if i["sku"] == "drive" and i["place"] == "assembly"
                     and not any(c["item"] == i["id"] for c in s["claims"].values())]
        if not demand or not available:
            return
        calls = []
        candidates = sorted(s["robots"].items(), key=lambda entry: len(route(entry[1]["node"],"assembly",s["closed"])))
        # A reserve carrier may also bid when outstanding demand exceeds available stock.
        bidders = len(available) + int(len(demand) > 3 and len(available) < len(demand))
        for r,robot in candidates:
            if len(calls) >= bidders:
                break
            if r not in s["claims"] and not robot["returning"] and not robot["down"] and robot["battery"] > 30 and s["charger"] != r:
                idx = len(calls)
                # Idle carriers bid against the same published stock snapshot.
                calls.append(dict(op="claim",robot=r,item=available[idx%len(available)],order=demand[idx%len(demand)]["id"]))
        await self.wave(calls)

    def convey(self):
        s = self.s
        for k,b in list(s["belts"].items()):
            before=b["step"]/b["length"]
            b["step"] += 1
            arrived=b["step"]>=b["length"]
            portion=belt_section(b["line"],before,b["step"]/b["length"])
            for u,xyz in portion:
                self.set_point(b["item"],u*(.32 if arrived else 1),xyz)
            if arrived:
                self.set_point(b["item"],.335,portion[-1][1],False)
            if b["step"] >= b["length"]:
                self.item(b["item"])["place"] = b["line"].split(":")[1]
                self.record("arrive",self.item(b["item"])["place"],item=b["item"],line=b["line"])
                del s["belts"][k]
        dest = {("intake","iron"):"press", ("intake","copper"):"mill", ("press","plate"):"assembly", ("mill","coil"):"assembly"}
        entered = {b["line"] for b in s["belts"].values() if b["step"] < 2}
        for k,i in s["items"].items():
            to = dest.get((i["place"],i["sku"]))
            if to:
                line = i["place"]+":"+to
                if line not in entered:
                    i["place"] = "belt:"+line
                    pts = BELTS[line]
                    length = round(sum(abs(a[0]-b[0])+abs(a[1]-b[1]) for a,b in zip(pts,pts[1:])))
                    s["belts"][k] = dict(item=i["id"],line=line,step=0,length=length)
                    self.slide(i["id"],.33,.54,[pts[0][0],.707,pts[0][1]])
                    self.record("belt",to,item=i["id"],line=line)
                    entered.add(line)

    async def production(self):
        s = self.s
        for m in s["machines"].values():
            m["active"] = False
            m["down"] = max(0,m["down"]-1)
        if s["config"]["dispatch"]:
            starts = []
            for m,(recipe,*_) in RECIPES.items():
                stock = {}
                for i in s["items"].values():
                    if i["place"] == m:
                        stock.setdefault(i["sku"],[]).append(i["id"])
                for slot in range(CAPACITY[m]):
                    if not all(len(stock.get(sku,[])) >= n for sku,n in Counter(recipe).items()):
                        break
                    items = [stock[sku].pop(0) for sku in recipe]
                    starts.append(dict(op="start",machine=m,job=f"{m}.{s['tick']}.{slot}",items=items))
            await self.wave(starts)
        s["power"].clear()
        s["capacity"] = min(5,s["reserve"]) if s["outage"] else 18
        bids = [dict(op="bid",consumer=k,watts=RECIPES[j["machine"]][3],priority=2 if j["machine"]=="assembly" else 1)
                for k,j in s["jobs"].items() if not s["machines"][j["machine"]]["down"]]
        await self.wave(bids)
        for key in list(s["power"]):
            job = s["jobs"][key]
            s["machines"][job["machine"]]["active"] = True
            machine=s["machines"][job["machine"]]
            machine["cycles"] = machine.get("cycles",0) + 1
            if job["machine"]=="assembly" and job["left"]==1 and job["slot"]<2:
                s["joining"].append(job["slot"])
            self.workstroke(job)
            job["left"] -= 1
            if job["left"] <= 0:
                self.finish(key)
        if s["outage"]:
            s["reserve"] = max(0,s["reserve"]-sum(s["power"].values()))
            s["outage"] -= 1
        else:
            s["reserve"] = min(60,s["reserve"]+2)

    async def fleet(self):
        s = self.s
        requests = []
        moving = {}
        loaded=defaultdict(list)
        for i in s["items"].values():
            if i["place"].startswith("agv:"):loaded[i["place"][4:]].append(i["id"])
        for name,r in sorted(s["robots"].items(),key=lambda kv:(kv[0] not in loaded,-kv[1]["wait"],kv[0])):
            r["blockedBy"],r["wanted"]=[],[]
            if r["down"]:
                r["down"] -= 1
                r["mode"] = "repair"
                break
            pending=s["zoneRequests"].get(name)
            if pending and pending["external"]:
                self.commit(dict(op="zones",robot=name,zones=pending["zones"]))
                if name in s["zoneRequests"]:
                    holders=wait_graph(s).get(name,{}).get("holders",[])
                    r.update(mode="wait",wait=r["wait"]+1,blockedBy=holders,wanted=pending["edges"])
                    continue
            claim = s["claims"].get(name)
            cargo = self.item(claim["item"]) if claim else None
            carrying = cargo and cargo["place"] == "agv:"+name
            if claim and s["tick"] >= claim["until"] and claim["order"] in s["orders"]:
                self.drop_claim(name)
                claim = None
                carrying = False
            if r["to"]:
                r["mode"]="move"
                r["step"] += 1
                r["distance"]+=dist(NODES[r["node"]],NODES[r["to"]])/r["travel"]
                for load in loaded.get(name,()):
                    self.set_point(load,1,deck(r))
                if r["step"] >= r["travel"]:
                    self.commit(dict(op="leave",robot=name,edge=edge(r["node"],r["to"])))
                    self.free_zones(name)
                    r["plan"]=r["plan"][1:]
                    r.update(node=r["to"],to=None,step=0,wait=0)
                continue
            if s["charger"] == name:
                r["mode"] = "charge"
                r["battery"] = min(100,r["battery"]+9)
                if r["battery"] >= 94:
                    s["charger"] = None
                continue
            if claim or r["battery"]<=30 or (r["node"]=="charge" and any(
                    other["battery"]<=30 for other in s["robots"].values())):
                r["standby"]=False
            if r.get("standby") and not r["plan"]:
                r.update(mode="idle",wait=0)
                continue
            targets = (LOAD_PORTS if r["returning"] else ("dock",) if carrying else LOAD_PORTS if claim
                       else ("charge",) if r["battery"]<=30 else (r["home"],))
            if not r["plan"] and r["node"] in targets:
                r.update(mode="idle",wait=0,goal=r["node"])
                if r["returning"]:
                    self.unload_return(name)
                elif claim:
                    self.commit(dict(op="ship" if carrying else "pickup",robot=name,item=claim["item"],order=claim["order"]))
                    if r["mode"]=="load":
                        outbound=admission(s,name,("dock",))[0]
                        if outbound:r.update(plan=outbound,goal="dock")
                elif r["battery"]<=30:
                    self.commit(dict(op="charge",robot=name))
                continue
            # A broken-down or unloaded vehicle may stand in a service berth.
            # If its destination is busy, it can clear that berth via its own siding.
            if not r["plan"]:
                plan,holders,wanted=admission(s,name,targets)
                if not plan and r["node"]=="dock":
                    plan=admission(s,name,("yieldDock",))[0]
                if not plan and not carrying and not r["returning"] and r["node"] in (*LOAD_PORTS,"dock","charge") and r["node"]!=r["home"]:
                    plan=admission(s,name,(r["home"],))[0]
                if not plan:
                    r.update(mode="wait",wait=r["wait"]+1,blockedBy=holders,wanted=wanted,goal=targets[0])
                    continue
                r["plan"]=plan
                r["goal"]=plan[-1]
            nxt=r["plan"][0]
            lane=edge(r["node"],nxt)
            r.update(mode="wait",wait=r["wait"]+1)
            if lane in s["closed"]:
                r["wanted"]=[lane]
                continue
            desired=heading(r["node"],nxt)
            delta=turn_delta(r["yaw"],desired)
            if abs(delta)>.002:
                r.update(yaw=r["yaw"]+max(-pi/2,min(pi/2,delta)),mode="turn",wait=0)
                continue
            areas = [n for n in (r["node"],nxt) if n in ("yard","east")]
            if not s["closed"]:
                areas = areas[:1]
            self.commit(dict(op="zones",robot=name,zones=areas,edges=[lane] if areas else []))
            holders={s["zones"][a] for a in areas if s["zones"].get(a) not in (None,name)}
            if holders:
                r.update(blockedBy=sorted(holders),wanted=[lane])
                continue
            moving[name]=(nxt,lane)
            requests.append(dict(op="lane",robot=name,edge=lane))
        await self.wave(requests)
        for name,(nxt,lane) in moving.items():
            r=s["robots"][name]
            if s["lanes"].get(lane)!=name:
                self.free_zones(name)
                holder=s["lanes"].get(lane)
                r.update(blockedBy=[holder] if holder else [],wanted=[lane])
                continue
            travel=max(2,ceil(dist(NODES[r["node"]],NODES[nxt])/1.35))
            r.update(to=nxt,step=1,travel=travel,mode="move",battery=max(0,r["battery"]-2),wait=0)
            r["distance"]+=dist(NODES[r["node"]],NODES[nxt])/travel
            for load in loaded.get(name,()):
                self.set_point(load,1,deck(r))

    async def tick(self):
        s = self.s
        self.begin_motion()
        s["pendingMotion"]=False
        for i in s["items"].values():
            if i.pop("stow",False) and i["place"] in RECIPES:
                self.slide(i["id"],0,.30,store_port(i["place"],i["sku"]),False)
        s["tick"] += 1
        t,c = s["tick"],s["config"]
        if c["automatic"]:
            await self.wave(inputs(c["seed"],t,c["load"],c["scenario"]))
        for e in list(s["closed"]):
            s["closed"][e] -= 1
            if s["closed"][e] <= 0:
                del s["closed"][e]
        if c["dispatch"]:
            self.convey()
        await self.production()
        if c["dispatch"]:
            await self.dispatch()
        await self.fleet()
        if c["dispatch"]:
            assigned = {claim["order"] for claim in s["claims"].values()}
            for order in s["orders"].values():
                if order["status"] == "open" and t-order["at"] >= 180 and order["id"] not in assigned:
                    order["status"] = "failed"
                    self.record("failed","dock",order=order["id"])
                elif order["status"] == "failed" and t-order["at"] == 210 and not order.get("retried"):
                    order["retried"] = True
                    self.commit(dict(op="retry",id=order["id"]))
        self.observe()
        s["ship_ticks"] = [v for v in s["ship_ticks"] if v > t-60]
        if t % 4 == 0:
            s["series"].append([t,sum(s["counts"].values()),len(s["ship_ticks"])])
            s["series"] = s["series"][-120:]
        if c["automatic"] and c["scenario"] == "storage":
            if 24 <= t % 80 < 31:
                self.archive.lock(True)
            if t % 80 == 31:
                self.archive.lock(False)
        if t % 8 == 0:
            self.checkpoint()
        if c["automatic"] and c["scenario"] == "restart" and t % 120 == 57:
            if self.checkpoint():
                if self.cold_boundary:
                    self.restart_required = True
                else:
                    self.restore(self.archive.read())
                self.record("restart","intake")
                self.checkpoint()

    def frame(self):
        s = self.s
        stocks = Counter(i["place"] for i in s["items"].values() if i["place"] in ("intake",*RECIPES))
        status = Counter(o["status"] for o in s["orders"].values())
        bots = {}
        for name,r in s["robots"].items():
            x,z=position(r)
            claim=s["claims"].get(name)
            carry=next((i["id"] for i in s["items"].values() if i["place"]=="agv:"+name),None)
            bots[name]={**r,"plan":list(r["plan"]),"x":x,"z":z,"carry":carry,
                        "assignment":dict(item=claim["item"],order=claim["order"],source="assembly",destination="dock") if claim else None}
        metrics = dict(orders=len(s["orders"]),completed=status["done"],failed=status["failed"],cancelled=status["cancelled"],
                 throughput=len(s["ship_ticks"]),active=sum(r["mode"] in ("move","turn","load","unload","wait","charge") for r in bots.values()),
                 blocked=sum(r["wait"]>=3 for r in bots.values()),stock=sum(stocks.values()),power=sum(s["power"].values()),
                 incidents=sum(s["counts"].values()),shipped=s["trips"],**s["counts"])
        graph=wait_graph(s)
        conflicts=[dict(robots=list(g),edges=sorted({e for r in g for e in graph[r]["edges"]})) for g in cycles(graph)]
        return dict(sceneRevision=2,conflicts=conflicts,waitGraph=graph,transfers=list(s["moves"]),joining=list(s["joining"]),material=self.material_frame(),arms={str(i):s["armMotion"].get(str(i),
                    [[0,*s["armPose"].get(str(i),home(i))]]) for i in range(2)},
             work={k:dict(machine=j["machine"],slot=j["slot"],left=j["left"],items=list(j["items"]),powered=k in s["power"]) for k,j in s["jobs"].items()},
             tick=s["tick"],config=s["config"].copy(),robots=bots,machines={m:{**v,"jobs":sum(j["machine"]==m for j in s["jobs"].values())} for m,v in s["machines"].items()},
             belts=[{**b,"sku":self.item(b["item"])["sku"]} for b in s["belts"].values() if self.item(b["item"])],
             stocks=dict(stocks),metrics=metrics,capacity=s["capacity"],reserve=s["reserve"],closed=dict(s["closed"]),
             series=list(s["series"]),log=list(s["log"][-48:]))
