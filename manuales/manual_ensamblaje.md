# Manual de ensamblaje: pulsera Sensoria PIE

Esquema y conexiones: `../hardware/README.md` y `../hardware/esquematico/conexiones.csv`.
Materiales: `../BOM/bom.csv`.

> ⚠️ **Por completar por el equipo:** agregar fotos de cada paso en `../media/fotos/` y
> enlazarlas aquí, y detallar el montaje mecánico real (cómo se fija cada módulo dentro de la
> carcasa y cómo se pasan los cables de los electrodos por la correa).

## ⚠️ Precauciones durante el armado

- Trabajar **sin alimentación conectada** mientras se suelda o se cambian cables.
- Cautín: usar soporte, ventilación y lentes de seguridad. No soldar sobre la batería.
- **Batería LiPo:** no perforar, doblar ni cortocircuitar. Aislar los terminales con cinta
  o termorretráctil antes de manipularla. Cargarla solo con un cargador para LiPo.
- Antes de energizar por primera vez, revisar con un multímetro que **no haya cortocircuito**
  entre 5 V, 3V3 y GND.
- Los electrodos deben quedar con bordes pulidos: sin filos que puedan dañar la piel.

## Herramientas

Cautín y estaño, multímetro, pelacables, alicate, pistola de silicona o adhesivo,
impresora 3D (para la carcasa) y computador con Arduino IDE (ver `../firmware/README.md`).

## Pasos

### 1. Preparar los módulos
1. Soldar los pines (headers) al ESP32-S3, al MAX30102 y al CJMCU-6701 si vienen sin soldar.
2. En el CJMCU-6701, ajustar la resistencia de retroalimentación para aumentar la ganancia,
   como se describe en el informe (sensibilidad ante variaciones menores a 0,1 µS).
   ⚠️ **Completar con el valor de resistencia usado.**

### 2. Conectar el sensor PPG (MAX30102)
| MAX30102 | ESP32-S3 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO1 |
| SCL | GPIO2 |
| INT | GPIO3 (opcional; el firmware no la usa) |

### 3. Conectar el módulo EDA (CJMCU-6701) con el divisor de voltaje
1. VCC del módulo → +5 V; GND del módulo → GND común con el ESP32.
2. Salida OUT del módulo → resistencia de **10 kΩ** → nodo A.
3. Nodo A → **GPIO5** del ESP32-S3.
4. Nodo A → resistencia de **15 kΩ** → GND.

El divisor reduce la salida de 5 V a un máximo de 3 V, que el ADC del ESP32 puede leer.
⚠️ El esquema del informe indica "p4"; el firmware usa **GPIO5**. Usen GPIO5, o cambien
`EDA_PIN` en el firmware para que coincida con el cableado.

### 4. Electrodos
1. Cortar o adquirir dos electrodos planos de **acero inoxidable 316L** de al menos 1 cm².
2. Soldar o crimpar un cable a cada electrodo y conectarlos a la entrada de electrodos del
   CJMCU-6701.
3. Fijarlos en la cara interna de la correa, **separados 15 mm**, para que queden en la cara
   ventral de la muñeca.

### 5. Alimentación
1. Conectar la salida de 5 V del módulo de batería al pin **5V** del ESP32 y al VCC del
   CJMCU-6701; GND común.
2. Verificar con el multímetro que llegan 5 V y que el pin 3V3 del ESP32 entrega 3,3 V.

### 6. Prueba antes de cerrar la carcasa
1. Cargar el firmware (ver `../firmware/README.md`).
2. Abrir el Monitor Serie (115200): debe decir `MAX30102 listo.` y `WiFi conectado`.
3. Con `DEBUG_IR = true`, el Serial Plotter debe mostrar una onda de pulso al poner un dedo
   sobre el sensor.
4. Encender la app y comprobar que la pulsera aparece en **Conectar pulsera WiFi**.
5. Volver a poner `DEBUG_IR = false` y cargar de nuevo.

### 7. Montaje mecánico
1. Imprimir la carcasa (archivos en `../hardware/mecanica/`).
   ⚠️ **Completar:** material, relleno, altura de capa y soportes usados.
2. Ubicar el MAX30102 con la ventana óptica hacia la piel y sin luz que se filtre por los bordes.
3. Fijar los módulos y la batería dentro de la carcasa (adhesivo o encaje). Dejar acceso al
   botón de encendido o al conector de carga.
4. Unir la carcasa a la correa elástica.

### 8. Verificación final
- La pulsera queda firme sin apretar en una muñeca de 3–4 cm de diámetro.
- No hay cables ni bordes expuestos que toquen la piel.
- Masa total cercana a 50 g.
- La app recibe datos y la calidad de señal en reposo supera el 60 %.
