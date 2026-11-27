#!/usr/bin/env python3
"""Genera el informe REPORT-QA-AUTO de una ejecución de qa-auto.

Uso:
    python3 build_report.py <carpeta-del-log> [--feature "Nombre de la feature"] [--out ruta.html]

Lee <carpeta-del-log>/report.json, comprime las capturas con `sips` (macOS) y las
incrusta en base64 en un único HTML listo para publicar con la herramienta Artifact.
Si el HTML no cabe en ~14,5 MB ni con la compresión más fuerte, escribe las capturas
en <carpeta>/report-qa-auto-shots/ y deja un files-map.json para publicarlas aparte.

No inventa datos: lo que no está en report.json no aparece; las capturas que no se
encuentran en disco salen marcadas como «captura no encontrada».
"""
import argparse
import base64
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from urllib.parse import urlparse

SKILL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE = os.path.join(SKILL_DIR, "templates", "report-qa-auto.html")
BUDGET = int(14.5 * 1024 * 1024)
TIERS = [(1280, 62), (1024, 52), (860, 45), (720, 38)]
MAX_SHOTS_PER_SCENARIO = 8

STATUS = {
    "pass": "pass", "passed": "pass", "ok": "pass", "1": "pass",
    "fail": "fail", "failed": "fail", "ko": "fail", "5": "fail",
    "retest": "retest", "4": "retest",
    "blocked": "blocked", "2": "blocked",
    "skip": "skipped", "skipped": "skipped", "manual": "skipped",
    "notrunnable": "notrunnable", "not-runnable": "notrunnable", "no-ejecutable": "notrunnable",
    "untested": "untested", "3": "untested",
}
STATUS_LABEL = {
    "pass": "Pass", "fail": "Fail", "retest": "Retest", "blocked": "Blocked",
    "skipped": "Skipped", "notrunnable": "No ejecutable", "untested": "Untested",
}
STEP_LABEL = {"pass": "OK", "fail": "FALLA", "skipped": "No ejecutado", "retest": "Retest",
              "blocked": "Bloqueado", "untested": "No ejecutado", "notrunnable": "No ejecutado"}
GROUPS = [
    ("fail", "Fallidos"),
    ("retest", "Retest / bloqueados"),
    ("warn", "Pass con avisos"),
    ("pass", "Pass"),
    ("skipped", "Saltados y no ejecutables"),
]

e = lambda s: html.escape("" if s is None else str(s), quote=True)


def norm_status(v):
    if v is None:
        return "untested"
    return STATUS.get(str(v).strip().lower().replace(" ", ""), str(v).strip().lower())


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower() or "feature"


def resolve(log_dir, p):
    if not p:
        return None
    cands = [p] if os.path.isabs(p) else [
        os.path.join(log_dir, p),
        os.path.join(log_dir, "screenshots", os.path.basename(p)),
        os.path.join(log_dir, "mcp", os.path.basename(p)),
    ]
    for c in cands:
        if os.path.isfile(c):
            return c
    return None


def collect_shots(sc):
    """Lista ordenada de capturas del escenario: (ruta, pie, tipo)."""
    out, seen = [], set()

    def add(path, caption, kind):
        if path and path not in seen:
            seen.add(path)
            out.append((path, caption, kind))

    st = sc.get("startScreenshot")
    if st:
        add(st, "Estado inicial", "start")
    for i, step in enumerate(sc.get("steps") or [], 1):
        shot = step.get("screenshot")
        if shot:
            kind = "fail" if norm_status(step.get("status")) == "fail" else "pass"
            cap = f"{step.get('keyword', '')} {step.get('text', '')}".strip()
            if step.get("observed"):
                cap += f" — {step['observed']}"
            add(shot, cap, kind)
    for s in sc.get("screenshots") or []:
        if isinstance(s, str):
            add(s, "", "pass")
        else:
            add(s.get("file") or s.get("path"), s.get("caption", ""),
                "fail" if norm_status(s.get("result") or s.get("kind")) == "fail" else
                ("start" if (s.get("kind") == "start") else "pass"))
    return out


def compress(src, dst, maxdim, q):
    r = subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(q),
                        "-Z", str(maxdim), src, "--out", dst],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return r.returncode == 0 and os.path.isfile(dst)


def testrail_base(report):
    url = (report.get("testrailRun") or {}).get("url")
    if not url:
        return None
    u = urlparse(url)
    return f"{u.scheme}://{u.netloc}/index.php?/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("log_dir")
    ap.add_argument("--feature")
    ap.add_argument("--out")
    a = ap.parse_args()

    log_dir = os.path.abspath(a.log_dir)
    rj = os.path.join(log_dir, "report.json")
    if not os.path.isfile(rj):
        sys.exit(f"No existe {rj}")
    with open(rj, encoding="utf-8") as f:
        R = json.load(f)

    scenarios = R.get("scenarios") or []
    features = sorted({s.get("feature") for s in scenarios if s.get("feature")})
    feature = a.feature or R.get("feature") or (features[0] if len(features) == 1 else None) or "qa-auto"
    report_name = f"REPORT-QA-AUTO {feature}"
    out = a.out or os.path.join(log_dir, f"REPORT-QA-AUTO-{slugify(feature)}.html")
    tr_base = testrail_base(R)
    run = R.get("testrailRun") or {}

    # ---- normalizar escenarios ----
    norm = []
    for i, s in enumerate(scenarios, 1):
        st = norm_status(s.get("status"))
        signals = s.get("signals") or []
        warn = st == "pass" and bool(signals)
        group = "warn" if warn else ("retest" if st in ("retest", "blocked") else
                                     ("skipped" if st in ("skipped", "notrunnable", "untested") else st))
        case_id = s.get("caseId") or (s.get("testrail") or {}).get("caseId")
        key = f"C{case_id}" if case_id else f"S{s.get('n', i)}"
        if s.get("browser"):
            key += f"-{s.get('browser')}-{s.get('viewport', '')}"
        norm.append(dict(raw=s, st=st, warn=warn, group=group, case=case_id, key=key,
                         shots=collect_shots(s)[:MAX_SHOTS_PER_SCENARIO]))

    # ---- capturas: compresión adaptativa ----
    all_paths, missing = [], []
    for n in norm:
        for p, _, _ in n["shots"]:
            rp = resolve(log_dir, p)
            if rp:
                all_paths.append(rp)
            else:
                missing.append(p)
    uniq = list(dict.fromkeys(all_paths))
    tmp = tempfile.mkdtemp(prefix="rqa-")
    data_uri, external = {}, False
    try:
        if not shutil.which("sips") and uniq:
            sys.exit("Falta `sips` (macOS) para comprimir las capturas")
        chosen = None
        for maxdim, q in TIERS:
            total, ok = 0, {}
            for idx, src in enumerate(uniq):
                dst = os.path.join(tmp, f"{maxdim}-{idx}.jpg")
                if compress(src, dst, maxdim, q):
                    ok[src] = dst
                    total += os.path.getsize(dst) * 4 // 3 + 40
            if total < BUDGET - 400_000:
                chosen = ok
                break
            chosen = ok
        else:
            external = bool(uniq)
        if not external:
            for src, dst in chosen.items():
                with open(dst, "rb") as fh:
                    data_uri[src] = "data:image/jpeg;base64," + base64.b64encode(fh.read()).decode()
        else:
            shots_dir = os.path.join(log_dir, "report-qa-auto-shots")
            os.makedirs(shots_dir, exist_ok=True)
            fmap = {}
            for idx, (src, dst) in enumerate(chosen.items()):
                name = f"{idx:04d}.jpg"
                shutil.copy(dst, os.path.join(shots_dir, name))
                data_uri[src] = f"shots/{name}"
                fmap[f"shots/{name}"] = os.path.join(shots_dir, name)
            with open(os.path.join(log_dir, "files-map.json"), "w") as fh:
                json.dump(fmap, fh, indent=1)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # ---- recuentos ----
    cnt = {k: 0 for k in ("pass", "warn", "fail", "retest", "skipped")}
    for n in norm:
        if n["warn"]:
            cnt["warn"] += 1
        if n["st"] == "pass":
            cnt["pass"] += 1
        elif n["st"] == "fail":
            cnt["fail"] += 1
        elif n["st"] in ("retest", "blocked"):
            cnt["retest"] += 1
        else:
            cnt["skipped"] += 1
    not_runnable = R.get("notRunnable") or []
    total = len(norm)

    # ---- cabecera ----
    P = []
    env = R.get("environment", "")
    host = urlparse(env).netloc if env else ""
    # envType lo pone qa-auto (production / staging / ED, según los entornos del perfil de equipo).
    env_type = {"production": "producción", "staging": "staging", "ED": "ED"}.get(
        R.get("envType", ""), "staging" if "staging" in host else "ED")
    eyebrow = ["QA-AUTO"]
    if R.get("ticket"):
        eyebrow.append(e(R["ticket"]))
    if run.get("runId"):
        eyebrow.append(f"Run R{e(run['runId'])}")
    eyebrow.append(env_type)
    P.append(f'<div class="eyebrow">{" · ".join(eyebrow)}</div>')
    P.append(f"<h1>{e(report_name)}</h1>")
    scope = R.get("scope") or (
        f"Ejecución automática de {total} escenarios BDD" + (f" del run R{run['runId']} de TestRail" if run.get("runId") else "")
        + (f" contra {env}" if env else "") + ".")
    P.append(f'<p class="subhead">{e(scope)}</p>')
    meta = []
    ts = R.get("timestamp", "")
    if ts:
        meta.append(f"<span><b>Fecha</b> {e(ts.replace('T', ' ')[:16])}</span>")
    if env:
        meta.append(f'<span><b>Entorno</b> <a href="{e(env)}">{e(host or env)}</a></span>')
    if R.get("user"):
        meta.append(f"<span><b>Usuario</b> {e(R['user'])}</span>")
    if R.get("engine"):
        meta.append(f"<span><b>Motor</b> {e(R['engine'])}</span>")
    matrix = R.get("matrix") or []
    meta.append(f"<span><b>Navegador</b> {e(', '.join(matrix) if matrix else 'Chrome headless')}</span>")
    if run.get("url"):
        meta.append(f'<span><b>TestRail</b> <a href="{e(run["url"])}">R{e(run.get("runId", ""))}</a></span>')
    if R.get("duration"):
        meta.append(f"<span><b>Duración</b> {e(R['duration'])}</span>")
    meta.append(f"<span><b>QA</b> {e(R.get('qa', ''))}</span>")
    P.append('<div class="meta-row">' + "".join(meta) + "</div>")
    if R.get("verdict"):
        P.append(f'<div class="verdict"><b>Resumen:</b> {e(R["verdict"])}</div>')

    stats = [("st-pass", cnt["pass"], "Pass"), ("st-warn", cnt["warn"], "Pass con avisos"),
             ("st-fail", cnt["fail"], "Fail"), ("st-retest", cnt["retest"], "Retest / blocked"),
             ("st-skip", cnt["skipped"] + len(not_runnable), "Saltados / no ejecutables"),
             ("hl-teal", total + len(not_runnable), "Total")]
    P.append('<div class="stats" aria-label="Resumen de resultados">' + "".join(
        f'<div class="stat-card {c}"><div class="n">{n}</div><div class="lbl">{l}</div></div>' for c, n, l in stats) + "</div>")

    # ---- qué se ha probado ----
    P.append('<section class="hl-blue"><div class="kicker">Alcance</div><h2 class="hl">Qué se ha probado</h2>')
    P.append('<p class="section-intro">Resultado por bloque funcional. Cada escenario de abajo lleva sus pasos, '
             'lo que se observó y las capturas, para confirmar o corregir el veredicto.</p>')
    by_feat = {}
    for n in norm:
        f_ = n["raw"].get("feature") or "Sin feature"
        d = by_feat.setdefault(f_, {"pass": 0, "warn": 0, "fail": 0, "retest": 0, "skipped": 0})
        d[n["group"] if n["group"] != "warn" else "warn"] += 1
    P.append('<div class="tbl-wrap"><table><thead><tr><th>Bloque</th><th class="num">Pass</th><th class="num">Avisos</th><th class="num">Fail</th>'
             '<th class="num">Retest</th><th class="num">Saltados</th></tr></thead><tbody>')
    for f_, d in by_feat.items():
        P.append(f'<tr><td>{e(f_)}</td><td class="num">{d["pass"] + d["warn"]}</td><td class="num">{d["warn"]}</td>'
                 f'<td class="num">{d["fail"]}</td><td class="num">{d["retest"]}</td><td class="num">{d["skipped"]}</td></tr>')
    P.append("</tbody></table></div>")
    if R.get("notTested"):
        P.append('<div class="callout hl-yellow"><strong>Sin probar:</strong><ul class="clean">' +
                 "".join(f"<li>{e(x)}</li>" for x in R["notTested"]) + "</ul></div>")
    if R.get("notes"):
        P.append('<div class="callout hl-blue"><strong>Notas de la ejecución:</strong><ul class="clean">' +
                 "".join(f"<li>{e(x)}</li>" for x in R["notes"]) + "</ul></div>")
    P.append("</section>")

    # ---- revisión ----
    P.append('<div class="review-bar" role="region" aria-label="Revisión de resultados"><div class="row">'
             '<div class="progress"><div class="txt"><span id="rvTxt"></span><span id="rvKo"></span></div>'
             '<div class="track"><div class="ok-part" id="rvOk"></div><div class="ko-part" id="rvKoBar"></div></div></div>'
             '<div class="filters" role="group" aria-label="Filtrar">'
             + "".join(f'<button class="fbtn" type="button" data-f="{f}" aria-pressed="{"true" if f == "all" else "false"}">{l}</button>'
                       for f, l in [("all", "Todos"), ("fail", "Fail"), ("retest", "Retest"), ("warn", "Avisos"),
                                    ("pass", "Pass"), ("pending", "Sin revisar"), ("ko", "Incorrectos")])
             + '</div><input class="search" id="search" type="search" placeholder="Buscar caso o texto" aria-label="Buscar">'
             '<button class="btn" type="button" id="expandAll">Desplegar todo</button>'
             '<button class="btn" type="button" id="copyKo">Copiar incorrectos</button>'
             "</div></div>")

    # ---- escenarios ----
    P.append('<section class="hl-teal"><div class="kicker">Evidencia</div><h2 class="hl">Escenarios ejecutados</h2>'
             '<p class="section-intro">Marca cada resultado como <b>Correcto</b> o <b>Incorrecto</b> (con una nota). '
             'La revisión se guarda en este navegador; «Copiar incorrectos» genera la lista para pegársela a Claude '
             'y corregir TestRail.</p>')
    for gkey, glabel in GROUPS:
        items = [n for n in norm if n["group"] == gkey]
        if not items:
            continue
        g_open = " open" if gkey == "fail" else ""
        P.append(f'<details class="grp" data-group="{gkey}"{g_open}><summary class="group-title">{e(glabel)} · {len(items)}</summary>')
        for n in items:
            s = n["raw"]
            st = n["st"]
            pill_cls = "warn" if n["warn"] else st
            pill_txt = "Pass con avisos" if n["warn"] else STATUS_LABEL.get(st, st)
            title = s.get("scenario") or s.get("title") or (f"Caso C{n['case']}" if n["case"] else f"Escenario {s.get('n', '')}")
            label = (f"C{n['case']}" if n["case"] else f"#{s.get('n', '')}") + f" {title}"
            if s.get("browser"):
                label += f" [{s.get('browser')} {s.get('viewport', '')}]"
            head = [f'<span class="pill {pill_cls}">{e(pill_txt)}</span>']
            if s.get("n") is not None:
                head.append(f'<span class="ref">#{e(s["n"])}</span>')
            if n["case"]:
                if tr_base:
                    head.append(f'<a class="ref" href="{e(tr_base)}cases/view/{e(n["case"])}">C{e(n["case"])}</a>')
                else:
                    head.append(f'<span class="ref">C{e(n["case"])}</span>')
            tid = (s.get("testrail") or {}).get("testId") or s.get("testId")
            if tid and tr_base:
                head.append(f'<a class="ref" href="{e(tr_base)}tests/view/{e(tid)}">T{e(tid)}</a>')
            if s.get("browser"):
                head.append(f'<span class="ref">{e(s["browser"])} @ {e(s.get("viewport", "default"))}</span>')
            if s.get("elapsed"):
                head.append(f'<span class="ref">{e(s["elapsed"])}</span>')
            posted = (s.get("testrail") or {}).get("resultPosted")
            if posted is False:
                head.append('<span class="ref">no subido a TestRail</span>')
            for t in s.get("tags") or []:
                head.append(f'<span class="tag">{e(t)}</span>')
            P.append(f'<article class="scn" data-key="{e(n["key"])}" data-status="{e(st if st in ("pass","fail","retest","blocked") else "skipped")}" '
                     f'data-warn="{1 if n["warn"] else 0}" data-group="{gkey}" data-label="{e(label)}" data-status-label="{e(pill_txt)}">')
            P.append('<div class="scn-head">' + "".join(head) + "</div>")
            P.append(f"<h3>{e(title)}</h3>")
            if s.get("feature") and len(by_feat) > 1:
                P.append(f'<div class="feature">{e(s["feature"])}</div>')
            detail = s.get("detail") or s.get("observed") or s.get("reason")
            if detail:
                P.append(f'<p class="detail">{e(detail)}</p>')
            ver = s.get("verification") or {}
            if ver.get("verdict"):
                vmark = {"confirmado": "✓ Revisado", "dudoso": "? Dudoso en la revisión", "contradice": "✗ La revisión lo contradijo"}
                P.append(f'<p class="detail"><b>{e(vmark.get(ver["verdict"], ver["verdict"]))}</b>'
                         f'{" — " + e(ver["reason"]) if ver.get("reason") else ""}</p>')

            steps = s.get("steps") or []
            nshots = len(n["shots"])
            body = []
            if steps:
                body.append('<div class="tbl-wrap"><table class="steps"><tbody>')
                for stp in steps:
                    ss = norm_status(stp.get("status"))
                    extra = ""
                    if stp.get("observed"):
                        extra += f'<span class="obs">Visto: {e(stp["observed"])}</span>'
                    if stp.get("error"):
                        extra += f'<span class="err">{e(stp["error"])}</span>'
                    body.append(f'<tr><td class="kw">{e(stp.get("keyword", ""))}</td><td>{e(stp.get("text", ""))}{extra}</td>'
                                f'<td class="res"><span class="pill {e(ss)}">{e(STEP_LABEL.get(ss, ss))}</span></td></tr>')
                body.append("</tbody></table></div>")
            sig = s.get("signals") or []
            if sig:
                body.append('<div class="signals"><b>Señales técnicas</b><ul>' + "".join(
                    f'<li>Step {e(x.get("step", "?"))} · {e(x.get("type", ""))} · {e(x.get("severity", ""))} — {e(x.get("detail", ""))}</li>'
                    for x in sig) + "</ul></div>")
            if n["shots"]:
                body.append('<ol class="shots">')
                for p, cap, kind in n["shots"]:
                    rp = resolve(log_dir, p)
                    kpill = {"fail": ("fail", "Fallo"), "start": ("skipped", "Inicio")}.get(kind, ("pass", "OK"))
                    capt = f'<p class="cap"><span class="pill {kpill[0]}">{kpill[1]}</span><span>{e(cap or os.path.basename(p))}</span></p>'
                    if rp and rp in data_uri:
                        body.append(f'<li><button class="shot k-{kind}" type="button" aria-label="Ampliar captura">'
                                    f'<img loading="lazy" src="{data_uri[rp]}" alt="{e(cap or os.path.basename(p))}"></button>{capt}</li>')
                    else:
                        body.append(f'<li><div class="missing">Captura no encontrada: {e(p)}</div>{capt}</li>')
                body.append("</ol>")
            elif st in ("pass", "fail"):
                body.append('<p class="no-shots">Sin capturas asociadas a este escenario: el resultado no se puede confirmar visualmente.</p>')
            if body:
                summ = []
                if steps:
                    summ.append(f"{len(steps)} pasos")
                if nshots:
                    summ.append(f"{nshots} capturas")
                if sig:
                    summ.append(f"{len(sig)} señales")
                open_attr = " open" if st == "fail" else ""
                P.append(f'<details{open_attr}><summary>{e(" · ".join(summ) or "Detalle")}</summary>' + "".join(body) + "</details>")
            P.append('<div class="review"><span class="lbl">Revisión QA</span>'
                     '<button class="rv ok" type="button" aria-pressed="false">Correcto</button>'
                     '<button class="rv ko" type="button" aria-pressed="false">Incorrecto</button>'
                     f'<textarea hidden placeholder="Qué ves distinto: resultado real, por qué el veredicto no vale…" aria-label="Nota de revisión {e(label)}"></textarea></div>')
            P.append("</article>")
        P.append("</details>")
    if not norm:
        P.append('<p class="empty">No hay escenarios en report.json.</p>')
    P.append("</section>")

    # ---- no ejecutables / limpieza ----
    if not_runnable:
        P.append('<section class="hl-orange"><div class="kicker">TestRail</div><h2 class="hl">Casos no ejecutables</h2>'
                 '<div class="tbl-wrap"><table><thead><tr><th>Caso</th><th>Motivo</th></tr></thead><tbody>')
        for x in not_runnable:
            if isinstance(x, dict):
                P.append(f'<tr><td class="mono">C{e(x.get("caseId", ""))}</td><td>{e(x.get("reason", "sin escenario BDD"))}</td></tr>')
            else:
                P.append(f'<tr><td class="mono">{e(x)}</td><td>sin escenario BDD</td></tr>')
        P.append("</tbody></table></div></section>")
    if R.get("cleanup"):
        P.append('<section class="hl-violet"><div class="kicker">Limpieza</div><h2 class="hl">Datos creados por la ejecución</h2>'
                 '<div class="tbl-wrap"><table><thead><tr><th>Qué</th><th>Detalle</th></tr></thead><tbody>')
        for x in R["cleanup"]:
            if isinstance(x, dict):
                P.append(f'<tr><td>{e(x.get("what", ""))}</td><td class="mono">{e(x.get("detail", ""))}</td></tr>')
            else:
                P.append(f'<tr><td colspan="2">{e(x)}</td></tr>')
        P.append("</tbody></table></div></section>")

    foot = ["qa-auto · " + e(R.get("engine") or "Playwright headless")]
    if run.get("runId"):
        foot.append(f"Run TestRail R{e(run['runId'])}")
    foot.append(f"{e(R.get('qa', ''))} · {e(ts[:10])}")
    P.append("<footer>" + "".join(f"<span>{x}</span>" for x in foot) + "</footer>")

    with open(TEMPLATE, encoding="utf-8") as fh:
        tpl = fh.read()
    storage_key = "rqa-" + slugify(feature) + "-" + re.sub(r"[^0-9]", "", ts)[:12] + (f"-r{run['runId']}" if run.get("runId") else "")
    page = (tpl.replace("{{TITLE}}", e(report_name))
               .replace("{{STORAGE_KEY}}", json.dumps(storage_key))
               .replace("{{REPORT_NAME}}", json.dumps(report_name, ensure_ascii=False))
               .replace("{{CONTENT}}", "\n".join(P)))
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(page)

    size = os.path.getsize(out)
    no_shots = [n["key"] for n in norm if not n["shots"] and n["st"] in ("pass", "fail")]
    print(json.dumps({
        "html": out,
        "title": report_name,
        "sizeMB": round(size / 1024 / 1024, 2),
        "scenarios": total,
        "counts": cnt,
        "imagesEmbedded": len(data_uri) if not external else 0,
        "externalShots": external,
        "filesMap": os.path.join(log_dir, "files-map.json") if external else None,
        "missingScreenshots": missing,
        "scenariosWithoutScreenshots": no_shots,
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
