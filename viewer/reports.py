from base64 import b64encode
from html import escape
from pathlib import Path

META={"model":"Модель","reasoning":"Уровень мышления","agentTime":"Время работы агента",
      "tokens":"Расход токенов","cost":"Стоимость","assistantCalls":"Обращения к помощнику"}
def fmt(v):
    return "—" if v is None or v=="" else escape(str(v))
def rows(r):
    s=r["summary"];trial=r["trials"].get("standard");stress=r["trials"].get("stress")
    m=trial["metrics"] if trial else {};ops=trial.get("recovery",{}) if trial else {}
    return [
        ("Исходные подтверждённые дефекты",s["original"]),("Исправлено дефектов",s["fixed"]),
        ("Осталось дефектов",s["remaining"]),("Неопределённые результаты",s["inconclusive"]),
        ("Новые регрессии",s["regressions"]),("Пройдены скрытые проверки",f"{s['passed']} / {s['checks']}"),
        ("Сохранность функций",f"{s['functionsPassed']} / {s['functionsTotal']}"),
        ("Инциденты в стандартной смене",m.get("incidents")),("Выполненные заказы",m.get("completed")),
        ("Отгружено изделий",m.get("shipped")),("Изделий за 60 тактов в среднем", round(m["shipped"]*60/trial["ticks"],2) if trial else None),
        ("Стабильные интервалы пиковой нагрузки",f"{stress['stableWindows']} / {stress['windows']}" if stress and "windows" in stress else None),
        ("Проверки восстановления",f"{sum(ops.values())} / {len(ops)}" if ops else None)]
def html_report(results):
    image=(Path(__file__).resolve().parents[1]/"plant/web/channel-logo.jpg").read_bytes()
    logo="data:image/jpeg;base64,"+b64encode(image).decode("ascii")
    brand=f'<header><img alt="Чёрный Треугольник" width="48" height="48" src="{logo}">TriangleBench</header>'
    heads="".join("<th>"+fmt(r["name"])+"</th>" for r in results)
    metric_rows=[rows(r)+[(label,r.get("metadata",{}).get(k)) for k,label in META.items()] for r in results]
    body="".join("<tr><th>"+fmt(group[0][0])+"</th>"+"".join("<td>"+fmt(v)+"</td>" for _,v in group)+"</tr>" for group in zip(*metric_rows))
    cards="".join('<article><small>'+fmt(r["name"])+'</small><h2>'+fmt(r['summary']['fixed'])+' <em>/ '+fmt(r['summary']['original'])+'</em></h2><p>подтверждённых исправлений</p></article>' for r in results)
    return """<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TriangleBench · Результаты</title>
<style>*{box-sizing:border-box}body{background:#111a20;color:#e2ebe9;font:16px system-ui;margin:auto;max-width:1160px;padding:4vw}header{display:flex;align-items:center;gap:12px;font-size:21px;color:#9aead7;font-weight:650}h1{font-size:clamp(34px,5vw,62px);letter-spacing:-.06em;margin:30px 0 20px}section{display:flex;gap:16px}article,table{background:#1b282f;border:1px solid #34444a;border-radius:10px}article{flex:1;padding:22px;border-top:3px solid #8ccbd8}article+article{border-top-color:#e8a269}h2{font-size:54px;margin:8px 0;line-height:1}em,p,small{color:#a1b3b8;font-style:normal}em{font-size:27px}p{margin:6px 0}table{width:100%;border-spacing:0;margin-top:20px;padding:8px 15px}td,th{text-align:left;padding:10px;border-bottom:1px solid #324149}td{font-variant-numeric:tabular-nums}th{font-weight:500;color:#bac9cb}thead th{color:#9de7d5}@media print{body{background:white;color:black;padding:0}article,table{background:white}th,em,p,small{color:#333}}</style>"""+brand+"""<h1>Результаты испытания</h1><section>"""+cards+"</section><table><thead><tr><th>Показатель</th>"+heads+"</tr></thead><tbody>"+body+"</tbody></table></html>"
