# Catálogo de Antipatrones en Requisitos

## Antipatrones de Ambigüedad

### 1. Adverbios vagos
❌ "El sistema debe responder **rápidamente**"
✅ "El sistema debe responder en menos de 2 segundos bajo carga normal (< 100 usuarios concurrentes)"

### 2. Calificadores sin umbral
❌ "El formulario debe ser **fácil** de usar"
✅ "El formulario puede completarse en menos de 3 pasos sin necesidad de consultar ayuda"

### 3. Frecuencia indefinida
❌ "El sistema **a veces** mostrará una advertencia"
✅ "El sistema mostrará advertencia cuando el usuario lleve 3 intentos fallidos consecutivos"

---

## Antipatrones de Completitud

### 4. Flujo alternativo ausente
❌ "El usuario introduce sus credenciales e inicia sesión"
*Falta: ¿qué pasa si las credenciales son incorrectas? ¿y si la cuenta está bloqueada?*

### 5. Actor no definido
❌ "Se enviará un email de confirmación"
*Falta: ¿quién lo envía? ¿cuándo? ¿a quién?*

### 6. Postcondición omitida
❌ "El usuario hace clic en 'Eliminar'"
*Falta: ¿qué estado queda el sistema? ¿se muestra confirmación? ¿se redirige?*

### 7. Precondición implícita
❌ "El usuario puede editar su perfil"
*Falta: ¿necesita estar autenticado? ¿tener email verificado? ¿tener plan activo?*

---

## Antipatrones de Consistencia

### 8. Requisito doble (conjunción AND)
❌ "El sistema guardará el formulario **y** enviará un email de confirmación"
*Problema: son dos comportamientos, cada uno puede fallar independientemente*
✅ Separar en RF-XXa (guardar) y RF-XXb (enviar email)

### 9. Contradicción entre requisitos
❌ RF-010: "Los campos son opcionales" vs RF-015: "Todos los campos son obligatorios"

### 10. Duplicación con variación
❌ RF-020: "Password mínimo 8 caracteres" y RF-045: "Password mínimo 6 caracteres"

---

## Antipatrones de Verificabilidad

### 11. Criterio no medible
❌ "El sistema debe ser **seguro**"
✅ "El sistema debe bloquear la cuenta tras 5 intentos fallidos consecutivos y notificar al usuario por email"

### 12. Historia sin criterios de aceptación
❌ "Como usuario, quiero poder filtrar productos"
*Falta: ¿por qué campos? ¿qué pasa si no hay resultados? ¿se puede combinar filtros?*

### 13. Criterio de aceptación subjetivo
❌ "El diseño debe verse **profesional**"
✅ Criterio debe vincular a diseño aprobado en Figma o guía de estilo

---

## Checklist de revisión de requisitos

Antes de generar casos de prueba, verifica:

- [ ] ¿Todos los actores están identificados?
- [ ] ¿Las precondiciones son explícitas?
- [ ] ¿El flujo principal es completo paso a paso?
- [ ] ¿Hay al menos un flujo alternativo documentado?
- [ ] ¿Las excepciones y errores están definidos?
- [ ] ¿Las postcondiciones están descritas?
- [ ] ¿Los límites numéricos tienen valores exactos?
- [ ] ¿Los criterios de aceptación son verificables objetivamente?
- [ ] ¿No hay contradicciones con otros requisitos?
- [ ] ¿Los términos del dominio están definidos en el glosario?