# Firmware

## `sketch_PPG_v2/` — programa principal de la pulsera

Código para ESP32-S3 (Arduino) que:

1. Lee el **PPG** (MAX30102) a 100 muestras/s, detecta cada latido por la pendiente máxima
   del pulso y calcula los intervalos RR, la frecuencia cardíaca (BPM) y el **RMSSD** en una
   ventana de 60 s. Descarta latidos falsos, perdidos, débiles y artefactos de movimiento.
2. Lee la **EDA** (CJMCU-6701) a 20 Hz y obtiene el nivel tónico, la componente fásica y las
   respuestas SCR por minuto.
3. **Calibra la línea base** de cada persona al detectar pulso estable: junta
   `CALIB_PARES_NECESARIOS` pares de latidos válidos y calcula el RMSSD basal y la EDA basal.
4. Calcula un **nivel de estrés** de 0 a 100 (50 % caída del RMSSD respecto a la base,
   50 % subida de la EDA) y lo clasifica como **VERDE** (< 35), **AMARILLO** (≥ 35) o
   **ROJO** (≥ 65), con histéresis.
5. Envía cada 1 s una línea de texto por **WiFi (TCP)** a la app (puerto 5000) y acepta
   los comandos `CALIBRAR`, `NUEVO` y `BORRAR`, por WiFi o por el Monitor Serie.

El código está comentado y organizado por secciones: núcleo de procesamiento (sin
dependencias de hardware), lectura del sensor, calibración, EDA y WiFi.

### Herramientas y versiones usadas

| Herramienta | Versión |
|---|---|
| Arduino IDE | 2.3.11 |
| Paquete de placas "esp32" de Espressif Systems | 3.3.12 |
| Librería "SparkFun MAX3010x Pulse and Proximity Sensor Library" | 1.1.x (la del Gestor de bibliotecas) |
| Librerías `Wire`, `WiFi`, `Preferences` | Incluidas en el paquete esp32 |

### Configuración del microcontrolador

| Opción en **Tools** (Herramientas) | Valor |
|---|---|
| Board | **ESP32S3 Dev Module** (la placa es un ESP32-S3; si se elige "ESP32 Dev Module", la carga falla con "This chip is ESP32-S3, not ESP32") |
| Port | El COM que aparece al conectar la placa |
| USB CDC On Boot | Por defecto. Si el Monitor Serie no muestra nada, cambiar a **Enabled** y volver a cargar |
| Demás opciones | Por defecto |
| Monitor Serie | **115200 baud** |

### Paso a paso para compilar y cargar

1. Instalar **Arduino IDE 2** desde arduino.cc.
2. **Tools → Board → Boards Manager**: buscar `esp32` e instalar **"esp32 by Espressif Systems"**.
   - Si no aparece: **File → Preferences → Additional boards manager URLs**, pegar
     `https://espressif.github.io/arduino-esp32/package_esp32_index.json` y buscar de nuevo.
3. **Tools → Manage Libraries**: buscar `MAX3010` e instalar
   **"SparkFun MAX3010x Pulse and Proximity Sensor Library"**.
4. Abrir `sketch_PPG_v2/sketch_PPG_v2.ino`.
5. Configurar las tres líneas de la sección "Variables envio por wifi":
   ```cpp
   const char* ssid = "NOMBRE_DE_LA_RED";        // red WiFi de 2,4 GHz
   const char* password = "CONTRASENA_DE_LA_RED";
   const char* serverIP = "192.168.1.100";       // IP del computador con la app
   ```
   La IP del computador aparece al iniciar la app (`npm run dev`), o en Windows con `ipconfig`
   (línea "Dirección IPv4" del adaptador Wi-Fi). El computador y la pulsera deben estar
   en la misma red.
6. Elegir **Tools → Board → esp32 → ESP32S3 Dev Module** y el puerto COM.
7. Presionar **Upload** (→). Si se queda en "Connecting…", mantener apretado el botón
   **BOOT** de la placa hasta que aparezcan los porcentajes.
8. Abrir el **Monitor Serie** a 115200 baud y presionar **RST/EN**. Debe mostrar
   `MAX30102 listo.`, `WiFi conectado. IP ESP32: …` y, con la app abierta, `Aplicacion conectada.`

> **No suban la contraseña real del WiFi** a un repositorio público.

### Parámetros que se pueden ajustar

| Constante | Valor en este código | Para qué |
|---|---|---|
| `LED_BRILLO` | 220 | Brillo del LED del PPG (0–255). Se subió de 150 a 220 porque en la muñeca la calidad de señal era baja (≈23 %). Si la señal se satura (IR cerca del máximo), bajarlo. |
| `IR_CONTACTO_MIN` | 20000 | Umbral de IR para detectar que la pulsera está puesta. Ajustar entre el valor al aire y el valor con la pulsera puesta. |
| `CALIB_PARES_NECESARIOS` | 120 | Pares de latidos válidos para calibrar (~2 min con buena señal). Con 60 calibra en ~1 min, con una base algo menos estable. |
| `CALIB_PARES_MINIMOS` / `CALIB_TIEMPO_MAX_MS` | 50 / 6 min | Si en 6 min no junta los pares, calibra con lo que tenga (mínimo 50 y calidad ≥ 25 %); si no, descarta y reintenta. |
| `UMBRAL_AMARILLO` / `UMBRAL_ROJO` | 35 / 65 | Límites del semáforo (nivel de estrés 0–100). |
| `EDA_UMBRAL_SCR` | 8 mV | Umbral para contar una respuesta fásica de la EDA. |
| `DEBUG_IR` / `DEBUG_EDA` | false | En `true`, el **Serial Plotter** muestra la señal IR o las curvas de EDA (útil para revisar la señal). |

Si la calidad de señal es baja (la app la muestra en %), la calibración puede no terminar
nunca. Antes de cambiar parámetros, revisar: pulsera firme, mano quieta, sin luz directa
sobre el sensor y manos tibias. Prueba rápida: con el sensor en la yema de un dedo, la
calidad debería superar el 70 %.

### Mensaje que envía (protocolo con la app)

Conexión TCP a `serverIP:5000`; una línea por segundo terminada en `\n`:

```
BPM:72.50,RMSSD:41.20,RMSSD_BASAL:45.00,CAMBIO:-8.44,ESTADO:VERDE,EDA:812.30,EDA_TONICO:810.10,EDA_FASICO:2.20,SCR_MIN:1,ESTRES:12.5,ESTRES_RMSSD:5.0,ESTRES_EDA:20.0,EDA_BASAL:800.00,SCR_BASAL:1.00,EDA_USADA:1,CALIDAD:92,PARES:40,PERDIDOS:0,CALIB_PARES:120,SESION:1
```

`ESTADO` ∈ {VERDE, AMARILLO, ROJO, CALIBRANDO, SIN_DATOS}. EDA en mV. Un valor 0 significa
"sin dato". La app responde por la misma conexión con `CALIBRAR` o `NUEVO`.

## `alternativa_bluetooth/sensoria_ble/` — ejemplo opcional

Programa de ejemplo para conectar una pulsera por **Bluetooth Low Energy** directamente con
la app (Chrome/Edge). Viene con valores simulados (`SIMULAR 1`); para usarlo con los
sensores habría que integrar el procesamiento de `sketch_PPG_v2`. **No se probó con
hardware** ni se compiló en el entorno donde se escribió. Requiere
**Tools → Partition Scheme → "Huge APP (3MB No OTA)"**. No es necesario para replicar el
prototipo.
