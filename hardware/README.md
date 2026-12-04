# Hardware

Pulsera con un ESP32-S3, un sensor PPG (MAX30102) y un módulo de actividad electrodérmica
(CJMCU-6701), ubicada en la cara ventral de la muñeca.

## Contenido

| Carpeta / archivo | Qué es | Estado |
|---|---|---|
| `esquematico/esquema_conexion.png` | Esquema de conexión (Fig. 2 del informe) | ✅ |
| `esquematico/conexiones.csv` | Tabla pin a pin, verificada contra el firmware | ✅ |
| `esquematico/` (formato nativo) | Archivo editable del esquema (KiCad, Fritzing, draw.io u otro) | ⚠️ **Por agregar** |
| `pcb/` | Diseño de PCB y archivos de fabricación (Gerber, drill) | ⚠️ **No aplica o por agregar** (ver abajo) |
| `mecanica/render_pulsera_3d.png` | Render del encapsulado (Fig. 1 del informe) | ✅ |
| `mecanica/` (formato nativo) | Archivo de Blender (`.blend`) del encapsulado y la correa | ⚠️ **Por agregar** |
| `mecanica/` (formato neutro) | `.stl` y/o `.step` de cada pieza | ⚠️ **Por agregar** |
| `mecanica/planos_ensamblaje` | Planos o vistas explotadas con medidas | ⚠️ **Por agregar** |

## Diagrama de bloques

```
            ┌──────────── Fuente 5 V (batería) ────────────┐
            │                                               │
            ▼ 5V                                            ▼ 5V
   ┌─────────────────┐   I2C (GPIO1 SDA, GPIO2 SCL)   ┌──────────────┐
   │    ESP32-S3     │◄──────────────────────────────►│   MAX30102   │  PPG (LED rojo + IR)
   │  (WiFi 2.4 GHz) │   3V3 ─────────────────────────►│  (3.3 V)     │  100 muestras/s
   │                 │                                 └──────────────┘
   │  GPIO5 (ADC1) ◄─┼── divisor 10k/15k ◄── OUT ┌──────────────┐
   │                 │                            │  CJMCU-6701  │◄── 2 electrodos 316L
   └─────────────────┘                            │   (EDA, 5 V) │    (muñeca ventral)
            │ WiFi TCP → computador con la app    └──────────────┘
```

## Conexiones

Ver [`esquematico/conexiones.csv`](esquematico/conexiones.csv). Resumen:

| Componente | Pin | ESP32-S3 |
|---|---|---|
| MAX30102 | VCC / GND | 3V3 / GND |
| MAX30102 | SDA / SCL | GPIO1 / GPIO2 |
| MAX30102 | INT | GPIO3 (el firmware no la usa) |
| CJMCU-6701 | VCC / GND | Fuente 5 V / GND común |
| CJMCU-6701 | OUT | Divisor: OUT → 10 kΩ → **GPIO5** → 15 kΩ → GND |

> **Verificar:** el esquema del informe muestra la salida de la EDA en "p4", pero el firmware
> la lee en el **GPIO5** (`#define EDA_PIN 5`). Para replicar el prototipo, usar el pin
> que diga el firmware (GPIO5) o cambiar `EDA_PIN` para que coincida con el cableado real.
> En el ESP32-S3, los GPIO 1 a 10 son ADC1 y funcionan con el WiFi encendido.

## Especificaciones de diseño (del informe)

- **Ubicación:** cara ventral de la muñeca, para circunferencias pediátricas de 3 a 4 cm de diámetro.
- **Masa objetivo:** 50 g. **Autonomía objetivo:** al menos 6 horas lectivas.
- **EDA:** electrodos secos planos de acero inoxidable quirúrgico 316L, de 1,0 cm² o más
  cada uno, separados 15 mm. La resistencia de retroalimentación del CJMCU-6701 se ajustó
  para aumentar la ganancia ante variaciones menores a 0,1 µS.
- **Correa:** elástica de tensión homogénea. Encapsulado en TPU flexible o silicona de grado
  médico (hipoalergénico, ISO 10993-1/10). Sin velcro, plásticos rígidos ni textiles abrasivos.
- **Sin pantalla, sin sonido ni vibración** en la pulsera: las alertas solo van al docente.
- **Estética:** de reloj o pulsera infantil, para que la pueda usar todo el curso y no se note
  quién es estudiante PIE.

## PCB

Si el prototipo se armó en protoboard o con cables soldados (sin PCB fabricada), indíquenlo
aquí y borren la carpeta `pcb/`. Si diseñaron una PCB, agreguen en `pcb/` el proyecto en
formato nativo (por ejemplo `.kicad_pro`, `.kicad_sch`, `.kicad_pcb`) y una carpeta
`pcb/fabricacion/` con los Gerber y el archivo de taladros (drill).

## Mecánica: cómo exportar desde Blender

1. Abrir el `.blend` y seleccionar la pieza (encapsulado, tapa, correa).
2. **Archivo → Exportar → STL (.stl)**, con "Solo selección" marcado. Guardar en `mecanica/stl/`.
3. Para STEP: Blender no exporta STEP de forma nativa. Pueden exportar el STL y convertirlo
   en FreeCAD (**Archivo → Importar**, luego **Pieza → Crear forma desde malla** y
   **Exportar → STEP**). Si no pueden, el STL basta como formato neutro.
4. Agregar en `mecanica/planos_ensamblaje/` vistas con medidas (en Blender: vista ortográfica
   frontal, lateral y superior, con las medidas anotadas) y una vista explotada.
