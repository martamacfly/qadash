#!/usr/bin/env python3
"""Genera el informe HTML de QA del release a partir de report.json.

Uso: build_report.py report.json salida.html

report.json (ver references/report-schema.md):
{
  "release": {"version", "pokemon", "sprint", "dates", "doc_url", "pokedex_url"},
  "window": {"from", "to"},
  "tickets": [{"label", "closed", "open", "criteria", "tasks": [{"id","name","status","url","closed"}]}],
  "backlog_total": int, "backlog_criteria": str,
  "dev_support": <salida de fetch_devsupport.py>,
  "insights": [str], "generated_at": str
}
"""
import base64
import html
import json
import os
import sys

# Colores de la imagen de referencia (el informe se traslada a mano a un panel de fondo blanco).
CLOSED = "#5b2ff5"
OPEN = "#c9d7ee"
BUG = "#e3496a"
NOT_BUG = "#cfe3b4"
# Cada Tipo tiene SIEMPRE el mismo color (el color sigue a la entidad, no al orden).
# Orden y valores validados con dataviz/validate_palette.js (light): todas las comprobaciones pasan;
# el aviso de contraste de cian/amarillo se compensa con tooltips y la tabla de detalle.
TIPO_COLORS = {
    "Issue NO reciente": "#3fa6d1",
    "Issue reciente sin QA": "#d99a12",
    "Limitación": "#e0476b",
    "No es un bug": "#3b6fc4",
    "Servicio externo": "#4f9e3e",
    "Consulta/Duda": "#9061c9",
    "Issue reciente QA pass": "#d4691f",
    "Petición": "#0a93a3",
    "Error humano": "#b5651d",
}
FALLBACK = "#b0b4bb"
TIPO_ORDER = list(TIPO_COLORS)

e = html.escape


def counter(n: int) -> str:
    return '<div class="counter">' + "".join(f"<span>{d}</span>" for d in str(n)) + "</div>"


def pie(bug: int, not_bug: int) -> str:
    total = bug + not_bug
    if total == 0:
        return '<p class="muted">Sin reportes en la ventana.</p>'
    r, c = 70, 80
    if not_bug == 0 or bug == 0:
        color, label = (BUG, "BUG") if bug else (NOT_BUG, "NOT BUG")
        body = f'<circle cx="{c}" cy="{c}" r="{r}" fill="{color}"><title>{label}: {total}</title></circle>'
    else:
        import math
        a = 2 * math.pi * bug / total
        x, y = c + r * math.sin(a), c - r * math.cos(a)
        large = 1 if bug / total > 0.5 else 0
        body = (
            f'<path d="M{c},{c} L{c},{c-r} A{r},{r} 0 {large} 1 {x:.1f},{y:.1f} Z" fill="{BUG}" '
            f'stroke="#fff" stroke-width="2"><title>BUG: {bug} ({bug*100//total}%)</title></path>'
            f'<path d="M{c},{c} L{x:.1f},{y:.1f} A{r},{r} 0 {1-large} 1 {c},{c-r} Z" fill="{NOT_BUG}" '
            f'stroke="#fff" stroke-width="2"><title>NOT BUG: {not_bug} ({not_bug*100//total}%)</title></path>'
        )
    legend = (
        f'<ul class="legend big"><li><i style="background:{BUG}"></i>BUG <b>{bug}</b></li>'
        f'<li><i style="background:{NOT_BUG}"></i>NOT BUG <b>{not_bug}</b></li></ul>'
    )
    return f'<div class="pie"><svg viewBox="0 0 160 160" width="150" height="150" role="img" aria-label="BUG {bug}, NOT BUG {not_bug}">{body}</svg>{legend}</div>'


def ticket_bars(tickets: list) -> str:
    mx = max([t["closed"] + t["open"] for t in tickets] + [1])
    step = 4 if mx <= 16 else 8 if mx <= 40 else 16
    top = ((mx + step - 1) // step) * step
    rows = []
    for t in tickets:
        tot = t["closed"] + t["open"]
        wc, wo = t["closed"] / top * 100, t["open"] / top * 100
        rows.append(
            f'<div class="hrow"><div class="hlabel" title="{e(t["label"])}">{e(t["label"])}</div>'
            f'<div class="htrack">'
            f'<div class="seg" style="width:{wc}%;background:{CLOSED}" data-tip="{e(t["label"])} · cerrados: {t["closed"]}"></div>'
            f'<div class="seg" style="width:{wo}%;background:{OPEN}" data-tip="{e(t["label"])} · abiertos: {t["open"]}"></div>'
            f'<span class="hval">{t["closed"]}/{tot}</span></div></div>'
        )
    ticks = "".join(
        f'<span style="left:{v/top*100}%">{v}</span>' for v in range(0, top + 1, step)
    )
    return (
        '<div class="hbars">' + "".join(rows)
        + f'<div class="haxis"><div></div><div class="ticks">{ticks}</div></div></div>'
        + f'<ul class="legend"><li><i style="background:{CLOSED}"></i>Tickets cerrados</li>'
        + f'<li><i style="background:{OPEN}"></i>Tickets abiertos</li></ul>'
    )


def origin_columns(by_origen: dict) -> str:
    if not by_origen:
        return '<p class="muted">Sin reportes en la ventana.</p>'
    tipos_present = [t for t in TIPO_ORDER if any(t in v for v in by_origen.values())]
    tipos_present += sorted({t for v in by_origen.values() for t in v} - set(tipos_present))
    mx = max(sum(v.values()) for v in by_origen.values())
    W, H, pad_l, pad_b, pad_t = 560, 260, 28, 96, 10
    n = len(by_origen)
    slot = (W - pad_l) / n
    bw = min(34, slot * 0.72)
    ph = H - pad_b - pad_t
    parts = []
    for i in range(mx + 1):
        y = pad_t + ph - i / mx * ph
        parts.append(f'<line x1="{pad_l}" x2="{W}" y1="{y:.1f}" y2="{y:.1f}" class="grid"/>'
                     f'<text x="{pad_l-6}" y="{y+4:.1f}" class="tick" text-anchor="end">{i}</text>')
    for idx, (origen, counts) in enumerate(by_origen.items()):
        x = pad_l + idx * slot + (slot - bw) / 2
        y = pad_t + ph
        for tipo in tipos_present:
            v = counts.get(tipo, 0)
            if not v:
                continue
            h = v / mx * ph
            y -= h
            color = TIPO_COLORS.get(tipo, FALLBACK)
            parts.append(
                f'<rect x="{x:.1f}" y="{y+1:.1f}" width="{bw:.1f}" height="{max(h-2,1):.1f}" rx="3" fill="{color}" '
                f'data-tip="{e(origen)} · {e(tipo)}: {v}"/>'
            )
        cx = x + bw / 2
        parts.append(
            f'<text transform="translate({cx:.1f},{pad_t+ph+12}) rotate(-40)" class="xlab" text-anchor="end">{e(origen)}</text>'
        )
    legend = "".join(
        f'<li><i style="background:{TIPO_COLORS.get(t, FALLBACK)}"></i>{e(t)}</li>' for t in tipos_present
    )
    return (
        f'<div class="cols"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Reportes de dev-support por origen y tipo">'
        + "".join(parts) + f'</svg><div><div class="legend-title">Tipo</div><ul class="legend col">{legend}</ul></div></div>'
    )


def task_list(tasks: list) -> str:
    if not tasks:
        return '<p class="muted">—</p>'
    items = "".join(
        f'<li class="{"done" if t.get("closed") else ""}"><a href="{e(t.get("url",""))}" target="_blank">{e(t.get("id",""))}</a> '
        f'{e(t.get("name",""))} <span class="st">{e(t.get("status",""))}</span></li>'
        for t in tasks
    )
    return f"<ul class='tasks'>{items}</ul>"


def pokemon_img(path, pokemon: str, pokedex: str) -> str:
    """Incrusta la imagen como data URI para que el HTML sea un único fichero autocontenido."""
    if path and os.path.exists(path):
        b64 = base64.b64encode(open(path, "rb").read()).decode()
        return (f'<a href="{e(pokedex)}" target="_blank" class="poke">'
                f'<img src="data:image/png;base64,{b64}" alt="{e(pokemon.title())}"></a>')
    return (f'<div class="slot">Imagen del Pokémon<br>'
            f'<a href="{e(pokedex)}" target="_blank">{e(pokemon.title())} en la Pokédex</a></div>')


def eu(iso) -> str:
    """2026-09-23 → 23/09/2026. Deja intacto lo que no sea una fecha ISO."""
    if iso and len(iso) == 10 and iso[4] == iso[7] == "-":
        y, m, d = iso.split("-")
        return f"{d}/{m}/{y}"
    return iso or ""


def slack_link(url) -> str:
    return f'<a href="{e(url)}" target="_blank">Slack</a>' if url else ""


def build(d: dict) -> str:
    rel, win, ds = d["release"], d["window"], d["dev_support"]
    pokemon = rel.get("pokemon", "")
    pokedex = rel.get("pokedex_url") or f"https://www.pokemon.com/es/pokedex/{pokemon.lower()}"
    insights = "".join(f"<li>{e(i)}</li>" for i in d.get("insights", []))
    ds_rows = "".join(
        f'<tr><td>{e(eu(r["fecha"]))}</td><td>{e(r["origen"])}</td><td><i class="dot" style="background:{TIPO_COLORS.get(r["tipo"], FALLBACK)}"></i>{e(r["tipo"])}</td>'
        f'<td>{e(r.get("titulo") or "")}</td><td>{slack_link(r.get("link"))}</td></tr>'
        for r in ds.get("records", [])
    )
    details = "".join(
        f'<details><summary>{e(t["label"])} — {t["closed"]} cerrados / {t["open"]} abiertos</summary>'
        f'<p class="crit">Criterio: {e(t.get("criteria",""))}</p>{task_list(t.get("tasks", []))}</details>'
        for t in d["tickets"]
    )
    return f"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>QA Release {e(pokemon.title())}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{{--bg:#eef0f3;--card:#fff;--ink:#14161a;--ink2:#4a4f57;--muted:#8a8f98;--line:#e6e8ec;--accent:{BUG};--tile:#0f2b36}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,sans-serif;padding:24px 16px}}
.wrap{{max-width:1180px;margin:0 auto}}
.board{{background:var(--card);border-radius:18px;padding:28px;display:grid;grid-template-columns:1fr 1fr;gap:28px 40px;box-shadow:0 2px 12px rgba(0,0,0,.06)}}
.cell{{min-width:0}}
h1,h2,.display{{font-family:"Archivo Black",Inter,sans-serif;letter-spacing:.01em;margin:0}}
.hero h1{{color:var(--accent);font-size:36px;line-height:1.1;text-transform:uppercase;overflow-wrap:anywhere}}
.hero .meta{{color:var(--ink2);margin-top:8px}}
.slot{{border:2px dashed var(--line);border-radius:14px;color:var(--muted);display:flex;align-items:center;justify-content:center;text-align:center;min-height:120px;padding:12px;font-size:13px}}
.slot a{{color:var(--ink2)}}
.hero{{display:grid;grid-template-columns:200px 1fr;gap:20px;align-items:center}}
.poke img{{width:100%;height:auto;display:block}}
.ds-head{{display:flex;align-items:center;gap:24px;flex-wrap:wrap}}
.ds-head h2{{font-size:34px;color:var(--tile)}}
.counter{{display:inline-flex;gap:6px}}
.counter span{{background:var(--tile);color:#fff;font:400 44px/1 "Archivo Black",sans-serif;padding:10px 12px;border-radius:10px;min-width:48px;text-align:center}}
.pie{{display:flex;align-items:center;gap:18px}}
.legend{{list-style:none;padding:0;margin:10px 0 0;display:flex;gap:16px;flex-wrap:wrap;color:var(--ink2);font-size:13px}}
.legend.big{{flex-direction:column;gap:6px;font-size:18px;color:var(--ink);margin:0}}
.legend.col{{flex-direction:column;gap:4px;margin:4px 0 0}}
.legend-title{{color:var(--muted);font-size:13px}}
.legend i,.dot{{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px}}
.hbars{{margin-top:8px}}
.hrow,.haxis{{display:grid;grid-template-columns:150px 1fr;align-items:center;gap:12px}}
.hrow{{height:52px;border-bottom:1px solid var(--line)}}
.hlabel{{text-align:right;font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
.htrack{{display:flex;align-items:center;height:40px;position:relative;gap:2px}}
.seg{{height:100%;border-radius:0 4px 4px 0;min-width:0}}
.seg:first-child{{border-radius:0}}
.hval{{margin-left:8px;color:var(--ink2);font-size:13px;white-space:nowrap}}
.ticks{{position:relative;height:28px}}
.ticks span{{position:absolute;transform:translateX(-50%);top:4px;font-size:18px;color:var(--ink2)}}
.cols{{display:grid;grid-template-columns:1fr 170px;gap:12px;align-items:start}}
.cols svg{{width:100%;height:auto}}
.grid{{stroke:var(--line);stroke-width:1}}
.tick{{font-size:11px;fill:var(--muted)}}
.xlab{{font-size:11px;fill:var(--ink2)}}
.backlog{{display:flex;align-items:center;gap:20px}}
.backlog h2{{font-size:32px;line-height:1.05;color:var(--tile)}}
.sub{{color:var(--muted);font-size:12px;margin-top:6px}}
.section{{background:var(--card);border-radius:18px;padding:24px 28px;margin-top:20px}}
.section h3{{margin:0 0 10px;font-size:18px}}
.section ul{{margin:0;padding-left:20px}}
details{{border-top:1px solid var(--line);padding:10px 0}}
summary{{cursor:pointer;font-weight:600}}
.crit,.muted{{color:var(--muted);font-size:13px}}
.tasks{{font-size:13px}} .tasks li.done{{color:var(--muted)}} .tasks a{{color:{CLOSED};font-weight:600;text-decoration:none}}
.st{{background:var(--bg);border-radius:6px;padding:0 6px;font-size:11px;color:var(--ink2)}}
table{{width:100%;border-collapse:collapse;font-size:13px}}
th{{text-align:left;color:var(--muted);font-weight:500;border-bottom:1px solid var(--line);padding:6px}}
td{{border-bottom:1px solid var(--line);padding:6px;vertical-align:top}}
.tablewrap{{overflow-x:auto}}
#tip{{position:fixed;pointer-events:none;background:#14161a;color:#fff;padding:6px 10px;border-radius:8px;font-size:12px;opacity:0;transition:opacity .1s;z-index:9}}
[data-tip]{{cursor:default}} [data-tip]:hover{{filter:brightness(.92)}}
@media (max-width:860px){{.board{{grid-template-columns:1fr;padding:18px}}.hero{{grid-template-columns:1fr}}.cols{{grid-template-columns:1fr}}.hrow,.haxis{{grid-template-columns:110px 1fr}}.hlabel{{font-size:15px}}.hero h1{{font-size:30px}}}}
</style></head><body><div class="wrap">
<div class="board">
  <div class="cell hero">
    {pokemon_img(rel.get("pokemon_image"), pokemon, pokedex)}
    <div><h1>{e(pokemon)}</h1>
      <div class="meta">{e(rel.get("sprint",""))} · {e(rel.get("dates",""))}</div>
      <div class="sub">Datos del {e(eu(win["from"]))} al {e(eu(win["to"]))}</div></div>
  </div>
  <div class="cell">
    <div class="ds-head"><h2>dev-support</h2>{counter(ds["total"])}{pie(ds["bug"], ds["not_bug"])}</div>
  </div>
  <div class="cell">{ticket_bars(d["tickets"])}</div>
  <div class="cell">{origin_columns(ds["by_origen"])}</div>
  <div class="cell"><div class="slot">QA Release Link here!</div></div>
  <div class="cell backlog"><h2>TOTAL BUGS<br>IN BACKLOG</h2>{counter(d["backlog_total"])}</div>
</div>
<div class="section"><h3>Análisis</h3><ul>{insights}</ul></div>
<div class="section"><h3>Tickets del periodo</h3>{details}
  <p class="crit">Bugs en backlog: {e(d.get("backlog_criteria",""))}</p></div>
<div class="section"><h3>Reportes de dev-support</h3><div class="tablewrap"><table>
  <tr><th>Fecha</th><th>Origen</th><th>Tipo</th><th>Título</th><th></th></tr>{ds_rows}</table></div>
  <p class="crit">BUG = Tipo «Issue …» (NO reciente / reciente QA pass / reciente sin QA). El resto cuenta como NOT BUG.</p></div>
<p class="crit" style="text-align:center">Generado el {e(eu(d.get("generated_at","")))} · /clickup-report-qa</p>
</div>
<div id="tip"></div>
<script>
const tip=document.getElementById('tip');
document.addEventListener('mousemove',ev=>{{const t=ev.target.closest('[data-tip]');
 if(!t){{tip.style.opacity=0;return}} tip.textContent=t.dataset.tip;tip.style.opacity=1;
 tip.style.left=Math.min(ev.clientX+12,innerWidth-tip.offsetWidth-8)+'px';tip.style.top=(ev.clientY+14)+'px';}});
</script></body></html>"""


if __name__ == "__main__":
    data = json.load(open(sys.argv[1]))
    with open(sys.argv[2], "w") as fh:
        fh.write(build(data))
    print(sys.argv[2])
