# Esquema de report.json

```json
{
  "release": {
    "version": "2.4.5",
    "pokemon": "Jynx",
    "sprint": "Sprint 19",
    "dates": "14/09/26 - 27/09/2026",
    "doc_url": "https://app.clickup.com/<workspace>/docs/<doc>/<page>",
    "pokedex_url": "https://www.pokemon.com/es/pokedex/jynx",
    "pokemon_image": "[ruta_local]/<reportDir>/img/jynx.png"
  },
  "window": {"from": "2026-09-23", "to": "2026-10-07"},
  "tickets": [
    {
      "label": "Bugs Prod.",
      "closed": 1, "open": 9,
      "criteria": "bug + production, PD ≥ 72840",
      "tasks": [{"id": "TASK-123", "name": "…", "status": "done", "url": "https://app.clickup.com/t/…", "closed": true}]
    },
    {"label": "Bugs new features", "closed": 0, "open": 0, "criteria": "…", "tasks": []},
    {"label": "New Features", "closed": 0, "open": 0, "criteria": "…", "tasks": []}
  ],
  "backlog_total": 184,
  "backlog_criteria": "tag bug, estado distinto de done/closed, espacio Product Development",
  "dev_support": "<contenido íntegro de devsupport.json generado por fetch_devsupport.py>",
  "insights": ["Frase con números.", "…"],
  "generated_at": "2026-10-07 11:30"
}
```

`dev_support` es el objeto JSON (no una cadena) que devuelve `fetch_devsupport.py`.
Mantén el orden de `tickets` (Bugs Prod., Bugs new features, New Features) igual que en la imagen.
