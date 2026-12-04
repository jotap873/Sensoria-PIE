# Cómo pasar los datos de la pulsera a la app

Mientras no esté lista la conexión en tiempo real (Bluetooth), los datos se
cargan con un **archivo**. El recorrido es:

```
ESP32 (MAX30102 + CJMCU-6701)
   │  Serial.print(...)  → una línea por medición
   ▼
Computador: Monitor Serie de Arduino  →  se guarda como archivo .csv
   ▼
App → ficha del estudiante → "Importar archivo" → gráficos y baseline
```

## 1. Formato del archivo

Un archivo de texto (`.csv` o `.txt`) con **una fila por medición** y columnas
separadas por coma:

```csv
tiempo_ms,hr,rmssd,eda
5234,93.3,60.0,1210
6234,93.7,60.5,1211
7234,94.2,61.0,1212
```

| Columna | Qué es | Nombres que la app reconoce |
|---------|--------|-----------------------------|
| Tiempo (obligatoria) | `millis()` del ESP32, segundos, o fecha y hora | `tiempo_ms`, `millis`, `ms`, `tiempo`, `timestamp`, `fecha`, `hora`, `t` |
| Frecuencia cardíaca | BPM | `hr`, `bpm`, `fc`, `pulso`, `frecuencia` |
| RMSSD | ms | `rmssd`, `hrv` |
| EDA | valor del ADC (0–4095) o µS | `eda`, `gsr`, `scl`, `conductancia` |

No es necesario tener las tres señales: basta con el tiempo y al menos una de ellas.
Las celdas vacías o `nan` se aceptan (por ejemplo, si una fila tiene EDA pero aún no hay BPM).

La app también acepta:
- Archivos de **Excel en español** (separados por `;` y con coma decimal).
- Texto **copiado directo del Monitor Serie de Arduino**, incluso con la opción
  "Mostrar marca temporal" activada y con mensajes como `Sensor listo` entremedio
  (esas líneas se ignoran).
- Archivos **sin encabezado**: se asume el orden `tiempo, hr, rmssd, eda`.

Si el tiempo es `millis()` (empieza en 0 al encender el ESP32), la app pregunta
**a qué hora empezó la medición** para ubicar los datos en el día correcto.

Hay un archivo de ejemplo en la app (botón "Descargar archivo de ejemplo") y en
[`web/public/ejemplo_mediciones.csv`](../web/public/ejemplo_mediciones.csv).

## 2. Qué debe imprimir el ESP32

Al final del `loop()`, una vez por segundo (o cada vez que tengan un valor nuevo):

```cpp
// Una vez en setup(), después de Serial.begin(115200):
Serial.println("tiempo_ms,hr,rmssd,eda");

// En loop(): bpm y rmssd vienen del MAX30102, edaRaw de analogRead() del CJMCU-6701
Serial.print(millis());   Serial.print(',');
Serial.print(bpm, 1);     Serial.print(',');
Serial.print(rmssd, 1);   Serial.print(',');
Serial.println(edaRaw);
```

Importante: **no imprimir otros textos en medio de los datos**. Los mensajes al
inicio (antes de la primera fila con comas) se ignoran solos, así que pueden ir ahí.

La EDA se muestrea a 10 Hz y el PPG a 100 Hz, pero no hace falta guardar cada
muestra: para la app basta **1 fila por segundo** (por ejemplo, el promedio de EDA de ese
segundo y el último BPM/RMSSD calculado).

## 3. Cómo guardar el archivo

**Opción A: Monitor Serie del IDE de Arduino (la más simple)**
1. Abre el Monitor Serie a 115200 baudios y deja correr la medición.
2. Al terminar, selecciona todo el texto (`Ctrl + A`), cópialo (`Ctrl + C`).
3. Pégalo en el Bloc de notas y guárdalo como `alumno_fecha.csv`
   (en "Tipo", elige "Todos los archivos").

**Opción B: programa que guarda directo a archivo**
Programas como **CoolTerm** o **PuTTY** pueden guardar todo lo que llega por el puerto
serie en un archivo (en CoolTerm: *Connection → Capture to Text File*). Esto conviene para
mediciones largas.

## 4. Importar en la app

1. Entra a la ficha del estudiante → **Datos fisiológicos** → **Importar archivo**.
2. Elige el archivo y revisa la vista previa (cuántas filas, qué señales, hora de inicio).
3. **Guardar mediciones**. Si importas el mismo archivo dos veces, las mediciones repetidas se omiten.

## 5. Calibrar el baseline con los datos

El protocolo del proyecto usa **10 a 15 minutos en reposo** al inicio de la jornada.
En los gráficos, ajusta **Desde / Hasta** para que cubran solo ese tramo de reposo y
presiona **Usar este tramo como baseline**. La app calcula el promedio de HR, RMSSD y
EDA y lo muestra como una línea punteada en los gráficos.
