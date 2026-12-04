# Pruebas

## Confidencialidad de los datos

- Todos los datos de esta carpeta son **simulados** o deben estar **anonimizados**.
- Si se agregan mediciones de personas reales, se identifican solo con un código
  (`P01`, `P02`, …): **sin nombres, RUT, fecha de nacimiento, curso ni diagnóstico**.
  La tabla que relaciona códigos con personas no se sube al repositorio.
- No subir la base de datos de la app (`software/server/data/sensoria.db`).
- El prototipo actual (fuente de laboratorio, protoboard) **solo se prueba con integrantes
  adultos del equipo**, en laboratorio. Las mediciones con estudiantes requerirían la versión con
  batería, el consentimiento informado de los apoderados y la autorización del establecimiento.

## Contenido

| Carpeta / archivo | Qué es | Estado |
|---|---|---|
| `resultados/resultados_tests_software.txt` | Resultado de los 21 tests automáticos del software | ✅ 21/21 aprobados |
| `datos_simulados/sesion_simulada_*.csv` | Sesión completa de prueba de punta a punta con el simulador de pulsera (mediciones, baseline y alerta) | ✅ |
| `datos_simulados/ejemplo_mediciones.csv` | Archivo de ejemplo para la importación CSV (25 min simulados) | ✅ |
| `plantillas/` | Planillas para registrar las pruebas de hardware | ✅ |
| `resultados/` (hardware) | Resultados de las pruebas de banco del informe (sección 2.5). P5: resultado preliminar en este README | ⚠️ **Por agregar** |

## Protocolos

### P1. Tests automáticos del software ✅

- **Objetivo:** comprobar que la app funciona sin hardware.
- **Procedimiento:** `cd software && npm install && npm test`.
- **Criterio de aceptación:** todos los tests aprobados.
- **Resultado:** 21/21 aprobados. Ver `resultados/resultados_tests_software.txt`.

### P2. Prueba de punta a punta con el simulador ✅

- **Objetivo:** comprobar todo el flujo de la app con el mismo mensaje que envía el firmware.
- **Procedimiento:**
  1. `npm run dev`.
  2. En otra terminal, `npm run simular -- --estres`.
  3. En la app, asignar la pulsera simulada a un estudiante.
  4. Observar: calibración (barra de progreso) → VERDE → AMARILLO → ROJO; aviso en
     pantalla; registro en el historial de alertas; gráficos; comando "Calibrar de nuevo".
- **Criterio de aceptación:** cada estado aparece en el semáforo y la alerta queda
  registrada con inicio y fin.
- **Resultado:** cumplido. La alerta pasó de amarillo a rojo y quedó registrada como
  una sola alerta roja. Se cerró al desconectar el simulador ("Pulsera desconectada").
  Datos en `datos_simulados/sesion_simulada_*.csv`; capturas en `../media/capturas_app/`.

### P3. Validación de frecuencia cardíaca (PPG) ⚠️ por completar

- **Objetivo:** comparar el BPM de la pulsera con una referencia.
- **Materiales:** pulsera, oxímetro de pulso de dedo (o conteo del pulso radial durante 60 s),
  cronómetro.
- **Procedimiento:**
  1. Participante sentado, brazo apoyado en la mesa, 2 min de reposo.
  2. Registrar el BPM que muestra la app y el de la referencia al mismo tiempo, cada 30 s
     durante 3 min.
  3. Repetir 3 veces por participante.
- **Criterio de aceptación sugerido:** error absoluto medio ≤ 5 lpm.
- **Registro:** `plantillas/registro_validacion_bpm.csv`.

### P4. Respuesta de la EDA ⚠️ por completar

- **Objetivo:** comprobar que la EDA sube ante un estímulo de activación.
- **Procedimiento:**
  1. 2 min de reposo.
  2. 1 min de estímulo leve: cálculo mental en voz alta (restar de 7 en 7 desde 1000), o
     una respiración profunda sostenida.
  3. 2 min de recuperación.
- **Qué observar:** aumento del nivel o de las SCR por minuto durante el estímulo, y vuelta
  hacia la base en la recuperación.
- **Registro:** `plantillas/registro_respuesta_eda.csv`.

### P5. Calibración y calidad de señal 🟡 resultado preliminar

- **Objetivo:** medir el tiempo de calibración y la calidad de señal según la posición del
  sensor y el brillo del LED.
- **Procedimiento:**
  1. Colocar el sensor en la muñeca ventral, con la pulsera firme, en reposo.
  2. Registrar la calidad (%) y el tiempo hasta "Calibración lista".
  3. Repetir con el sensor en la yema del dedo y con distintos valores de `LED_BRILLO`.
- **Criterio sugerido:** calidad ≥ 60 % y calibración en menos de 3 min.
- **Registro:** `plantillas/registro_calibracion.csv`.
- **Resultado preliminar (prueba del equipo, sensor en la muñeca con correa de reloj):**

  | `LED_BRILLO` | Calidad de señal | Calibración |
  |---|---|---|
  | 150 (valor inicial) | ≈ 23 % | No terminaba: bajo el mínimo de 25 %, se descartaba y reiniciaba |
  | 220 (valor final) | Mejoró | Terminó correctamente |

  Por eso el firmware quedó con `LED_BRILLO = 220`. ⚠️ Falta registrar los valores exactos
  (calidad y tiempo de calibración con 220) en `plantillas/registro_calibracion.csv`.

### P6. Conectividad WiFi ⚠️ por completar

- **Procedimiento:**
  1. Con la app abierta, encender la pulsera y medir el tiempo hasta que aparece en la app.
  2. Apagar el router o alejarse hasta perder la señal, volver y verificar que la pulsera
     reconecta sola (reintenta cada 5 s).
  3. Probar a 2, 5 y 10 m del router.
- **Criterio sugerido:** aparece en menos de 30 s y reconecta sin intervención.

### P7. Autonomía: no aplica al prototipo actual

El prototipo se alimenta con una fuente de laboratorio, así que no tiene autonomía que medir.
Para la versión con batería propuesta en el informe:
- **Procedimiento:** batería cargada, pulsera enviando datos de forma continua. Registrar la
  hora de inicio y la hora en que la app deja de recibir datos.
- **Criterio de diseño:** al menos 6 horas.
