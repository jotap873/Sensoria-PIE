# Manual de ensamblaje: pulsera Sensoria PIE (prototipo en protoboard)

Esquema y conexiones: `../hardware/README.md` y `../hardware/esquematico/conexiones.csv`.
Materiales: planilla en `../BOM/`.

> ⚠️ **Por completar por el equipo:** agregar fotos de cada paso en `../media/fotos/`
> y enlazarlas aquí. Indicar también qué correa o carcasa comercial usaron y cómo
> fijaron el sensor PPG a la muñeca.

## ⚠️ Precauciones durante el armado

- Hacer todas las conexiones con la **fuente de poder apagada** y el USB desconectado.
- Revisar dos veces la polaridad antes de encender: **+5 V y GND invertidos dañan los módulos.**
  El MAX30102 va a **3V3**, no a 5 V.
- Antes de energizar por primera vez, revisar con un multímetro que **no haya cortocircuito**
  entre 5 V, 3V3 y GND.
- Fijar la fuente de poder en **5,0 V** y, si lo permite, limitar la corriente a unos 500 mA
  antes de conectar el circuito.
- Si se sueldan pines a los módulos: usar soporte para el cautín, ventilación y lentes de seguridad.

## Herramientas

Fuente de poder de laboratorio de 5 V, multímetro, pelacables y computador con Arduino IDE
(ver `../firmware/README.md`). Cautín y estaño, solo si los módulos vienen sin pines soldados.

## Pasos

### 1. Preparar los módulos
1. Si el ESP32-S3, el MAX30102 o el CJMCU-6701 vienen sin pines (headers), soldarlos.
2. En el CJMCU-6701, ajustar la resistencia de retroalimentación para aumentar la ganancia,
   como se describe en el informe (sensibilidad ante variaciones menores a 0,1 µS).
   ⚠️ **Completar con el valor de resistencia usado.**
3. Insertar el ESP32-S3 en la protoboard, de modo que quede **cruzando la ranura central**
   (cada fila de pines en un lado).

### 2. Rieles de alimentación
1. Conectar el **+5 V** de la fuente a un riel rojo de la protoboard y el **GND** a un riel azul.
2. Unir el pin **5V** del ESP32-S3 al riel de +5 V, y un pin **GND** del ESP32-S3 al riel de GND.
   Así todo comparte la misma tierra.

### 3. Sensor PPG (MAX30102)
| MAX30102 | Conectar a |
|---|---|
| VCC | Pin **3V3** del ESP32-S3 |
| GND | Riel de GND |
| SDA | **GPIO1** |
| SCL | **GPIO2** |
| INT | GPIO3 (opcional; el firmware no la usa) |

Usar cables suficientemente largos para llevar el sensor hasta la muñeca.

### 4. Módulo EDA (CJMCU-6701) con divisor de voltaje
1. VCC del módulo → riel de **+5 V**; GND del módulo → riel de **GND**.
2. Salida **OUT** del módulo → resistencia de **10 kΩ** → una fila libre de la protoboard
   (nodo A).
3. Nodo A → **GPIO5** del ESP32-S3.
4. Nodo A → resistencia de **15 kΩ** → riel de **GND**.

El divisor reduce la salida de hasta 5 V a un máximo de 3 V, que el ADC del ESP32 puede leer.
⚠️ El esquema del informe indica "p4"; el firmware usa **GPIO5**. Usen GPIO5, o cambien
`EDA_PIN` en el firmware para que coincida con el cableado.

### 5. Electrodos
1. Conectar los dos cables de electrodos a la entrada de electrodos del CJMCU-6701.
2. Al medir, pegar **dos electrodos 3M Red Dot 2228 nuevos** en la cara interna de la muñeca,
   separados unos 15 mm, y conectar cada cable al broche de un electrodo.
3. Los electrodos son **de un solo uso**: cambiarlos en cada medición.

### 6. Cargar el firmware y probar
1. Con la fuente **apagada**, conectar el ESP32-S3 al computador por USB y cargar el
   firmware (ver `../firmware/README.md`).
2. Abrir el Monitor Serie (115200): debe decir `MAX30102 listo.` y `WiFi conectado`.
3. Con `DEBUG_IR = true`, el Serial Plotter debe mostrar una onda de pulso al poner un dedo
   sobre el sensor. Después, volver a `DEBUG_IR = false` y cargar de nuevo.
4. ⚠️ Revisar en la documentación de su placa si se puede tener el USB y la fuente externa
   conectados al mismo tiempo. Si no hay certeza, **desconectar el USB** antes de encender la
   fuente.
5. Encender la fuente de 5 V. Encender la app y comprobar que la pulsera aparece en
   **Conectar pulsera WiFi**.

### 7. Sujeción a la muñeca
1. Fijar el sensor MAX30102 con la ventana óptica hacia la piel, en la cara interna de la
   muñeca, usando la correa o carcasa comercial. ⚠️ **Completar cuál usaron y cómo.**
2. Tapar el sensor de la luz ambiental (la correa puede cubrirlo).
3. Ajustar firme pero sin cortar la circulación: debe caber un dedo bajo la correa.

### 8. Verificación final
- Ningún cable suelto en la protoboard (tirar suavemente de cada uno).
- La app recibe datos y, en reposo, la calidad de señal supera el 60 %.
- La calibración termina y el estado pasa a VERDE.

## Del prototipo al diseño final

El informe propone un dispositivo integrado con batería LiPo, electrodos secos de acero 316L
separados 15 mm y un encapsulado de TPU (modelo en `../hardware/mecanica/`). Esa versión no
se construyó. Este manual describe el prototipo funcional en protoboard.
