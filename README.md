# Sensoria PIE: repositorio de reproducibilidad

Pulsera de bajo costo con sensores de **actividad electrodérmica (EDA)** y
**fotopletismografía (PPG)** para detectar de forma temprana la sobrecarga sensorial en
estudiantes neurodivergentes (TEA, trastorno del procesamiento sensorial) en aulas con
Programa de Integración Escolar (PIE). Una aplicación web avisa al docente, de forma
silenciosa y no estigmatizante, antes de que ocurra una crisis (meltdown o shutdown).

**Prototipo construido:** circuito en protoboard, alimentado con una fuente de laboratorio de 5 V,
con electrodos 3M Red Dot 2228 y el sensor de pulso sujeto con una correa de reloj. El encapsulado modelado en Blender y la
versión con batería y electrodos secos de acero 316L son el diseño final propuesto en el informe.

**Cómo funciona.** La pulsera (ESP32-S3) se calibra al inicio con una línea base individual
del estudiante en reposo. Luego mide la frecuencia cardíaca, la variabilidad cardíaca (RMSSD)
y la EDA, y clasifica la activación en un semáforo: **verde** (calma), **amarillo**
(activación temprana) o **rojo** (crisis inminente). Envía los datos por WiFi a la
aplicación del docente, que muestra el estado de cada estudiante, avisa las alertas y guarda
el historial.

- **Curso:** Proyecto de Ingeniería Civil Biomédica (ICB). **Grupo 5.**
- **Integrantes:** Sebastian Ponce, Juan Pablo González, Thyare Seguel, Diego Miranda,
  Jaime Uribe y Jesús Olivares.
- **Cuerpo docente:** Prof. Esteban Pino; ayudante Laura Flores.
- **Fecha:** diciembre de 2026.

---

## Contenido del repositorio

| Carpeta | Contenido | Estado |
|---|---|---|
| [`hardware/`](hardware/) | Esquema de conexión (imagen), tabla de conexiones pin a pin, diagrama de bloques, prototipo vs. diseño propuesto y render del modelo 3D | ✅ Esquema y conexiones · **PCB: no aplica** (protoboard) · ⚠️ Faltan el esquema editable, el `.blend`, los STL/STEP y los planos del encapsulado conceptual |
| [`firmware/`](firmware/) | Código del ESP32-S3 (`sketch_PPG_v2`): procesamiento PPG/EDA, calibración, semáforo y envío por WiFi. Instrucciones de compilación, carga y configuración | ✅ |
| [`software/`](software/) | Aplicación web para el docente (Node.js + React) con sus dependencias, instrucciones de instalación y ejecución, simulador de pulsera y tests | ✅ |
| [`BOM/`](BOM/) | Lista de materiales en planilla (`Excel PICB.xlsx`) | ✅ Completo (costo total del prototipo: $16.628 CLP) |
| [`pruebas/`](pruebas/) | Protocolos de prueba (P1–P7), resultados de los tests del software, datos simulados de una sesión completa y planillas para las pruebas de hardware | ✅ P1–P2 · ⚠️ Faltan los resultados de P3–P7 (hardware) |
| [`manuales/`](manuales/) | Manual de usuario y operación, y manual de ensamblaje, ambos con precauciones de seguridad | ✅ · ⚠️ El de ensamblaje necesita fotos y detalles del montaje mecánico |
| [`media/`](media/) | Capturas de la app funcionando | ✅ Capturas · ⚠️ Faltan fotos y videos del prototipo |

> ⚠️ = el equipo debe completar ese material. Cada carpeta tiene un `README.md` que indica
> qué agregar y dónde.

---

## Herramientas y versiones

| Uso | Herramienta | Versión |
|---|---|---|
| Firmware: IDE | Arduino IDE | 2.3.11 |
| Firmware: placa | Paquete "esp32" de Espressif Systems; placa **ESP32S3 Dev Module** | 3.3.12 |
| Firmware: librería del PPG | SparkFun MAX3010x Pulse and Proximity Sensor Library | 1.1.x |
| Firmware: librerías incluidas | `Wire`, `WiFi`, `Preferences` (vienen con el paquete esp32) | — |
| Software: entorno | Node.js / npm | ≥ 22.13 / ≥ 10 |
| Software: servidor | Express · cookie-parser · SQLite incluido en Node (`node:sqlite`) | 5.2 · 1.4 · — |
| Software: interfaz | React · React Router · Vite | 19.3 · 7.18 · 8.4 |
| Software: navegador | Chrome o Edge | Actual |
| Modelado 3D | Blender | 5.2.5 |
| Esquema eléctrico | draw.io (diagrams.net) | Web |
| Procesamiento previo (opcional) | Python 3 en Spyder (`software/herramientas/enviar_a_app.py`, sin librerías externas) | 3.x |

Sistema operativo probado: Windows 11 (app y firmware). La app también se probó en Linux.

---

## Guía paso a paso para replicar el prototipo

### Paso 1. Conseguir los materiales
Conseguir los componentes de la lista de materiales ([`BOM/`](BOM/)): ESP32-S3, módulo MAX30102,
módulo CJMCU-6701, resistencias de 10 kΩ y 15 kΩ, electrodos 3M Red Dot 2228, protoboard y
cables, fuente de poder de 5 V y una correa.

### Paso 2. Armar el hardware
Seguir el [manual de ensamblaje](manuales/manual_ensamblaje.md) y la
[tabla de conexiones](hardware/esquematico/conexiones.csv):
- **MAX30102:** SDA → GPIO1 y SCL → GPIO2, alimentado a 3V3.
- **CJMCU-6701:** alimentado a 5 V; su salida pasa por un divisor 10 kΩ / 15 kΩ hacia el GPIO5.

Todo se arma en una protoboard: no hace falta soldar ni fabricar una PCB.

### Paso 3. Instalar y encender la app
En el computador del docente (detalle en [`software/README.md`](software/README.md)):
1. Instalar **Node.js LTS** desde nodejs.org.
2. En la carpeta `software/`, ejecutar:
   ```
   npm install
   npm run seed
   npm run dev
   ```
3. Anotar la **IP del computador** que muestra la ventana al iniciar.
4. Permitir Node.js en el Firewall de Windows (redes privadas).

### Paso 4. Cargar el firmware
Detalle en [`firmware/README.md`](firmware/README.md):
1. Instalar el Arduino IDE, el paquete **esp32** de Espressif y la librería **SparkFun MAX3010x**.
2. En `firmware/sketch_PPG_v2/sketch_PPG_v2.ino`, configurar `ssid`, `password` (red WiFi de
   2,4 GHz) y `serverIP` (la IP del paso 3).
3. Placa **ESP32S3 Dev Module**, elegir el puerto y presionar **Upload**.
4. En el Monitor Serie (115200) debe aparecer `WiFi conectado` y `Aplicacion conectada.`

### Paso 5. Usar el sistema
1. Abrir **http://localhost:5173** (usuario `docente`, contraseña `demo1234`).
2. Entrar a un estudiante → **Pulsera** → **Conectar pulsera WiFi** → **Asignar**.
3. Pegar los electrodos, ajustar la pulsera en la muñeca y esperar la calibración (unos 2 min
   en reposo).

> ⚠️ El prototipo usa una fuente conectada a la red eléctrica: **solo para pruebas de
> laboratorio con adultos del equipo**, no para usar con estudiantes. Ver las precauciones del
> [manual de usuario](manuales/manual_usuario.md).
4. Desde ahí la app muestra el semáforo, los valores en vivo, los gráficos y las alertas.

Ver el [manual de usuario](manuales/manual_usuario.md), que incluye las precauciones de seguridad.

### Paso 6. Verificar
- **Sin hardware:** `npm test` (21 tests) y `npm run simular -- --estres` (pulsera simulada
  con el mismo protocolo que el firmware).
- **Con hardware:** seguir los protocolos P3–P7 de [`pruebas/README.md`](pruebas/README.md).

---

## Confidencialidad de los datos

- Todos los datos incluidos son **simulados** (los estudiantes de la app de demostración son
  ficticios). Los datos de pruebas con personas deben estar **anonimizados** (códigos P01, P02…).
- La base de datos de la app no se sube al repositorio.
- El firmware se publica **sin las credenciales de la red WiFi** usada en las pruebas.

## Propiedad intelectual y contrapartes externas

La propuesta se validó con especialistas del **Colegio América de Vilcún**, que solo
entregaron su opinión técnica sobre la necesidad y el diseño. **No existe un acuerdo de uso
ni condiciones de propiedad intelectual** con el establecimiento: el colegio no aportó
código, diseños, datos ni archivos a este repositorio. Todo el contenido es del equipo y
**no hay archivos de acceso restringido**.

## Licencia

Este repositorio **no tiene una licencia de uso**. Por defecto, los autores conservan todos
los derechos sobre su contenido: se puede consultar y usar para replicar el prototipo con
fines académicos, pero para redistribuirlo o usarlo con otros fines hay que pedir
autorización al equipo.

## Uso de inteligencia artificial

La aplicación web se desarrolló con apoyo de un asistente de programación con IA
(Claude Code). El prompt que permite replicarla está en
[`software/docs/PROMPT_REPLICAR_APP.md`](software/docs/PROMPT_REPLICAR_APP.md).
El firmware de la pulsera (`sketch_PPG_v2`) lo escribió el equipo.
⚠️ Si en el firmware u otras partes también se usó IA, indíquenlo aquí.
