"""Measured paths of pallets and grippers. Positions are [x, height, z] in metres."""
from math import dist
from .layout import BELTS, NODES, RECIPES, position

DECK=.515
BELT_Y=.707

def belt_point(point):
    return [point[0],BELT_Y,point[1]]

def belt_section(line,start,end):
    pts=[belt_point(p) for p in BELTS[line]]
    lengths=[dist(a,b) for a,b in zip(pts,pts[1:])]
    total=sum(lengths)
    begin=start*total
    finish=end*total
    travelled=0
    out=[]
    for a,b,length in zip(pts,pts[1:],lengths):
        lo,hi=max(begin,travelled),min(finish,travelled+length)
        if hi>=lo:
            for d in (lo,hi):
                u=(d-travelled)/length
                v=[x+(y-x)*u for x,y in zip(a,b)]
                if not out or dist(out[-1][1],v)>.000001:
                    out.append(((d-begin)/max(.000001,finish-begin),v))
        travelled+=length
    return out

def store_port(site,sku):
    line={("intake","iron"):"intake:press",("intake","copper"):"intake:mill",
          ("press","plate"):"press:assembly",("mill","coil"):"mill:assembly"}.get((site,sku))
    if line:
        return belt_point(BELTS[line][0])
    line={("press","iron"):"intake:press",("mill","copper"):"intake:mill",
          ("assembly","plate"):"press:assembly",("assembly","coil"):"mill:assembly"}.get((site,sku))
    if line:
        return belt_point(BELTS[line][-1])
    return [6.48,.79,-2.16] if site=="assembly" else [9.10,.62,2.66]

def deck(r):
    x,z=position(r)
    return [x,DECK,z]

def row(slot):
    return -3.04-1.39*slot

def feeder(slot,i):
    return [5.03+.64*(i%2),.84,row(slot)+(.37 if i==2 else -.21)]

def fixture(machine,slot,i=0):
    if machine=="assembly":
        return [6.91+.64*(i%2),.96,row(slot)+(.42 if i==2 else -.21)]
    if machine=="press":
        return [-5.49+.93*slot,1.16,-4]
    return [-.05,1.08,-4.64]

def home(slot):
    return [6.20,1.73,row(slot)]

def raised(p,height=.60):
    return [p[0],p[1]+height,p[2]]

# The gripper's target is the pallet coupling plane. Its jaws reach below the wrist.
def arm_path(slot,index):
    source=feeder(slot,index)
    target=fixture("assembly",slot,index)
    return [(0,home(slot)),(.16,raised(source)),(.28,source),(.39,raised(source)),
            (.67,raised(target)),(.79,target),(.90,raised(target)),(1,home(slot))]

def section(knots,a,b):
    out=[]
    for (u,p),(v,q) in zip(knots,knots[1:]):
        lo,hi=max(a,u),min(b,v)
        if hi<lo:
            continue
        for t in (lo,hi):
            if out and abs(out[-1][0]-t)<.000001:
                continue
            w=(t-u)/(v-u)
            out.append((t,[x+w*(y-x) for x,y in zip(p,q)]))
    return out

class Handling:
    def set_point(self,n,t,xyz,visible=True):
        item=self.item(n)
        if not item:
            return
        end=[*(round(v,4) for v in xyz),int(visible)]
        motion=self.s["motion"]
        key=str(n)
        if key not in motion:
            motion[key]=[item["sku"],[[0,*item.get("pose",end)]]]
        pts=motion[key][1]
        t=round(max(pts[-1][0],t),4)
        if t==pts[-1][0]:
            pts.pop()
        pts.append([t,*end])
        item["pose"]=end

    def slide(self,n,a,b,target,visible=True):
        item=self.item(n)
        if not item:
            return
        old=item.get("pose",[*target,0])
        self.set_point(n,a,old[:3])
        self.set_point(n,b,target,visible)

    def load_job(self,key):
        j=self.s["jobs"][key]
        m,slot=j["machine"],j["slot"]
        for i,n in enumerate(j["items"]):
            target=feeder(slot,i) if m=="assembly" else fixture(m,slot,i)
            self.slide(n,.35,.47,target)

    def workstroke(self,j):
        m,slot=j["machine"],j["slot"]
        if m!="assembly" or slot>=2:
            return
        elapsed=RECIPES[m][2]-j["left"]
        if elapsed>=6:
            return
        i=elapsed//2
        if i>=len(j["items"]):
            return
        n=j["items"][i]
        a=(elapsed%2)/2
        pts=section(arm_path(slot,i),a,a+.5)
        arms=self.s["armMotion"]
        key=str(slot)
        times=arms.setdefault(key,[[0,*self.s["armPose"].get(key,home(slot))]])
        for phase,xyz in pts:
            t=.48+(phase-a)*.96
            times.append([round(t,4),*xyz])
            if .28-1e-6<=phase<=.79+1e-6:
                self.set_point(n,t,xyz)
        self.s["armPose"][key]=pts[-1][1]

    def retract(self,slot,t):
        k=str(slot)
        old=self.s["armPose"].get(k,home(slot))
        if old!=home(slot):
            self.s["armMotion"][k]=[[0,*old],[t,*home(slot)]]
            self.s["armPose"][k]=home(slot)

    def material_frame(self):
        tracks={k:[v[0],[p[:] for p in v[1]]] for k,v in self.s["motion"].items()}
        for k,i in self.s["items"].items():
            pose=i.get("pose")
            if k not in tracks and pose and pose[3]:
                tracks[k]=[i["sku"],[[0,*pose]]]
        return tracks

def floor_data():
    from .layout import LINKS, ONE_WAY, RADIUS
    cells=[]
    for s in range(2):
        cells.append(dict(base=[6.24,.98,row(s)-.55],home=home(s),
                          feeder=[feeder(s,i) for i in range(3)],fixture=[fixture("assembly",s,i) for i in range(3)]))
    return dict(revision=2,nodes=NODES,links=LINKS,oneWay=ONE_WAY,belts=BELTS,agvRadius=RADIUS,
                laneWidth=1.38,deck=DECK,arms=cells,dispatchPort=store_port("assembly","drive"),
                receivingPort=store_port("dock","drive"))
