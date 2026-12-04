"""
Enviar a la app Sensoria PIE las mediciones que llegan a Python (Spyder).

Hay dos formas de usarlo:

A) Ya tienen un programa en Spyder que calcula HR, RMSSD y EDA:
   copien la función enviar_a_app() (y _numero) a su programa y llámenla
   UNA VEZ POR SEGUNDO con los valores calculados:

       enviar_a_app(hr=bpm, rmssd=rmssd, eda=eda)

B) El ESP32 imprime líneas "tiempo_ms,hr,rmssd,eda" por el puerto USB:
   ejecuten este archivo tal cual (F5 en Spyder). Lee el puerto serie y
   envía cada línea a la app.

Antes de usarlo:
  1. Enciendan la app (npm run dev) en este mismo computador.
  2. En la app: ficha del estudiante → Pulsera → "Otra forma: enviar datos desde Python (token)".
     Copien el token (empieza con "sp_") en TOKEN, aquí abajo.
"""

import json
import math
import urllib.error
import urllib.request

# ======================= CONFIGURACIÓN =======================
URL_APP = "http://localhost:3001/api/ingest"  # si la app está en otro computador: http://IP:3001/api/ingest
TOKEN = "PEGAR_AQUI_EL_TOKEN"
PUERTO = "COM3"        # solo para la forma B: el mismo puerto que usan en Arduino
BAUDIOS = 115200
# =============================================================


def _numero(valor):
    """Convierte a float (sirve con números de numpy); NaN o None quedan como 'sin dato'."""
    if valor is None:
        return None
    try:
        v = float(valor)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


def enviar_a_app(hr=None, rmssd=None, eda=None, bateria=None):
    """Envía una medición a la app. Devuelve True si la app la guardó."""
    datos = {"hr": _numero(hr), "rmssd": _numero(rmssd), "eda": _numero(eda)}
    if bateria is not None:
        datos["battery"] = _numero(bateria)
    solicitud = urllib.request.Request(
        URL_APP,
        data=json.dumps(datos).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {TOKEN}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(solicitud, timeout=3):
            return True
    except urllib.error.HTTPError as e:
        # 401 = token incorrecto · 400 = la medición no trae HR, RMSSD ni EDA
        print(f"La app rechazó la medición ({e.code}): {e.read().decode('utf-8', 'ignore')}")
    except urllib.error.URLError as e:
        print(f"No se pudo conectar con la app (¿está abierta con npm run dev?): {e.reason}")
    return False


def _leer_linea(linea):
    """'5000,92.1,58.3,1210' -> (92.1, 58.3, 1210.0). Devuelve None si no es una línea de datos."""
    partes = linea.strip().split(",")
    if len(partes) < 4 or linea.startswith("#"):
        return None
    try:
        float(partes[0])  # la primera columna es el tiempo; si no es número, es el encabezado
    except ValueError:
        return None
    return tuple(_numero(p) if p.strip() else None for p in partes[1:4])


if __name__ == "__main__":
    import serial  # pyserial: viene con Anaconda/Spyder. Si falta: pip install pyserial

    print(f"Leyendo {PUERTO} y enviando a {URL_APP}. Detener con Ctrl+C (o el cuadrado rojo en Spyder).")
    print("Ojo: cierren el Monitor Serie de Arduino; el puerto solo lo puede usar un programa a la vez.")
    with serial.Serial(PUERTO, BAUDIOS, timeout=2) as puerto:
        while True:
            linea = puerto.readline().decode("utf-8", "ignore")
            valores = _leer_linea(linea)
            if valores is None:
                continue
            hr, rmssd, eda = valores
            if enviar_a_app(hr=hr, rmssd=rmssd, eda=eda):
                print(f"Enviado  HR={hr}  RMSSD={rmssd}  EDA={eda}")
