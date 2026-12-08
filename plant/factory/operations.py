"""Admission and ownership changes shared by the dispatcher and service port."""
import asyncio
from collections import Counter

from .layout import CAPACITY, RECIPES, LOAD_PORTS
from .handling import deck, fixture, store_port, raised
from .traffic import zone_edges

class Operations:
    def item(self, number):
        return self.s["items"].get(str(number))

    def create_item(self, sku, place):
        self.s["serial"] += 1
        number = self.s["serial"]
        self.s["items"][str(number)] = dict(id=number, sku=sku, place=place,pose=[*store_port(place,sku),0])
        return number

    def supply(self, key, sku, place="intake"):
        received = self.s["received"]
        if key == next(reversed(received), None):
            return received[key]
        number = self.create_item(sku, place)
        received[key] = number
        self.record("supply", place, key=key, sku=sku, item=number)
        return number

    def queued_orders(self):
        return sorted((o for o in self.s["orders"].values() if o["status"] == "open"),
                      key=lambda o: (o["at"], -o["priority"], o["id"]))

    def claimable(self, robot, item, order):
        s = self.s
        r, cargo, demand = s["robots"].get(robot), self.item(item), s["orders"].get(order)
        claims = s["claims"].values()
        return (r and not r["down"] and not r["returning"] and robot not in s["claims"] and cargo and
                cargo["sku"] == "drive" and cargo["place"] == "assembly" and demand and
                demand["status"] == "open" and all(c["item"] != item for c in claims) and
                sum(c["order"] == order for c in claims) < demand["qty"] - demand["sent"])

    def startable(self, machine, job, items):
        s = self.s
        if job in s["jobs"] or job in s["done"] or s["machines"][machine]["down"]:
            return False
        ingredients = [self.item(i) for i in items]
        if len(set(items)) != len(items) or any(not i or i["place"] != machine for i in ingredients):
            return False
        required, output, duration, watts = RECIPES[machine]
        supplied = [i["sku"] for i in ingredients]
        if set(supplied) != set(required):
            return False
        occupied = sum(j["machine"] == machine for j in s["jobs"].values())
        return occupied < CAPACITY[machine] and s["tools"] > 0

    def available_power(self):
        return self.s["capacity"] - sum(self.s["power"].values())

    def prepare(self, c):
        op = c["op"]
        s = self.s
        if op == "claim":
            return bool(self.claimable(c["robot"], c["item"], c["order"]))
        if op == "start":
            return self.startable(c["machine"], c["job"], c["items"])
        if op == "bid":
            return 0 < c["watts"] <= self.available_power() and c["consumer"] not in s["power"]
        if op == "lane":
            return c["edge"] not in s["closed"] and s["lanes"].get(c["edge"]) in (None,c["robot"])
        return True

    async def wave(self, commands):
        if not commands:
            return []
        commands = sorted(commands, key=lambda c: -c.get("priority",0) if c["op"] == "bid" else 0)
        if len(commands) == 1:
            if self.prepare(commands[0]):
                return [self.commit(commands[0])]
            return [None]
        # The PLC samples all requests on a rising edge. A fixed grant order makes
        # contention reproducible while allowing each actor to retain its proposal.
        replies = [None] * len(commands)
        barrier = asyncio.Barrier(len(commands))
        turns = [asyncio.Event() for _ in range(len(commands)+1)]
        turns[0].set()
        async def actor(index, command):
            try:
                ready = self.prepare(command)
            except BaseException:
                await barrier.abort()
                raise
            await barrier.wait()
            await turns[index].wait()
            try:
                if ready:
                    replies[index] = self.commit(command)
            finally:
                turns[index+1].set()
        async with asyncio.TaskGroup() as workers:
            for i, command in enumerate(commands):
                workers.create_task(actor(i,command))
        return replies

    def commit(self, c):
        s, op = self.s, c["op"]
        if op == "supply":
            return self.supply(c["key"],c["sku"],c.get("place","intake"))
        elif op == "order":
            key = c["id"]
            if key not in s["orders"] and c["qty"] > 0:
                s["orders"][key] = dict(id=key, qty=c["qty"], sent=0, priority=c["priority"], at=s["tick"], status="open")
                self.record("order", "dock", order=key, qty=c["qty"], priority=c["priority"])
        elif op == "claim":
            r, n, o = c["robot"], c["item"], c["order"]
            if r not in s["claims"] and self.item(n):
                s["claims"][r] = dict(item=n, order=o, until=s["tick"]+c.get("ttl",55))
                self.record("claim",r,item=n,order=o)
        elif op == "pickup":
            r, n, o = c["robot"], c["item"], c["order"]
            claim, cargo = s["claims"].get(r), self.item(n)
            if (claim and (claim["item"],claim["order"]) == (n,o) and cargo and cargo["place"] == "assembly"
                    and not cargo.get("stow") and s["robots"][r]["node"] in LOAD_PORTS and not s["robots"][r]["to"] and not s["robots"][r]["down"]):
                source=store_port("assembly","drive")
                self.slide(n,0,.32,source)
                stop=deck(s["robots"][r])
                self.set_point(n,.55,raised(source,.22))
                self.set_point(n,.84,raised(stop,.22))
                self.set_point(n,1,stop)
                cargo.pop("stow",None)
                cargo["place"] = "agv:"+r
                s["robots"][r]["mode"]="load"
                self.record("pickup",r,item=n,order=o)
        elif op == "ship":
            r, n, o = c["robot"], c["item"], c["order"]
            cargo, order, claim = self.item(n), s["orders"].get(o), s["claims"].get(r)
            if (cargo and cargo["place"] == "agv:"+r and order and order["status"] == "open"
                    and claim and (claim["item"],claim["order"]) == (n,o) and s["robots"][r]["node"] == "dock"
                    and not s["robots"][r]["to"] and not s["robots"][r]["down"]):
                stop=deck(s["robots"][r])
                target=store_port("dock","drive")
                self.set_point(n,.12,stop)
                self.set_point(n,.35,raised(stop,.23))
                self.set_point(n,.78,raised(target,.23))
                self.set_point(n,.98,target)
                self.set_point(n,1,target,False)
                s["robots"][r]["mode"]="unload"
                del s["items"][str(n)]
                del s["claims"][r]
                order["sent"] += 1
                if not any(p["order"] == o for p in s["claims"].values()) or order["sent"] == order["qty"]:
                    order["status"] = "done"
                self.record("ship","dock",item=n,order=o,robot=r)
        elif op == "cancel":
            o = s["orders"].get(c["id"])
            if o and o["status"] == "open":
                o["status"] = "cancelled"
                for robot, claim in list(s["claims"].items()):
                    if claim["order"] == o["id"] and (self.item(claim["item"]) or {}).get("place") == "agv:"+robot:
                        self.drop_claim(robot)
                self.record("cancel","dock",order=o["id"])
        elif op == "retry":
            o = s["orders"].get(c["id"])
            if o and o["status"] == "failed":
                o["at"] = s["tick"]
                o["status"] = "open"
                self.record("retry","dock",order=o["id"])
        elif op == "start":
            m, key, items = c["machine"],c["job"],c["items"]
            if key not in s["jobs"] and s["tools"] and all(self.item(i)["place"] == m for i in items):
                for i in items:
                    self.item(i)["place"] = "job:"+key
                s["tools"] -= 1
                used={j["slot"] for j in s["jobs"].values() if j["machine"]==m}
                slot=next(n for n in range(len(used)+1) if n not in used)
                s["jobs"][key] = dict(machine=m,items=items,left=RECIPES[m][2],slot=slot)
                self.load_job(key)
                self.record("start",m,job=key,items=items)
        elif op == "finish":
            return self.finish(c["job"])
        elif op == "abort":
            self.abort(c["job"])
        elif op == "bid":
            key, watts = c["consumer"], c["watts"]
            if key not in s["power"]:
                s["power"][key] = watts
                self.record("grant",key,watts=watts)
        elif op == "release":
            s["power"].pop(c["consumer"],None)
        elif op == "lane":
            e, r = c["edge"],c["robot"]
            if e not in s["closed"]:
                s["lanes"][e] = r
                self.record("enter",r,edge=e)
        elif op == "leave":
            if s["lanes"].get(c["edge"]) == c["robot"]:
                del s["lanes"][c["edge"]]
                self.record("leave",c["robot"],edge=c["edge"])
        elif op == "zones":
            r, areas = c["robot"], c["zones"]
            before={a:s["zones"].get(a) for a in areas}
            for area in areas:
                if s["zones"].get(area) not in (None,r):
                    break
                s["zones"][area] = r
            granted=[a for a in areas if s["zones"].get(a)==r]
            requested=c.get("edges",zone_edges(areas))
            if len(granted)==len(areas):
                s["zoneRequests"].pop(r,None)
            else:
                s["zoneRequests"][r]=dict(zones=areas,edges=requested,external="edges" not in c)
            if requested or any(before[a]!=s["zones"].get(a) for a in areas):
                self.record("zones",r,zones=areas,held=granted,edges=requested)
        elif op == "clear":
            self.free_zones(c["robot"])
        elif op == "charge":
            r = s["robots"][c["robot"]]
            if not r["down"] and r["node"] == "charge" and s["charger"] in (None,c["robot"]):
                s["charger"] = c["robot"]
        elif op == "fault":
            r = c["robot"]
            s["robots"][r]["down"] = c["duration"]
            self.free_zones(r)
            self.record("fault",r,duration=c["duration"])
        elif op == "machine_fault":
            m = c["machine"]
            s["machines"][m]["down"] = c["duration"]
            for key,j in list(s["jobs"].items()):
                if j["machine"] == m:
                    self.abort(key)
            self.record("fault",m,duration=c["duration"])
        elif op == "outage":
            s["outage"] = c["duration"]
            self.record("outage","power",duration=c["duration"])
        elif op == "close":
            s["closed"][c["edge"]] = c["duration"]
            self.record("closure","yard",edge=c["edge"])
        else:
            raise ValueError(f"unknown operation {op}")

    def free_zones(self, robot):
        self.s["zoneRequests"].pop(robot,None)
        if robot in self.s["zones"].values():
            self.record("clear",robot)
        self.s["zones"] = {a:r for a,r in self.s["zones"].items() if r != robot}

    def drop_claim(self, robot):
        claim = self.s["claims"].pop(robot)
        cargo = self.item(claim["item"])
        if cargo and cargo["place"] == "agv:"+robot:
            self.s["robots"][robot]["returning"]=cargo["id"]
        self.record("unclaim",robot,item=claim["item"],order=claim["order"])

    def unload_return(self,robot):
        r=self.s["robots"][robot]
        item=self.item(r["returning"])
        if item and item["place"]=="agv:"+robot:
            target=store_port("assembly","drive")
            self.slide(item["id"],.08,.9,target)
            self.set_point(item["id"],1,target,False)
            item["place"]="assembly"
            r["mode"]="unload"
            self.record("return","assembly",item=item["id"],robot=robot)
        r["returning"]=None

    def abort(self, key):
        job = self.s["jobs"].get(key)
        if not job:
            return
        m = job["machine"]
        for i in job["items"]:
            part=self.item(i)
            part["place"] = m
            self.slide(i,0,.32,store_port(m,part["sku"]),False)
        if m=="assembly" and job["slot"]<2:
            self.retract(job["slot"],.32)
        if job["left"] == RECIPES[m][2]:
            del self.s["jobs"][key]
        if not self.s["machines"][m]["down"]:
            self.s["tools"] += 1
        self.record("abort",m,job=key,items=job["items"])

    def finish(self, key):
        s = self.s
        if key in s["done"]:
            return self.publish(key,s["done"][key]["machine"])
        job = s["jobs"].get(key)
        if not job or job["left"] > 0:
            return None
        m = job["machine"]
        for i in job["items"]:
            part=self.item(i)
            if part:
                self.set_point(i,.97,part["pose"][:3],False)
            s["items"].pop(str(i),None)
        self.record("finish",m,job=key,items=job["items"])
        del s["jobs"][key]
        s["tools"] += 1
        return self.publish(key,m,job["slot"])

    def publish(self,key,m,slot=0):
        s = self.s
        sku = RECIPES[m][1]
        number = self.create_item(sku,m)
        part=self.item(number)
        at=fixture(m,slot)
        part["pose"]=[*at,0]
        self.set_point(number,.97,at,True)
        part["stow"]=True
        s["done"][key] = dict(item=number,machine=m)
        self.record("output",m,job=key,item=number,sku=sku)
        return number
