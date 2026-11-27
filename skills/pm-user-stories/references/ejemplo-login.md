# Ejemplo de referencia — Pantalla de Login

## Contexto
Imagen analizada: pantalla de login con email, contraseña, botón "Iniciar sesión", enlace "¿Olvidaste tu contraseña?" y opción "Registrarse".

## Resumen del análisis
Pantalla de autenticación estándar. Se identifican 2 features: **Inicio de sesión** y **Recuperación de contraseña**. Actores principales: usuario registrado, usuario no registrado.

---

### 🗂️ Feature: Inicio de sesión

#### US-01: Autenticación con email y contraseña

**Historia:**
> Como usuario registrado, quiero iniciar sesión con mi email y contraseña, para acceder a mi cuenta y usar las funcionalidades de la plataforma.

**Criterios de aceptación:**

**Escenario 1 — Happy Path: Inicio de sesión exitoso**
```
Dado que soy un usuario registrado con credenciales válidas
Cuando introduzco mi email y contraseña correctos y pulso "Iniciar sesión"
Entonces el sistema me autentica correctamente
Y soy redirigido al dashboard principal
```

**Escenario 2 — Flujo alternativo: Sesión ya activa**
```
Dado que ya tengo una sesión activa en el navegador
Cuando intento acceder a la pantalla de login
Entonces el sistema me redirige directamente al dashboard sin mostrar el formulario
```

**Escenario 3 — Caso de error: Credenciales incorrectas**
```
Dado que introduzco un email o contraseña incorrectos
Cuando pulso "Iniciar sesión"
Entonces el sistema muestra el mensaje "Email o contraseña incorrectos"
Y los campos se limpian para un nuevo intento
Y no se revela cuál de los dos datos es incorrecto (seguridad)
```

---

#### US-02: Validación de campos del formulario de login

**Historia:**
> Como usuario registrado, quiero recibir feedback inmediato si dejo campos vacíos o con formato incorrecto, para corregir errores antes de enviar el formulario.

**Criterios de aceptación:**

**Escenario 1 — Happy Path: Campos correctamente completados**
```
Dado que he introducido un email con formato válido y una contraseña
Cuando pulso fuera de cada campo
Entonces no se muestra ningún mensaje de error
Y el botón "Iniciar sesión" está habilitado
```

**Escenario 2 — Flujo alternativo: Campo de contraseña vacío**
```
Dado que he rellenado el email pero dejado la contraseña vacía
Cuando pulso "Iniciar sesión"
Entonces el campo de contraseña se marca en rojo
Y se muestra el mensaje "La contraseña es obligatoria"
```

**Escenario 3 — Caso de error: Formato de email inválido**
```
Dado que introduzco un texto sin formato de email válido en el campo email
Cuando pulso fuera del campo o intento enviar el formulario
Entonces el campo email se marca con error
Y se muestra el mensaje "Introduce un email válido"
```

---

### 🗂️ Feature: Recuperación de contraseña

#### US-03: Solicitud de restablecimiento de contraseña

**Historia:**
> Como usuario registrado que ha olvidado su contraseña, quiero solicitar un enlace de recuperación por email, para poder restablecer el acceso a mi cuenta.

**Criterios de aceptación:**

**Escenario 1 — Happy Path: Solicitud enviada correctamente**
```
Dado que estoy en la pantalla de login y pulso "¿Olvidaste tu contraseña?"
Cuando introduzco mi email registrado y confirmo la solicitud
Entonces el sistema envía un email con un enlace de recuperación
Y muestra el mensaje "Te hemos enviado un email con las instrucciones"
```

**Escenario 2 — Flujo alternativo: Email no registrado**
```
Dado que introduzco un email que no existe en el sistema
Cuando confirmo la solicitud de recuperación
Entonces el sistema muestra el mismo mensaje de confirmación genérico
Y no revela si el email está o no registrado (seguridad)
```

**Escenario 3 — Caso de error: Campo email vacío**
```
Dado que dejo el campo email vacío en el formulario de recuperación
Cuando intento confirmar la solicitud
Entonces se muestra el mensaje "Introduce tu email para continuar"
Y el botón de confirmar permanece deshabilitado hasta que se complete el campo
```