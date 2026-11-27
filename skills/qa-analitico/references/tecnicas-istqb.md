# Técnicas de Diseño de Pruebas ISTQB — Referencia Completa

## 1. Partición de Equivalencia (EP)

**Principio:** Dividir el dominio de entrada en clases donde todos los valores de una clase se comportan igual. Probar un representante por clase es suficiente.

**Clases a identificar:**
- Clase válida (datos que el sistema acepta)
- Clase inválida (datos que el sistema rechaza)

**Ejemplo — campo "edad" (18-65):**
| Clase | Representante | Esperado |
|-------|--------------|----------|
| Válida: 18-65 | 35 | Acepta |
| Inválida: < 18 | 10 | Rechaza con mensaje |
| Inválida: > 65 | 80 | Rechaza con mensaje |
| Inválida: no numérico | "abc" | Rechaza con mensaje |
| Inválida: vacío | "" | Rechaza con mensaje |

---

## 2. Análisis de Valores Límite (BVA)

**Principio:** Los errores se concentran en los límites. Probar: min-1, min, min+1, max-1, max, max+1.

**Ejemplo — campo contraseña (8-20 caracteres):**
| Valor | Esperado |
|-------|----------|
| 7 caracteres | Rechaza (min-1) |
| 8 caracteres | Acepta (min) |
| 9 caracteres | Acepta (min+1) |
| 19 caracteres | Acepta (max-1) |
| 20 caracteres | Acepta (max) |
| 21 caracteres | Rechaza (max+1) |

---

## 3. Tabla de Decisión

**Cuándo usar:** Cuando múltiples condiciones se combinan para producir distintos resultados.

**Estructura:**
```
         | Regla 1 | Regla 2 | Regla 3 | Regla 4 |
Condiciones:
  C1: Usuario premium | V | V | F | F |
  C2: Descuento activo | V | F | V | F |
Acciones:
  A1: Aplicar 20% dto  | X |   |   |   |
  A2: Aplicar 10% dto  |   | X |   |   |
  A3: Aplicar 5% dto   |   |   | X |   |
  A4: Precio normal    |   |   |   | X |
```

---

## 4. Transición de Estado

**Cuándo usar:** Cuando el sistema tiene estados definidos y transiciones entre ellos (wizard, autenticación, pedidos, etc.).

**Ejemplo — ciclo de vida de un pedido:**
```
[Borrador] --confirmar--> [Confirmado]
[Confirmado] --pagar--> [Pagado]
[Pagado] --enviar--> [Enviado]
[Enviado] --entregar--> [Entregado]
[Confirmado] --cancelar--> [Cancelado]
[Pagado] --cancelar--> [En reembolso]
```

**Casos a cubrir:**
- Transiciones válidas (happy path)
- Transiciones inválidas (¿se puede pagar desde Borrador?)
- Eventos en estados incorrectos

---

## 5. Error Guessing

**Qué siempre probar:**
- Campos vacíos / nulos / solo espacios
- Caracteres especiales: `<>'";&%$#@!`
- Inyección SQL básica: `' OR '1'='1`
- Longitud máxima superada por 1
- Valores negativos donde se esperan positivos
- Cero donde se espera un número positivo
- Sesión expirada durante una acción
- Doble clic en botón de envío
- Acción con sesión de otro usuario (tab duplicado)
- Fallo de red durante operación crítica
- Datos de otro tenant / usuario (seguridad básica)
- Retroceder con el botón "atrás" del navegador
- Actualizar página (F5) en medio de un flujo
- Pegar datos con formato inesperado (espacios, saltos de línea)

---

## 6. Pruebas de Caso de Uso

**Estructura estándar:**
```
Caso de Uso: [Nombre]
Actor principal: [Quien inicia]
Precondición: [Estado del sistema antes]
Flujo principal:
  1. El actor [acción]
  2. El sistema [respuesta]
  ...
Flujos alternativos:
  2a. Si [condición]:
      2a.1. El sistema [respuesta alternativa]
Postcondición: [Estado del sistema después]
```

**Casos de prueba derivados de un CU:**
- Un caso por flujo principal
- Un caso por cada flujo alternativo
- Un caso por cada excepción documentada
- Casos adicionales por BVA/EP en datos del flujo

---

## 7. Pruebas de Experiencia

**Testing exploratorio estructurado:**
- Basado en conocimiento del dominio y del sistema
- Guiado por charters (ver Módulo F)
- Documentado en sesiones con tiempo fijo (60-90 min)
- Complementa (no reemplaza) las pruebas basadas en especificación