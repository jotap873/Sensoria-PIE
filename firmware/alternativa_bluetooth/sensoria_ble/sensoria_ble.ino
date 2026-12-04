/*
  Sensoria PIE — pulsera por Bluetooth Low Energy (ESP32)

  La app (Chrome/Edge) se conecta a la pulsera y recibe una medición por segundo.
  Protocolo (no cambiar, debe coincidir con web/src/ble.js):
    - Nombre: empieza con "Sensoria"
    - Servicio  b7a10001-6a2c-4c1e-9f5e-5e9a0e1d0001
      Característica b7a10002-... (notify): texto "hr,rmssd,eda", ej. "92.0,58.3,1210"
      (un valor vacío significa "sin dato", ej. ",,1210")
    - Servicio estándar de batería 0x180F (nivel 0–100 %)

  También imprime cada medición por el puerto serie en formato CSV.

  Pasos:
    1. Pon un NOMBRE_PULSERA distinto a cada pulsera.
    2. Carga este programa al ESP32 (ver firmware/README.md).
    3. En la app: ficha del estudiante → Pulsera → "Conectar por Bluetooth".
*/

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <math.h>

// ======================= CONFIGURACIÓN =======================
const char* NOMBRE_PULSERA = "Sensoria-01";   // distinto para cada pulsera

// 1 = valores inventados (para probar la conexión sin sensores)
// 0 = sensores reales (completar leerSensores() más abajo)
#define SIMULAR 1

const int PIN_EDA = 34;       // recomendado: pin ADC1 (GPIO 32–39)
const int PIN_BATERIA = -1;   // pin con divisor de voltaje de la batería, o -1 si no hay
// =============================================================

#define SERVICE_UUID     "b7a10001-6a2c-4c1e-9f5e-5e9a0e1d0001"
#define MEASUREMENT_UUID "b7a10002-6a2c-4c1e-9f5e-5e9a0e1d0001"

const unsigned long INTERVALO_MS = 1000;

struct Medicion {
  float hr;      // latidos por minuto (NAN si no hay dato)
  float rmssd;   // ms (NAN si no hay dato)
  float eda;     // valor del ADC 0–4095, o µS si lo convierten (NAN si no hay dato)
};

BLECharacteristic* chMedicion;
BLECharacteristic* chBateria;
volatile bool conectado = false;
unsigned long ultimaMedicion = 0;
unsigned long ultimaBateria = 0;

// ------------------------- SENSORES --------------------------

// RMSSD = raíz del promedio de las diferencias al cuadrado entre intervalos
// consecutivos entre latidos (intervalos P-P en ms). Necesita al menos 2 intervalos.
float calcularRMSSD(const float* intervalos, int n) {
  if (n < 2) return NAN;
  float suma = 0;
  for (int i = 1; i < n; i++) {
    float d = intervalos[i] - intervalos[i - 1];
    suma += d * d;
  }
  return sqrt(suma / (n - 1));
}

void leerSensores(Medicion& m) {
#if SIMULAR
  float t = millis() / 1000.0;
  m.hr = 90 + 3 * sin(t / 5.0) + random(-10, 10) / 10.0;
  m.rmssd = 58 + 4 * sin(t / 7.0) + random(-10, 10) / 10.0;
  m.eda = 1200 + 15 * sin(t / 20.0) + random(-5, 5);
#else
  // >>> Aquí va el código del equipo para el MAX30102 y el CJMCU-6701 <<<
  //   m.hr = bpmPromedio;
  //   m.rmssd = calcularRMSSD(intervalosPP, nIntervalos);
  //   m.eda = promedioEdaDelUltimoSegundo;
  m.hr = NAN;
  m.rmssd = NAN;
  m.eda = analogRead(PIN_EDA);
#endif
}

int leerBateria() {
  if (PIN_BATERIA < 0) return -1;
  float volts = analogReadMilliVolts(PIN_BATERIA) * 2 / 1000.0;  // divisor 1:2
  int pct = (int)((volts - 3.3) / (4.2 - 3.3) * 100);
  return constrain(pct, 0, 100);
}

// ------------------------- BLUETOOTH -------------------------

class EventosConexion : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    conectado = true;
    Serial.println("# App conectada");
  }
  void onDisconnect(BLEServer* server) override {
    conectado = false;
    Serial.println("# App desconectada, esperando reconexión...");
    BLEDevice::startAdvertising();  // vuelve a ser visible para que la app reconecte
  }
};

void iniciarBluetooth() {
  BLEDevice::init(NOMBRE_PULSERA);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new EventosConexion());

  BLEService* servicio = server->createService(SERVICE_UUID);
  chMedicion = servicio->createCharacteristic(
      MEASUREMENT_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  chMedicion->addDescriptor(new BLE2902());
  servicio->start();

  BLEService* bateria = server->createService(BLEUUID((uint16_t)0x180F));
  chBateria = bateria->createCharacteristic(
      BLEUUID((uint16_t)0x2A19), BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  chBateria->addDescriptor(new BLE2902());
  uint8_t nivel = 100;
  chBateria->setValue(&nivel, 1);
  bateria->start();

  BLEAdvertising* anuncio = BLEDevice::getAdvertising();
  anuncio->addServiceUUID(SERVICE_UUID);
  anuncio->setScanResponse(true);  // el nombre va en la respuesta de escaneo (no cabe junto al UUID)
  BLEDevice::startAdvertising();
}

void formatear(float v, int decimales, char* destino, size_t tam) {
  if (isnan(v)) destino[0] = '\0';
  else snprintf(destino, tam, "%.*f", decimales, v);
}

// -------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  iniciarBluetooth();
  Serial.printf("# Sensoria PIE - pulsera Bluetooth \"%s\"\n", NOMBRE_PULSERA);
  Serial.println("tiempo_ms,hr,rmssd,eda");
}

void loop() {
  if (millis() - ultimaMedicion >= INTERVALO_MS) {
    ultimaMedicion = millis();
    Medicion m;
    leerSensores(m);

    char hr[16], rmssd[16], eda[16], texto[64];
    formatear(m.hr, 1, hr, sizeof(hr));
    formatear(m.rmssd, 1, rmssd, sizeof(rmssd));
    formatear(m.eda, 2, eda, sizeof(eda));
    snprintf(texto, sizeof(texto), "%s,%s,%s", hr, rmssd, eda);
    Serial.printf("%lu,%s\n", ultimaMedicion, texto);

    if (conectado) {
      chMedicion->setValue((uint8_t*)texto, strlen(texto));
      chMedicion->notify();
    }
  }

  if (millis() - ultimaBateria >= 60000) {
    ultimaBateria = millis();
    int pct = leerBateria();
    if (pct >= 0) {
      uint8_t nivel = pct;
      chBateria->setValue(&nivel, 1);
      if (conectado) chBateria->notify();
    }
  }
}
