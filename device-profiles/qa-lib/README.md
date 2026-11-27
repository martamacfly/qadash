# qa-lib — perfiles de dispositivo para qa-auto y qa-exploratorio

`npm run setup` enlaza este fichero en `<carpeta de features>/qa-lib/personas.js`, junto a
`personas.json`. Lo usan los scripts de Playwright de `qa-auto` y `qa-exploratorio` para el campo
«En móviles».

Requiere `playwright-core` y, si la persona necesita sesión, el storage-state del login de QA
(`../.auth/storage-state.json`). Variable obligatoria: `QA_BASE` = URL del entorno que se prueba.

- `personas.js` — perfiles de dispositivo de `../personas.json`: `openAs(id, {anon})` abre el navegador con
  su móvil (dispositivo de Playwright, WebKit≈Safari iOS o Chrome≈Android, idioma, zona horaria, modo
  oscuro, reducir movimiento, letra grande, red lenta o con cortes); `list('default'|'all'|'id1,id2')`;
  `shot(page, persona, dir, nombre)` = captura + `a11y` (controles táctiles < 44 px, sin nombre, texto
  desbordado, scroll horizontal); `reopen(page)` sale y vuelve a entrar; `cutNetwork(ctx, ms)`. Los
  participantes (`role: participant`) se abren sin sesión. La letra grande escala lo que va en rem/em,
  no los px fijos.

Los scripts propios de tu producto (sesiones en vivo, llamadas a su API…) no van en este repo: guárdalos
junto a tu perfil de equipo y apúntalos desde un playbook (`product.playbooks`).
