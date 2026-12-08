"""Floor coordinates in metres. An AGV turns inside its circular clearance envelope."""
from collections import deque
from math import atan2, dist, hypot, pi

NODES = {"assembly":[5.45,-.98], "assemblyB":[7.65,-.98], "dock":[9.1,4.35],
         "charge":[-3.02,4.80], "west":[-5,1.34], "mid":[1,1.34], "east":[6.57,1.34],
         "south":[1,4.25], "yard":[6.57,4.35], "intake":[-9,1.65], "press":[-5,-.76],
         "mill":[.12,-.76], "northbay":[-2.72,-.64], "sidestop":[4.38,2.75]}
LINKS = [("intake","west"),("west","press"),("west","mid"),("mid","mill"),("mid","east"),
         ("east","assembly"),("east","assemblyB"),("east","yard"),("yard","dock"),
         ("mid","south"),("south","yard"),("south","charge"),("west","northbay"),("south","sidestop")]
HOMES=["press","mill","intake","northbay","sidestop"]
for column,x in enumerate((0,1.85,3.70,5.55,7.40,9.25)):
    aisle=f"aisle{column}"
    NODES[aisle]=[x,7.80]
    LINKS.append(("south" if not column else f"aisle{column-1}",aisle))
    for side,z in enumerate((6.22,9.38)):
        if not column and not side:
            continue
        bay=f"bay{column}{side}"
        HOMES.append(bay)
        NODES[bay]=[x,z]
        LINKS.append((aisle,bay))
NODES.update(yieldDock=[10.74,4.35],exitTurn=[10.74,7.80])
ONE_WAY=[("dock","yieldDock"),("yieldDock","exitTurn"),("exitTurn","aisle5")]
LINKS.extend(ONE_WAY)
LOAD_PORTS=("assembly","assemblyB")
BELTS = {
    "intake:press":[[-9,-1],[-9,-4],[-6.6,-4]],
    "intake:mill":[[-9.69,-1],[-9.69,-7.40],[-.8,-7.40],[-.8,-5.8]],
    "press:assembly":[[-3.6,-4],[-3,-4],[-3,-2.40],[3.73,-2.40],[3.73,-3.40],[4.52,-3.40]],
    "mill:assembly":[[1.40,-5.24],[3.04,-5.24],[3.04,-4.54],[4.52,-4.54]],
}
RECIPES={"press":(["iron"],"plate",4,3),"mill":(["copper"],"coil",5,3),
         "assembly":(["plate","plate","coil"],"drive",7,5)}
CAPACITY={"press":2,"mill":1,"assembly":2}
RADIUS=.61
def edge(a,b):
    return "~".join(sorted((a,b)))

def route(start,goal,closed):
    queue=deque([(start,[])])
    seen={start}
    while queue:
        node,path=queue.popleft()
        if node==goal:
            return path
        for nxt in NEIGHBORS[node]:
            if nxt not in seen and edge(node,nxt) not in closed:
                seen.add(nxt)
                queue.append((nxt,[*path,nxt]))
    return []

NEIGHBORS={n:[] for n in NODES}
for a,b in LINKS:
    NEIGHBORS[a].append(b)
    if (a,b) not in ONE_WAY:
        NEIGHBORS[b].append(a)

def point_segment(p,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]
    t=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)))
    return hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)

def crosses(a,b,c,d):
    def side(p,q,r):
        return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
    return side(a,b,c)*side(a,b,d)<0 and side(c,d,a)*side(c,d,b)<0

EDGES={edge(a,b):(NODES[a],NODES[b]) for a,b in LINKS}
NEAR_NODE={n:{k for k,(a,b) in EDGES.items() if point_segment(p,a,b)<2*RADIUS}
           for n,p in NODES.items()}
NEAR_EDGE={k:NEAR_NODE[k.split("~")[0]]|NEAR_NODE[k.split("~")[1]]|
              {j for j,(c,d) in EDGES.items() if crosses(a,b,c,d) or
               min(point_segment(c,a,b),point_segment(d,a,b))<2*RADIUS}
           for k,(a,b) in EDGES.items()}

def position(r):
    a=NODES[r["node"]]
    if not r["to"]:
        return a
    b=NODES[r["to"]]
    t=r["step"]/r["travel"]
    return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]

def heading(a,b):
    return atan2(NODES[b][0]-NODES[a][0],NODES[b][1]-NODES[a][1])

def turn_delta(a,b):
    return (b-a+pi)%(2*pi)-pi
