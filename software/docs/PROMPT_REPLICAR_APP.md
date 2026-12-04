# Prompt para replicar la aplicación Sensoria PIE

Prompt para que un asistente de programación con IA (por ejemplo Claude Code) vuelva a
construir la aplicación web. No incluye el firmware del ESP32: solo describe el mensaje
que la pulsera envía, que la app necesita entender.

---

Construye una aplicación web llamada **Sensoria PIE** para docentes de aulas con Programa
de Integración Escolar (PIE) en Chile. La app recibe datos de una pulsera (ESP32 con sensor
PPG MAX30102 y sensor EDA) que usan estudiantes neurodivergentes (TEA, TPS), y avisa al
docente de forma discreta cuando un estudiante muestra activación fisiológica sostenida, antes
de una crisis sensorial. Toda la interfaz va en español de Chile. Debe correr en Windows con
Node.js 22.13 o superior, **sin dependencias que requieran compilar** (nada de Python ni
herramientas de Visual Studio).

**Tecnologías**
- Monorepo con npm workspaces: `server/` (Node.js + Express) y `web/` (React + Vite + React Router).
- Base de datos: SQLite incluido en Node (`node:sqlite`), con migraciones simples para bases antiguas.
- Scripts: `npm run dev` (API en el puerto 3001 y web en el 5173 con proxy `/api`; usar `concurrently`),
  `npm run seed` (datos de demostración ficticios, usuario `docente` / contraseña `demo1234`),
  `npm test` (tests con `node:test`) y `npm run simular` (simulador de pulsera).

**1. Login**
- Docentes con usuario y contraseña. Contraseñas con `scrypt` y sal aleatoria.
- Sesión persistente hasta cerrar sesión: token aleatorio en una cookie `httpOnly`; en la base
  se guarda solo su hash SHA-256.
- Freno de fuerza bruta que cuente solo los intentos fallidos.

**2. Salas y estudiantes**
- Un docente puede tener varias salas PIE (relación muchos a muchos) y solo ve las suyas.
- Cada sala tiene su lista de clase: crear sala; agregar, editar y eliminar estudiantes
  (nombre, apellido, fecha de nacimiento, curso, diagnóstico opcional, observaciones).
- Vista de sala con semáforo por estudiante, que se actualiza cada 5 s, y una sección
  "Requieren atención" arriba.
- Estados del semáforo: Tranquilo (verde), Atención (amarillo), Intervenir (rojo), Calibrando,
  Sin lectura estable y Sin pulsera. Cada estado se distingue por color **y** por una forma
  dibujada en SVG (círculo, triángulo, cuadrado, medio círculo, círculo punteado, círculo vacío),
  para que sea legible con daltonismo.
- "Modo discreto" (recordado en el navegador): muestra solo las iniciales de los estudiantes.

**3. Ficha del estudiante**
- Datos personales y edad calculada.
- Baseline activo (HR, RMSSD, EDA).
- Historial de alertas: nivel, inicio, duración y resultado editable (intervención a tiempo,
  escaló a crisis, se resolvió solo).
- "Datos fisiológicos": tres gráficos de línea separados (HR, RMSSD, EDA; nunca dos ejes en un
  mismo gráfico), hechos en SVG propio, con el baseline como línea punteada, tooltip al pasar el
  mouse y resumen de promedio, mínimo y máximo. Se elige el día y el tramo horario (desde/hasta);
  el servidor promedia en tramos para no enviar más de ~600 puntos. Se refresca cada 10 s y
  extiende el tramo si se está viendo el día de hoy.
- "Usar este tramo como baseline": calcula el promedio de un tramo en reposo.
- "Eliminar mediciones del tramo".

**4. Conexión con la pulsera**
- **WiFi (principal)**: servidor TCP en el puerto 5000 (configurable con `TCP_PORT`). La pulsera
  abre una conexión y cada 1 s envía una línea de texto terminada en `\n` con pares `CLAVE:valor`
  separados por coma, por ejemplo:
  `BPM:72.50,RMSSD:41.20,RMSSD_BASAL:45.00,CAMBIO:-8.44,ESTADO:VERDE,EDA:812.30,EDA_TONICO:...,EDA_FASICO:...,SCR_MIN:0,ESTRES:12.5,ESTRES_RMSSD:...,ESTRES_EDA:...,EDA_BASAL:...,SCR_BASAL:...,EDA_USADA:1,CALIDAD:92,PARES:40,PERDIDOS:0,CALIB_PARES:60,SESION:1`
  - `ESTADO` puede ser VERDE, AMARILLO, ROJO, CALIBRANDO o SIN_DATOS.
  - Los valores 0 significan "sin dato".
  - Un campo opcional `ID:` identifica la pulsera; si no viene, se usa la IP.
  - Por la misma conexión se envían los comandos `CALIBRAR` y `NUEVO` (cambio de estudiante).
  - Cortar la conexión tras 15 s sin mensajes.
  - Si el puerto está ocupado, mostrar un mensaje claro en consola ("¿el receptor de Spyder?").
  - Al iniciar, mostrar en consola la IP del computador.
- En la ficha, tarjeta "Pulsera" → "Conectar pulsera WiFi": lista, actualizada cada 2 s, de las
  pulseras que se están conectando, con su estado y BPM. Botón "Asignar a [nombre]".
  - Si la pulsera estaba asignada a otro estudiante, enviarle `NUEVO` automáticamente.
  - Mostrar en vivo HR, RMSSD y EDA (mV), calidad de señal, nivel de estrés, línea base y una
    barra de progreso de calibración (`CALIB_PARES` de 60).
  - Botones "Calibrar de nuevo", "Se la puso otro estudiante" y "Quitar pulsera".
  - Si no hay pulseras, mostrar instrucciones: `serverIP` = IP del computador, puerto 5000,
    misma red WiFi, permitir Node.js en el Firewall de Windows (redes privadas).
- **Alertas y calibración desde el estado de la pulsera** (la clasificación se hace en el ESP32):
  - AMARILLO o ROJO abre una alerta; si pasa de amarillo a rojo, la misma alerta sube de nivel.
  - VERDE, CALIBRANDO o SIN_DATOS cierra la alerta abierta. Perder la conexión también cierra
    las alertas abiertas.
  - Cuando `SESION` cambia y hay `RMSSD_BASAL`, guardar un baseline (HR = promedio de los
    últimos 3 min).
- **Bluetooth (alternativa)** con Web Bluetooth desde Chrome o Edge:
  - Nombre que empieza con "Sensoria" y servicio propio.
  - Característica con notificaciones que envía el texto `hr,rmssd,eda`, más el servicio de
    batería estándar.
  - Reconexión automática con espera creciente.
  - Las conexiones siguen activas al navegar por la app, y se avisa antes de cerrar la pestaña.
- **Token HTTP (alternativa)**: `POST /api/ingest` con `Authorization: Bearer <token>`, para
  enviar desde Python o desde otros programas.
  - Acepta una medición o un lote `{readings:[{hr,rmssd,eda,ago_ms}], battery}`.
  - El token se muestra una sola vez y se guarda solo su hash.
  - Incluir `herramientas/enviar_a_app.py`, que use solo la biblioteca estándar de Python y
    convierta NaN en "sin dato".
- **Archivo CSV (alternativa)**: importar en la ficha, con vista previa antes de guardar.
  - Detectar columnas por nombre (tiempo/ms/timestamp/hora, hr/bpm, rmssd, eda/gsr).
  - Aceptar Excel en español (`;` y coma decimal), texto copiado del Monitor Serie de Arduino
    (con marcas de tiempo y mensajes entremedio) y archivos sin encabezado.
  - Si el tiempo es `millis()`, preguntar la hora de inicio.
  - Omitir mediciones duplicadas.
  - Incluir un CSV de ejemplo.

**5. Aviso de alertas**
- Barra fija arriba en todas las páginas, que consulta cada 4 s las alertas abiertas de las
  salas del docente.
- Es silenciosa (sin sonido) y respeta el modo discreto.
- Tiene enlace a la ficha y botón "Ocultar"; se vuelve a mostrar si la alerta escala.
- Agrega el número de alertas al título de la pestaña.

**6. Ayuda**
- Página con el significado de cada color y la acción recomendada, cómo conectar la pulsera
  (WiFi, Bluetooth, archivo), cómo calibrar y qué hacer ante una alerta.

**Privacidad y seguridad (datos de salud de menores)**
- Toda la API exige sesión, salvo login e ingest.
- Cada docente accede solo a sus salas; responder 404 a lo ajeno.
- `Cache-Control: no-store` en la API.
- No exponer hashes.
- Datos de demostración ficticios.
- La base de datos no se sube a git.

**Diseño**
- Interfaz simple y rápida de usar en el aula.
- Tarjetas, botones de al menos 44 px y diseño que funcione en celular y tablet.
- Colores definidos como variables CSS.

**Tests**
- Login (hash, sesión, bloqueo), aislamiento entre docentes, CRUD de salas y estudiantes.
- Importación y baseline, ingest con token y Bluetooth, migración de esquema.
- Receptor TCP: conectarse por socket y enviar exactamente el formato de arriba, comprobando
  detección, asignación, calibración, baseline, apertura/escalamiento/cierre de alertas,
  comandos y tolerancia a basura.
- Lector de CSV.

**Simulador**
- `npm run simular [-- --estres]` se conecta al puerto TCP y envía el mismo formato: calibra
  unos 20 s, queda en VERDE y en modo estrés sube a AMARILLO y ROJO; responde a
  CALIBRAR y NUEVO.

**Documentación**
- `README.md`, `docs/ARQUITECTURA.md` y `docs/FORMATO_DATOS.md`.
- Guía para conectar la pulsera: librería SparkFun MAX3010x, `serverIP`, firewall, cerrar
  Spyder.
