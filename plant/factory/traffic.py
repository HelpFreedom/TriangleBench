"""Reserve a continuous corridor between stopping places, then request each PLC lane."""
from .layout import EDGES, NEAR_EDGE, NEAR_NODE, edge, route

def corridor(r):
    nodes=[r["node"],*r["plan"]]
    if len(nodes)==1:
        return NEAR_NODE[nodes[0]]
    return set().union(*(NEAR_EDGE[edge(a,b)] for a,b in zip(nodes,nodes[1:])))

def admission(state,name,targets):
    r=state["robots"][name]
    blocked={k:corridor(other) for k,other in state["robots"].items() if k!=name}
    excluded=set(state["closed"]).union(*blocked.values())
    plans=[route(r["node"],node,excluded) for node in targets]
    clear=[p for p in plans if p]
    if clear:
        return min(clear,key=len),[],[]
    requested=[p for n in targets if (p:=route(r["node"],n,state["closed"]))]
    if not requested:
        requested=[p for n in targets if (p:=route(r["node"],n,()))]
    if not requested:
        return [],[],[]
    nodes=[r["node"],*min(requested,key=len)]
    links=[edge(a,b) for a,b in zip(nodes,nodes[1:])]
    blockers=[n for n,held in blocked.items() if any(k in held for k in links)]
    contested=[k for k in links if k in excluded]
    return [],blockers,contested

def wait_graph(state):
    graph={}
    for r,req in state.get("zoneRequests",{}).items():
        holders=sorted({state["zones"][z] for z in req["zones"] if state["zones"].get(z) not in (None,r)})
        if holders:
            graph[r]={"holders":holders,"edges":req["edges"],"external":req["external"]}
    for r,v in state["robots"].items():
        if r not in graph and v["mode"]=="wait" and v["wait"]>=3 and v["blockedBy"]:
            graph[r]={"holders":v["blockedBy"],"edges":v["wanted"],"external":False}
    return graph

def zone_edges(zones):
    return sorted({k for a,b in zip(zones,zones[1:]) if (k:=edge(a,b)) in EDGES})

def cycles(graph):
    """Only wait-for cycles count as mutual blocking. A queue for one holder is ordinary."""
    waiting={r:set(v["holders"]) for r,v in graph.items()}
    def reachable(start):
        seen=set()
        todo=[start]
        while todo:
            n=todo.pop()
            if n not in seen:
                seen.add(n)
                todo.extend(waiting.get(n,()))
        return seen
    spans={n:reachable(n) for n in waiting}
    groups={tuple(sorted(m for m in span if n in spans.get(m,()))) for n,span in spans.items()}
    return sorted(g for g in groups if len(g)>1 and all(waiting[n]<=set(g) for n in g))
