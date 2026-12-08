"""External inputs depend only on the seed, scenario revision and logical clock."""
from random import Random

NAMES = {"normal":"Обычная смена", "surge":"Пиковая нагрузка", "blackout":"Отключение энергии",
         "failure":"Отказ компонентов", "storage":"Занятый архив", "restart":"Перезапуск",
         "logistics":"Закрытый маршрут", "endurance":"Длинная смена"}
DURATION = {name: (2400 if name == "endurance" else 240) for name in NAMES}

def inputs(seed, tick, load, scenario):
    rng = Random((seed & 0xffffffff) * 1000003 + tick)
    rate = load + (2 if scenario == "surge" and tick % 100 in range(20,80) else 0)
    ops = []
    if tick % 3 == 1:
        for i in range(rate + 1):
            sku = "copper" if (tick // 3 + i) % 3 == 0 else "iron"
            ops.append(dict(op="supply", key=f"S{tick}.{i}", sku=sku))
    if tick % max(3, 12-rate) == 1:
        ops.append(dict(op="order", id=f"O{tick}", qty=rng.choice([1,1,1,2,3]), priority=rng.randrange(1,5)))
    if tick % 67 == 0:
        ops.append(dict(op="cancel", id=f"O{tick-66}"))
    if scenario == "blackout" and tick % 90 == 26:
        ops.append(dict(op="outage", duration=14))
    if scenario == "failure" and tick % 80 == 25:
        ops += [dict(op="fault",robot="R01",duration=12),dict(op="machine_fault",machine="press",duration=8)]
    if scenario == "logistics" and tick % 75 == 25:
        ops.append(dict(op="close",edge="east~yard",duration=24))
    return ops
