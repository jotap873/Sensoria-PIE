# Pruebas

## Confidencialidad de los datos

- Todos los datos de esta carpeta son **simulados**. Las pruebas con personas se realizaron de
  forma presencial con integrantes del equipo y **sus datos no se almacenaron ni publicaron**;
  aquí solo se informan los resultados observados.
- Si se agregan mediciones de personas reales, se identifican solo con un código
  (`P01`, `P02`, …): **sin nombres, RUT, fecha de nacimiento, curso ni diagnóstico**.
  La tabla que relaciona códigos con personas no se sube al repositorio.
- No subir la base de datos de la app (`software/server/data/sensoria.db`).
- El prototipo actual (fuente de laboratorio, protoboard) **solo se prueba con integrantes
  adultos del equipo**, en laboratorio. Las mediciones con estudiantes requerirían la versión con
  batería, el consentimiento informado de los apoderados y la autorización del establecimiento.

## Contenido

| Carpeta / archivo | Qué es |
|---|---|
| `resultados/resultados_tests_software.txt` | Resultado de los 21 tests automáticos del software (21/21 aprobados) |
| `datos_simulados/sesion_simulada_*.csv` | Sesión completa de prueba de punta a punta con el simulador de pulsera (mediciones, baseline y alerta) |
| `datos_simulados/ejemplo_mediciones.csv` | Archivo de ejemplo para la importación CSV (25 min simulados) |
| `plantillas/` | Planillas para registrar las pruebas de hardware |

## Resumen de resultados

| Prueba | Criterio | Resultado |
|---|---|---|
| P1. Tests del software | Todos aprobados | ✅ 21/21 |
| P2. Punta a punta con simulador | Cada estado y alerta se registra | ✅ Cumplido |
| P3. Frecuencia cardíaca vs. Apple Watch | Error ≤ 5 lpm | ✅ Diferencia de ±3 lpm; sube con el estrés |
| P4. Respuesta de la EDA | La EDA sube con el estímulo | ✅ Subió con la respiración profunda |
| P5. Calibración y calidad de señal | Calidad ≥ 60 % y calibración < 3 min | ✅ Con `LED_BRILLO` 220: calidad ≈ 90 %, calibración ≈ 2 min |
| P6. Conectividad WiFi | Aparece en < 30 s | ✅ Aparece de inmediato |

## Protocolos

### P1. Tests automáticos del software

- **Objetivo:** comprobar que la app funciona sin hardware.
- **Procedimiento:** `cd software && npm install && npm test`.
- **Criterio de aceptación:** todos los tests aprobados.
- **Resultado:** 21/21 aprobados. Ver `resultados/resultados_tests_software.txt`.

### P2. Prueba de punta a punta con el simulador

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

### P3. Validación de frecuencia cardíaca (PPG)

- **Objetivo:** comparar el BPM de la pulsera con el de un Apple Watch como referencia.
- **Materiales:** pulsera Sensoria (sensor MAX30102) con la app abierta, y un Apple Watch como
  referencia, puesto en la otra muñeca.
- **Procedimiento:**
  1. Participante sentado, brazo apoyado en la mesa, 2 min de reposo.
  2. Registrar el BPM que muestra la app y el del Apple Watch al mismo tiempo, cada 30 s
     durante 3 min.
  3. Repetir 3 veces por participante.
  4. Repetir durante una inducción de estrés: un juego de terror o una apnea controlada.
     ⚠️ La apnea dura como máximo 20–30 s, con el participante sentado, y se detiene ante
     cualquier mareo o molestia.
- **Criterio de aceptación:** error absoluto ≤ 5 lpm.
- **Resultado:** cumplido. El BPM de la pulsera se mantuvo parecido al del Apple Watch, con una
  diferencia de **±3 lpm**. Durante la inducción de estrés, la frecuencia cardíaca **subió** en
  ambos dispositivos.
- **Registro (para repeticiones futuras):** `plantillas/registro_validacion_bpm.csv`.

### P4. Respuesta de la EDA

- **Objetivo:** comprobar que la EDA sube ante un estímulo de activación.
- **Procedimiento:**
  1. 2 min de reposo.
  2. 1 min de estímulo leve: respiración profunda sostenida.
  3. 2 min de recuperación.
- **Qué observar:** aumento del nivel o de las SCR por minuto durante el estímulo, y vuelta
  hacia la base en la recuperación.
- **Resultado:** cumplido. La EDA **subió** durante la respiración profunda.
- **Registro (para repeticiones futuras):** `plantillas/registro_respuesta_eda.csv`.

### P5. Calibración y calidad de señal

- **Objetivo:** medir el tiempo de calibración y la calidad de señal según el brillo del LED.
- **Procedimiento:**
  1. Colocar el sensor en la muñeca ventral, con la pulsera firme, en reposo.
  2. Registrar la calidad (%) y el tiempo hasta "Calibración lista".
  3. Repetir con distintos valores de `LED_BRILLO`.
- **Criterio:** calidad ≥ 60 % y calibración en menos de 3 min.
- **Resultado:** cumplido con `LED_BRILLO = 220`, que es el valor final del firmware.

  | `LED_BRILLO` | Calidad de señal | Calibración |
  |---|---|---|
  | 150 (valor inicial) | ≈ 23 % | No terminaba: bajo el mínimo de 25 %, se descartaba y reiniciaba |
  | 220 (valor final) | ≈ 90 % | Terminó en ≈ 2 min |

- **Registro (para repeticiones futuras):** `plantillas/registro_calibracion.csv`.

### P6. Conectividad WiFi

- **Procedimiento:**
  1. Con la app abierta, encender la pulsera y medir el tiempo hasta que aparece en la app.
  2. Verificar los datos recibidos y comparar la frecuencia cardíaca con la referencia, para
     estimar el retraso.
- **Criterio:** aparece en menos de 30 s y el retraso es de pocos segundos (un pequeño retraso
  es esperable: la pulsera promedia varios latidos y la app se actualiza cada 3 s).
- **Resultado:** cumplido. La pulsera **apareció en la app de inmediato** al encenderla.
