# Manual de ensamblaje: pulsera Sensoria PIE (prototipo en protoboard)

Esquema y conexiones: `../hardware/README.md` y `../hardware/esquematico/conexiones.csv`.
Materiales: planilla en `../BOM/`. Fotos del prototipo real: `../media/fotos/`.

**Plano de armado en la protoboard** (seguirlo junto con los pasos 2 a 5):

![Plano de armado en protoboard](../hardware/planos_ensamblaje/plano_armado_protoboard.png)

**Prototipo armado:**

![Protoboard con el prototipo armado](../media/fotos/01_protoboard_vista_general.jpeg)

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
2. El CJMCU-6701 se usa **tal como viene de fábrica**: no hay que modificar el módulo.
3. Insertar el ESP32-S3 en la protoboard, de modo que quede **cruzando la ranura central**
   (cada fila de pines en un lado).

![ESP32-S3 en la protoboard](../media/fotos/02_esp32s3_en_protoboard.jpeg)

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

Usar cables suficientemente largos para llevar el sensor hasta la muñeca. En el prototipo, los
cables del sensor y de los electrodos llegan a la protoboard con conectores:

![Conectores de los cables hacia los sensores](../media/fotos/04_conectores_hacia_sensores.jpeg)

### 4. Módulo EDA (CJMCU-6701) con divisor de voltaje
1. VCC del módulo → riel de **+5 V**; GND del módulo → riel de **GND**.
2. Salida **OUT** del módulo → resistencia de **10 kΩ** → una fila libre de la protoboard
   (nodo A).
3. Nodo A → **GPIO5** del ESP32-S3.
4. Nodo A → resistencia de **15 kΩ** → riel de **GND**.

El divisor reduce la salida del módulo (hasta 5 V) al 60 % (como máximo 3 V), que el ADC del
ESP32 puede leer sin dañarse. El firmware **deshace esa reducción** multiplicando la lectura por
**1,6667** (= (10 kΩ + 15 kΩ) / 15 kΩ, constante `EDA_DIVISOR`), así que la EDA queda expresada en
el voltaje original de salida del módulo, en mV. Si usan otras resistencias, actualicen
`EDA_DIVISOR` en el firmware con (R1 + R2) / R2.
La EDA va al **GPIO5**, que es el pin que lee el firmware (`EDA_PIN 5`). Si la conectan a otro
pin, cambien `EDA_PIN` en el firmware.

![Módulo EDA y divisor de voltaje en la protoboard](../media/fotos/03_modulo_eda_y_divisor.jpeg)

### 5. Electrodos
1. Conectar el **cable de 3 broches** (rojo, amarillo y verde) al **jack** de entrada del
   CJMCU-6701.
2. Al medir, pegar **tres electrodos 3M Red Dot 2228 nuevos** en la cara interna de la muñeca y
   el antebrazo, y conectar cada broche a un electrodo: el **rojo** y el **amarillo** uno al lado
   del otro (separados unos 15 mm) y el **verde** un poco más abajo, cerca de la muñeca.
3. Los electrodos son **de un solo uso**: cambiarlos en cada medición.

![Electrodos 3M en la cara interna de la muñeca](../media/fotos/06_electrodos_en_muneca.jpeg)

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
1. En el prototipo, el MAX30102 va **montado dentro de la caja de un reloj** con su correa, con
   la ventana óptica (los LED) hacia afuera de la caja, para que quede **contra la piel**. Se fijó
   con cinta y los pines quedan accesibles a los lados para conectar los cables.

   ![MAX30102 montado en la caja de un reloj](../media/fotos/05_max30102_en_caja_de_reloj.jpeg)

2. Poner el reloj en la **cara interna de la muñeca**, con el sensor hacia la piel. La correa lo
   presiona contra la piel y además lo tapa de la luz ambiental.
3. Ajustar la correa firme pero sin cortar la circulación: debe caber un dedo bajo la correa.
   Si queda suelta, el sensor se mueve y baja la calidad de la señal; si queda muy apretada,
   llega menos sangre a la piel y el pulso se ve más débil.
4. Pasar los cables del sensor por fuera de la correa, sin tirar del sensor.
5. Los electrodos 3M van pegados en la piel, cerca de la correa, en la misma cara interna de la
   muñeca y el antebrazo (paso 5).

### 8. Verificación final

![Prototipo en pruebas](../media/fotos/07_prototipo_en_pruebas.jpeg)

- Ningún cable suelto en la protoboard (tirar suavemente de cada uno).
- La app recibe datos y, en reposo, la calidad de señal supera el 60 %.
- La calibración termina y el estado pasa a VERDE.

## Del prototipo al diseño final

El informe propone un dispositivo integrado con batería LiPo, electrodos secos de acero 316L
separados 15 mm y un encapsulado de TPU (modelo en `../hardware/mecanica/`). Esa versión no
se construyó. Este manual describe el prototipo funcional en protoboard.
