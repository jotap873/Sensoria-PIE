# Hardware

Pulsera con un ESP32-S3, un sensor PPG (MAX30102) y un módulo de actividad electrodérmica
(CJMCU-6701), ubicada en la cara ventral de la muñeca.

**Prototipo construido:** circuito armado en **protoboard** con cables de conexión,
alimentado con una **fuente de poder de 5 V** de laboratorio. La EDA se mide con
**electrodos 3M Red Dot 2228**, y el sensor PPG va montado dentro de la **caja de un reloj** con su correa. El modelo 3D de Blender es el **diseño conceptual** del encapsulado final
propuesto en el informe.

## Contenido

| Carpeta / archivo | Qué es |
|---|---|
| `esquematico/esquema_conexion.drawio` | Esquema de conexión en **formato nativo** de draw.io (editable en app.diagrams.net) |
| `esquematico/esquema_conexion.pdf` | El mismo esquema exportado a PDF (vectorial) |
| `esquematico/esquema_conexion.png` | Imagen del esquema (Fig. 2 del informe) |
| `esquematico/conexiones.csv` | Tabla pin a pin, verificada contra el firmware |
| PCB | **No aplica**: el prototipo se armó en protoboard, sin PCB ni archivos de fabricación (ver abajo) |
| `mecanica/render_pulsera_3d.png` | Render del encapsulado conceptual (Fig. 1 del informe) |
| `mecanica/Modelo_pulsera.blend` | Modelo 3D del encapsulado conceptual en **formato nativo** (Blender 5.2.5) |
| `mecanica/stl/` | El modelo en **formato neutro STL**, en milímetros: `pulsera_completa.stl` y cada pieza por separado (`pieza_modulo_central`, `pieza_correa`, `pieza_hebilla_y_enganches`, `pieza_electrodos_eda`) |
| `planos_ensamblaje/plano_armado_protoboard.png` (y `.svg` editable) | Plano de armado del prototipo: dónde va cada cable en la protoboard, con colores por función |
| `mecanica/vistas_con_medidas.png` (y `.svg`) | Vistas frontal, lateral y superior de la pulsera, y detalle del módulo central, con sus medidas en mm |

## Diagrama de bloques

```
            ┌──────────── Fuente de poder 5 V ─────────────┐
            │                                               │
            ▼ 5V                                            ▼ 5V
   ┌─────────────────┐   I2C (GPIO1 SDA, GPIO2 SCL)   ┌──────────────┐
   │    ESP32-S3     │◄──────────────────────────────►│   MAX30102   │  PPG (LED rojo + IR)
   │  (WiFi 2.4 GHz) │   3V3 ─────────────────────────►│  (3.3 V)     │  100 muestras/s
   │                 │                                 └──────────────┘
   │  GPIO5 (ADC1) ◄─┼── divisor 10k/15k ◄── OUT ┌──────────────┐
   │                 │                            │  CJMCU-6701  │◄── 3 electrodos 3M 2228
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

La salida de la EDA va al **GPIO5** (`#define EDA_PIN 5` en el firmware). En el ESP32-S3,
los GPIO 1 a 10 son del ADC1 y se pueden leer con el WiFi encendido.
> Nota: la Fig. 2 del informe muestra este pin como "p4"; el pin correcto es el **5**, y así
> quedó corregido en el esquema de esta carpeta.

## Lectura de la EDA

El CJMCU-6701 se usa sin modificar. Su salida (hasta 5 V) pasa por un divisor de voltaje
10 kΩ / 15 kΩ, que la reduce al 60 % para no superar los 3,3 V del ADC del ESP32-S3. El
firmware compensa el divisor multiplicando la lectura por **1,6667**
(`EDA_DIVISOR = (10k + 15k) / 15k`), y se promedian 16 lecturas por muestra a 20 Hz.

## Prototipo construido vs. diseño propuesto

| Aspecto | Prototipo construido (este repositorio) | Diseño propuesto en el informe |
|---|---|---|
| Circuito | Protoboard con cables de conexión | Electrónica integrada en el encapsulado |
| Alimentación | Fuente de poder de laboratorio de 5 V | Batería LiPo recargable, autonomía de 6 h o más |
| Electrodos EDA | 3 electrodos 3M Red Dot 2228 (adhesivos, con gel, desechables), con un cable de 3 broches al jack del módulo | Electrodos secos de acero inoxidable 316L, reutilizables |
| Sujeción | MAX30102 montado dentro de la caja de un reloj, con su correa (ver `../media/fotos/05_max30102_en_caja_de_reloj.jpeg`) | Encapsulado en TPU o silicona médica (modelo de Blender) |

## Especificaciones del diseño propuesto (del informe)

- **Ubicación:** cara ventral de la muñeca, para circunferencias pediátricas de 3 a 4 cm de diámetro.
- **Masa objetivo:** 50 g. **Autonomía objetivo:** al menos 6 horas lectivas.
- **EDA:** electrodos secos planos de acero inoxidable quirúrgico 316L, de 1,0 cm² o más
  cada uno, separados 15 mm. Como mejora futura se propone aumentar la ganancia del
  CJMCU-6701 (ajustando su resistencia de retroalimentación) para detectar variaciones
  menores a 0,1 µS; en el prototipo el módulo se usó sin modificar.
- **Correa:** elástica de tensión homogénea. Encapsulado en TPU flexible o silicona de grado
  médico (hipoalergénico, ISO 10993-1/10). Sin velcro, plásticos rígidos ni textiles abrasivos.
- **Sin pantalla, sin sonido ni vibración** en la pulsera: las alertas solo van al docente.
- **Estética:** de reloj o pulsera infantil, para que la pueda usar todo el curso y no se note
  quién es estudiante PIE.

## PCB: no aplica

El prototipo se armó en **protoboard**, así que no hay diseño de PCB ni archivos de
fabricación (Gerber, drill). Para replicarlo basta con la
[tabla de conexiones](esquematico/conexiones.csv) y el
[manual de ensamblaje](../manuales/manual_ensamblaje.md). Diseñar una PCB que integre los
módulos en el encapsulado queda como trabajo futuro.

## Mecánica

El prototipo funcional sujeta el sensor PPG con una **correa de reloj** (ver la planilla en `../BOM/`). El modelo
de Blender corresponde al **encapsulado conceptual** del producto final (Fig. 1 del informe):
se incluye como diseño, no fue fabricado.

### Medidas del modelo

El modelo está hecho en Blender con **1 unidad = 1 cm**. Los STL se exportaron en **milímetros**,
que es la unidad que usan las impresoras 3D. Medidas principales:

| Pieza | Medidas (mm) |
|---|---|
| Pulsera completa (cerrada) | 15,0 × 57,6 × 54,2 |
| Módulo central | 15,0 × 20,0 × 5,5 (ancho × alto × espesor) |
| Correa (aro) | 12,8 de ancho; ~54 de diámetro exterior |

![Vistas con medidas](mecanica/vistas_con_medidas.png)

### Cómo exportar desde Blender (si se modifica el modelo)

1. Abrir `Modelo_pulsera.blend` y seleccionar las piezas visibles (las piezas ocultas `Corte_*` y
   `Cubo*` son moldes de corte y no se exportan).
2. **Archivo → Exportar → STL (.stl)**, con **"Selection Only"** marcado y **Scale = 10**
   (convierte de cm a mm). Guardar en `mecanica/stl/`.
3. Para STEP: Blender no exporta STEP de forma nativa. Se puede convertir el STL en FreeCAD
   (**Archivo → Importar**, luego **Pieza → Crear forma desde malla** y **Exportar → STEP**).
   El STL basta como formato neutro.
