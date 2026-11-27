# ISTQB — Certificación y Marco de Conocimiento

## Niveles de Certificación ISTQB

| Nivel | Certificación | Enfoque |
|-------|--------------|---------|
| Foundation | CTFL (Certified Tester Foundation Level) | Base universal del testing |
| Advanced | CTAL-TM (Test Manager) | Gestión de equipos y ciclos |
| Advanced | CTAL-TA (Test Analyst) | Diseño y análisis de pruebas |
| Advanced | CTAL-TTA (Technical Test Analyst) | Testing técnico y automatización |
| Expert | CT-XTE (Expert Test Environment) | Arquitectura de entornos |
| Specialist | CT-AI, CT-SEC, CT-PT, CT-MBT, etc. | Áreas especializadas |

---

## CTFL — Fundamentos esenciales (Foundation Level)

### Capítulo 1: ¿Qué es el testing?

**7 principios del testing (ISTQB):**

1. **El testing muestra la presencia de defectos, no su ausencia**
   → Aunque pasen todos los casos, no se puede garantizar que el software no tiene bugs.

2. **El testing exhaustivo es imposible**
   → Combinar entradas, precondiciones y secuencias es infinito. Se prioriza por riesgo.

3. **El testing temprano ahorra tiempo y dinero (shift-left)**
   → Detectar un defecto en requisitos cuesta 10x menos que en producción.

4. **Los defectos se agrupan (Clustering)**
   → El 80% de los defectos se concentra en el 20% de los módulos. Focaliza ahí.

5. **Los pesticidas se vuelven ineficaces**
   → Ejecutar siempre los mismos casos deja de encontrar bugs nuevos. Rota y actualiza.

6. **El testing depende del contexto**
   → Un sistema médico requiere estrategia diferente a una app de entretenimiento.

7. **La ausencia de errores es una falacia**
   → Software sin bugs pero que no cumple las necesidades del usuario = fallo de calidad.

---

### Capítulo 2: Testing a lo largo del ciclo de vida (STLC)

**Niveles de prueba:**

| Nivel | Qué se prueba | Quién | Cuándo |
|-------|--------------|-------|--------|
| Unitario | Componente aislado | Dev | Durante desarrollo |
| Integración | Interacción entre componentes | Dev / QA | Tras integrar módulos |
| Sistema | Sistema completo end-to-end | QA | Tras integración completa |
| Aceptación (UAT) | Cumplimiento de necesidades de negocio | Cliente / PO | Antes de release |

**Tipos de prueba:**

| Tipo | Objetivo |
|------|---------|
| Funcional | ¿El sistema hace lo que debe hacer? |
| No funcional | ¿Cómo lo hace? (rendimiento, seguridad, usabilidad) |
| Caja blanca | Prueba la estructura interna del código |
| Caja negra | Prueba desde fuera sin conocer el código |
| Caja gris | Combinación de ambas |
| Regresión | Verificar que cambios no rompen funcionalidad existente |
| Retesting | Verificar que un bug concreto fue corregido |
| Smoke / Sanity | Verificación rápida de que el build es estable para probar |

---

### Capítulo 3: Técnicas de diseño de pruebas estáticas

**Revisiones (Static Testing):**

| Tipo | Características | Cuándo usar |
|------|----------------|-------------|
| Revisión informal | Sin proceso definido, rápida | Documentos de trabajo |
| Walkthrough | Autor guía la revisión, educativa | Compartir conocimiento |
| Revisión técnica | Pares técnicos, defectos técnicos | Diseño, código |
| Inspección | Formal, roles definidos, métricas | Documentos críticos |

**Análisis estático:**
- Revisión de requisitos sin ejecutar el sistema
- Checklist de revisión de historias de usuario
- Detección de ambigüedades antes de desarrollo

---

### Capítulo 4: Técnicas de prueba dinámica

Ver `references/tecnicas-istqb.md` para detalle completo de:
- Partición de Equivalencia (EP)
- Análisis de Valores Límite (BVA)
- Tabla de Decisión
- Transición de Estado
- Caso de Uso
- Error Guessing
- Testing Exploratorio

**Cobertura de código (caja blanca):**

| Criterio | Descripción | % objetivo |
|----------|-------------|-----------|
| Cobertura de sentencias | Cada línea ejecutada al menos una vez | ≥ 80% |
| Cobertura de ramas | Cada rama (if/else) ejecutada | ≥ 70% |
| Cobertura de condiciones | Cada condición booleana true/false | ≥ 60% |
| Cobertura de rutas (MC/DC) | Cada ruta independiente | Crítico/aeroespacial |

---

### Capítulo 5: Gestión de pruebas

**Proceso de gestión de defectos:**
```
Nuevo → Asignado → En progreso → Resuelto → Verificado → Cerrado
                                           ↓
                                      Reabierto (si falla la verificación)
```

**Clasificación ISTQB de defectos:**
- **Error** → Acción humana que produce un incorrecto resultado
- **Defecto / Bug** → Imperfección en el producto (código, doc, datos)
- **Fallo** → Comportamiento incorrecto observable en ejecución

---

## CTAL-TA — Conocimiento avanzado de Test Analyst

### Técnicas avanzadas de diseño

**Combinatorial Testing:**
- **Pairwise / All-pairs**: Cubre todas las combinaciones de pares de parámetros con el mínimo de casos
- **Classification Tree Method (CTM)**: Árbol de clasificación de condiciones para casos de prueba
- **Cause-Effect Graphing**: Diagrama de causas y efectos → tabla de decisión simplificada

**Cobertura por requisitos:**
```
Cobertura = (Requisitos con al menos 1 caso de prueba) / (Total requisitos) × 100
```

**Cobertura de riesgos:**
```
Riesgo residual = Riesgo inicial − Cobertura de pruebas sobre ese riesgo
```

### Defect Taxonomy (clasificación de defectos por tipo)

| Categoría | Subcategoría | Ejemplo |
|-----------|-------------|---------|
| Funcionalidad | Lógica incorrecta | Cálculo erróneo de descuento |
| Funcionalidad | Función faltante | Botón que no hace nada |
| Usabilidad | Flujo confuso | No hay feedback tras guardar |
| Usabilidad | Accesibilidad | Sin etiquetas ARIA |
| Performance | Tiempo de respuesta | > 5s en carga de página |
| Seguridad | Exposición de datos | PII en URL o logs |
| Compatibilidad | Navegador | Falla en Safari |
| Datos | Validación | Acepta email sin @ |
| Integración | Contrato de API | Respuesta con campo faltante |

---

## CTAL-TM — Conocimiento de Test Manager

### Proceso de estimación de pruebas

**Método por puntos de función:**
```
Esfuerzo (h) = Número de casos × Tiempo promedio por caso × Factor de complejidad
```

**Factores de ajuste:**
- Complejidad del sistema: 0.8 (simple) → 1.5 (complejo)
- Experiencia del tester: 0.7 (experto) → 1.3 (junior)
- Calidad del entorno: 0.9 (estable) → 1.4 (inestable)
- Disponibilidad de requisitos: 0.8 (completos) → 1.5 (incompletos)

**Método Three-Point Estimation:**
```
Estimación = (Optimista + 4×Más probable + Pesimista) / 6
```

### Política de pruebas vs Estrategia de pruebas

| | Política de Pruebas | Estrategia de Pruebas |
|--|--------------------|-----------------------|
| Nivel | Organización | Proyecto |
| Define | Principios y estándares | Cómo aplicar los principios |
| Cambia | Raramente | Por proyecto / release |
| Audiencia | Toda la org | Equipo de proyecto |

---

## Buenas Prácticas de QA — Estándares del sector

### Buenas prácticas en diseño de casos de prueba

✅ **Un caso = una conducta**
No mezclar múltiples verificaciones en un solo caso. Si falla, se sabe exactamente qué.

✅ **Nombres descriptivos y únicos**
`TC-001_Login_exitoso_con_email_valido` > `TC-001_Login`

✅ **Precondiciones explícitas**
Cada caso indica el estado exacto del sistema antes de comenzar.

✅ **Pasos atómicos y reproducibles**
Cualquier tester debe poder ejecutar el caso sin conocimiento previo del sistema.

✅ **Resultado esperado verificable**
"El sistema muestra el mensaje 'Guardado correctamente'" > "El sistema funciona bien"

✅ **Datos de prueba incluidos**
Especificar valores concretos: email, contraseña, cantidad, etc.

✅ **Cobertura equilibrada happy/sad path**
Mínimo: 1 happy path + 2-3 casos negativos por funcionalidad.

---

### Buenas prácticas en gestión de defectos

✅ **Título en formato: [Componente] + [no] hace + [qué] cuando [condición]**
"El botón 'Pagar' no se deshabilita mientras se procesa el pago"

✅ **Pasos mínimos para reproducir**
Eliminar pasos innecesarios. Si se reproduce en 3 pasos, no escribir 8.

✅ **Una causa por bug**
No abrir un bug que mezcle dos problemas distintos — dificulta la asignación y el tracking.

✅ **Adjuntar evidencia siempre**
Screenshot o video en cada bug. "Vi que fallaba" no es evidencia.

✅ **Verificar antes de cerrar**
El QA que encontró el bug debe verificar personalmente la corrección en el entorno correspondiente.

✅ **Registrar workarounds**
Si hay forma de evitar el bug, documentarla — ayuda al negocio mientras se resuelve.

---

### Buenas prácticas en gestión del ciclo de pruebas

✅ **Shift-left testing**: Involucrar QA desde la refinement/grooming, no desde la fase de pruebas.

✅ **Definition of Ready (DoR) con criterio QA**: Antes de que una historia entre al sprint, QA valida que los criterios de aceptación son testeables.

✅ **Definition of Done (DoD) con QA**: Una historia no está done hasta que los casos de prueba pasan y el bug count es aceptable.

✅ **Independencia del tester**: El tester ideal no es quien desarrolló la funcionalidad — la familiaridad genera puntos ciegos.

✅ **Rotación de áreas en regresión**: Asignar módulos distintos en cada ciclo para evitar el efecto pesticida.

✅ **Retrospectivas de calidad**: Tras cada release, analizar: ¿qué bugs escaparon a producción? ¿por qué no los detectamos?

✅ **Test data management**: Datos de prueba aislados del entorno productivo, reproducibles, sin PII real.

---

### Buenas prácticas en comunicación y colaboración

✅ **Bug triage regular**: Sesión corta (15-30 min) con dev, QA y PO para priorizar bugs abiertos.

✅ **Lenguaje neutral en bugs**: Reportar hechos, no culpas. "El campo acepta emails sin @" > "El desarrollador olvidó validar el email".

✅ **Visibilidad del estado**: Dashboard o informe diario/semanal con % ejecución, bugs abiertos por severidad, riesgo de release.

✅ **QA como puerta de calidad, no como policía**: El objetivo es ayudar al equipo a entregar mejor software, no bloquear releases sin criterio.

✅ **Documentar decisiones de no-testing**: Si algo no se prueba, dejar constancia de por qué y quién lo decidió.

---

### Buenas prácticas en automatización (para decisiones de QA manual)

El QA analítico debe saber qué **debería** automatizarse aunque no lo implemente:

| Candidato a automatizar | Candidato a manual |
|------------------------|-------------------|
| Regresión de funciones estables | Pruebas exploratorias |
| Smoke testing en cada deploy | UAT con stakeholders |
| Pruebas de datos masivos / combinatoria | Validaciones de usabilidad |
| APIs y contratos | Flujos nuevos sin estabilizar |
| Pruebas de rendimiento | Edge cases de negocio complejos |

**Pirámide de automatización (referencia):**
```
        /\
       /  \  E2E (pocos, lentos, frágiles)
      /----\
     /      \ Integration (moderados)
    /--------\
   /          \ Unit (muchos, rápidos, estables)
  /____________\
```

---

## Glosario ISTQB — Términos clave

| Término | Definición |
|---------|-----------|
| Test basis | Documentación de la que se derivan los casos (requisitos, diseño, código) |
| Test condition | Aspecto del sistema que puede ser verificado por uno o más casos |
| Test coverage | Porcentaje de elementos de cobertura ejercitados |
| Test oracle | Fuente que determina si el resultado es correcto o no |
| Testware | Artefactos producidos durante el proceso de testing |
| Defect density | Número de defectos por unidad de tamaño (KLOC, caso, story point) |
| Exit criteria | Condiciones que determinan cuándo parar las pruebas |
| Test harness | Entorno de pruebas incluyendo stubs, drivers y herramientas |
| Regression testing | Pruebas para detectar defectos introducidos por cambios |
| Retesting | Prueba de un defecto específico después de su corrección |
| Root cause analysis | Análisis de la causa raíz de un defecto para prevenir recurrencia |
| Shift-left | Mover actividades de testing a etapas más tempranas del ciclo |
| Risk-based testing | Priorizar pruebas basándose en el nivel de riesgo de cada área |