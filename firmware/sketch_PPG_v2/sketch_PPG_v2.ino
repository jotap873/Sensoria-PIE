#include <Wire.h>
#include <math.h>
// Libreria SparkFun_MAX3010x_Pulse_and_Proximity_Sensor_Library
#include "MAX30105.h"
#include <WiFi.h>
#include <Preferences.h>

#define SDA_PIN 1 //PPG
#define SCL_PIN 2 //PPG
#define EDA_PIN 5 // EDA

MAX30105 particleSensor;
Preferences prefs;

// depuracion
const bool DEBUG_IR   = false;   // true = Plotter con la señal IR
const bool DEBUG_EDA  = false;   // true = Plotter con las curvas EDA
const bool DEBUG_WIFI = false;   // true = imprime cada mensaje enviado
const byte LED_BRILLO = 220;     // brillo del led del PPG: entre 0 y 255 (150 daba poca calidad de senal en la muneca)

// =====================================================================
// ======================= NUCLEO_INICIO ===============================
// Logica pura (sin Serial, sin millis). El tiempo se cuenta con las
// muestras del sensor: 100 muestras/s -> 10 ms por muestra. Asi el RR no
// depende de cuanto tarde el loop (WiFi, Serial, EDA).
// =====================================================================

enum EstadoEstres { VERDE, AMARILLO, ROJO, CALIBRANDO, SIN_DATOS };
// Clasificacion de un intervalo RR. Va aqui arriba (antes de cualquier
// funcion) porque el IDE de Arduino coloca los prototipos automaticos
// antes de la primera funcion del archivo.
enum ResultadoRR { RR_OK, RR_FUERA, RR_PERDIDO, RR_INCONSISTENTE };
EstadoEstres estadoEstres = SIN_DATOS;

float limitar01(float x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }

const float DT_MS = 10.0f;                 // 400 Hz con promedio de 4 = 100 Hz
const float IR_CONTACTO_MIN = 20000;       // AJUSTAR: entre IR al aire y con pulsera
const uint16_t CONTACTO_DEBOUNCE = 20;     // 200 ms bajo el umbral = sin contacto

// ---------------- Detector de latidos ----------------
// Invierte la senal (en el PPG la sangre BAJA el IR), la suaviza y usa su
// DERIVADA: el latido se marca en el punto de subida mas rapida del pulso.
// - La derivada casi elimina la deriva lenta (respiracion, presion).
// - La muesca dicrota tiene una subida mucho menor: no da latidos falsos.
// - Es el punto de referencia mas estable del PPG para medir RR.
// El instante se interpola (precision mejor que los 10 ms de muestreo).
const float PPG_ALFA_LP = 0.20f;           // pasa bajos (x2), ~3.5 Hz
const uint8_t PPG_PASO_DERIV = 5;          // pendiente medida sobre 5 muestras (50 ms): menos ruido
const float PPG_FRAC_UMBRAL = 0.45f;       // umbral = 45 % de la pendiente tipica
const float PPG_FRAC_DEBIL = 0.60f;        // pulso < 60 % de lo tipico = debil (tiempo poco preciso)
const float PPG_FACTOR_ARTEFACTO = 3.0f;   // pulso > 3x lo tipico = movimiento
const uint16_t PPG_PICO_MAX_MUESTRAS = 30; // la subida del pulso dura < 0.3 s

// Amplitud tipica = MEDIANA de los maximos de las ultimas 5 ventanas de
// 1.5 s. Cada ventana contiene al menos un latido real, asi que el ruido,
// los latidos debiles y un artefacto aislado no arrastran el umbral.
const uint16_t PPG_VENTANA = 150;          // 1.5 s
const uint8_t PPG_N_VENTANAS = 5;

float ppgLP1 = 0, ppgLP2 = 0, ppgPrev = 0;
float ppgHist[PPG_PASO_DERIV];
uint8_t ppgHistSpot = 0;
float ppgAmpRef = 0;
float ppgVentMax = 0;
float ppgVentanas[PPG_N_VENTANAS];
uint8_t ppgVentSpot = 0, ppgVentCount = 0;
uint32_t ppgVentInicio = 0;
bool ppgIniciado = false, ppgEnPico = false, ppgEsperaNext = false, ppgHayLatido = false;
uint32_t ppgInicioIdx = 0, ppgPicoIdx = 0, ppgPicoInicio = 0, ppgUltimoLatidoIdx = 0;
float ppgPicoVal = 0, ppgPicoPrev = 0, ppgPicoNext = 0;
uint16_t ppgRefractario = 30;              // muestras; se adapta al ritmo

void reiniciarDetector()
{
  ppgIniciado = false;
  ppgEnPico = false;
  ppgHayLatido = false;
  ppgAmpRef = 0;
  ppgVentCount = 0;
  ppgVentSpot = 0;
  ppgRefractario = 30;
}

void actualizarAmplitud(float s, uint32_t idx)
{
  if (s > ppgVentMax) ppgVentMax = s;
  if (idx - ppgVentInicio < PPG_VENTANA) return;

  ppgVentanas[ppgVentSpot] = ppgVentMax;
  ppgVentSpot = (ppgVentSpot + 1) % PPG_N_VENTANAS;
  if (ppgVentCount < PPG_N_VENTANAS) ppgVentCount++;
  ppgVentMax = 0;
  ppgVentInicio = idx;

  float t[PPG_N_VENTANAS];
  for (uint8_t i = 0; i < ppgVentCount; i++) t[i] = ppgVentanas[i];
  for (uint8_t i = 1; i < ppgVentCount; i++)
  {
    float x = t[i]; int j = i - 1;
    while (j >= 0 && t[j] > x) { t[j + 1] = t[j]; j--; }
    t[j + 1] = x;
  }
  ppgAmpRef = (ppgVentCount % 2) ? t[ppgVentCount / 2]
                                 : 0.5f * (t[ppgVentCount / 2 - 1] + t[ppgVentCount / 2]);
}

// Devuelve true cuando termina un pulso. tMs = instante de subida maxima.
// artefacto = pulso demasiado grande (movimiento); debil = pulso pequeno
bool detectarLatido(float ir, uint32_t idx, double &tMs, bool &artefacto, bool &debil)
{
  float x = -ir;                            // invertido: el pulso sube

  if (!ppgIniciado)
  {
    ppgLP1 = x; ppgLP2 = x; ppgPrev = 0;
    for (uint8_t i = 0; i < PPG_PASO_DERIV; i++) ppgHist[i] = x;
    ppgHistSpot = 0;
    ppgInicioIdx = idx;
    ppgVentInicio = idx + 30;               // se ignora el arranque del filtro
    ppgVentMax = 0;
    ppgIniciado = true;
    return false;
  }

  ppgLP1 += PPG_ALFA_LP * (x - ppgLP1);
  ppgLP2 += PPG_ALFA_LP * (ppgLP1 - ppgLP2);
  // Pendiente: diferencia con la muestra de hace PPG_PASO_DERIV
  float s = (ppgLP2 - ppgHist[ppgHistSpot]) / PPG_PASO_DERIV;
  ppgHist[ppgHistSpot] = ppgLP2;
  ppgHistSpot = (ppgHistSpot + 1) % PPG_PASO_DERIV;

  if (idx - ppgInicioIdx < 30) { ppgPrev = s; return false; }
  actualizarAmplitud(s, idx);
  if (ppgVentCount == 0) { ppgPrev = s; return false; }   // aun aprendiendo (1.5 s)

  float umbral = PPG_FRAC_UMBRAL * ppgAmpRef;
  bool latido = false;

  if (!ppgEnPico)
  {
    bool fueraRefractario = !ppgHayLatido || (idx - ppgUltimoLatidoIdx >= ppgRefractario);
    if (s > umbral && fueraRefractario)
    {
      ppgEnPico = true;
      ppgPicoVal = s; ppgPicoIdx = idx; ppgPicoPrev = ppgPrev;
      ppgEsperaNext = true;
      ppgPicoInicio = idx;
    }
  }
  else
  {
    if (s > ppgPicoVal)
    {
      ppgPicoVal = s; ppgPicoIdx = idx; ppgPicoPrev = ppgPrev;
      ppgEsperaNext = true;
    }
    else if (ppgEsperaNext)
    {
      ppgPicoNext = s;
      ppgEsperaNext = false;
    }

    if (s < umbral || idx - ppgPicoInicio > PPG_PICO_MAX_MUESTRAS)
    {
      ppgEnPico = false;

      // Interpolacion parabolica del instante
      float off = 0;
      float den = ppgPicoPrev - 2.0f * ppgPicoVal + ppgPicoNext;
      if (!ppgEsperaNext && fabsf(den) > 1e-6f)
      {
        off = 0.5f * (ppgPicoPrev - ppgPicoNext) / den;
        if (off > 0.5f) off = 0.5f;
        if (off < -0.5f) off = -0.5f;
      }
      tMs = ((double)ppgPicoIdx + off) * DT_MS;

      artefacto = (ppgPicoVal > PPG_FACTOR_ARTEFACTO * ppgAmpRef);
      debil = (ppgPicoVal < PPG_FRAC_DEBIL * ppgAmpRef);

      ppgUltimoLatidoIdx = ppgPicoIdx;
      ppgHayLatido = true;
      latido = true;
    }
  }

  ppgPrev = s;
  return latido;
}

// ---------------- Intervalos RR ----------------
const float RR_MIN_MS = 300;               // 200 BPM
const float RR_MAX_MS = 1500;              // 40 BPM
const uint8_t RR_SIZE = 30;
const uint8_t RR_MEDIAN_SIZE = 7;
const float RR_MAX_VARIATION = 0.25f;      // +-25 % respecto a la mediana
const float RR_ESPURIO_FRACCION = 0.60f;   // antes del 60 % de la mediana = latido falso
const uint8_t RR_MALOS_PARA_REINICIAR = 8;
const uint8_t ESPURIOS_PARA_REINICIAR = 6;
const float RR_DIFF_MAX_MS = 200;          // diferencia sucesiva mayor = artefacto


float rrIntervals[RR_SIZE];
uint8_t rrSpot = 0, validRR = 0;
bool rrAceptado = false, rrAnteriorValido = false;
float rrAnterior = 0;
uint8_t rrMalosSeguidos = 0, espuriosSeguidos = 0;
double ultimoLatidoT = -1;
uint32_t latidosPerdidos = 0, rrRechazados = 0, rrAceptadosTotal = 0;
float bpm = 0, bpmPromedio = 0;

// Calidad: % de intervalos aceptados entre los ultimos 30
const uint8_t CALIDAD_SIZE = 30;
bool calidadBuf[CALIDAD_SIZE];
uint8_t calidadSpot = 0, calidadCount = 0;
float calidadRR = 0;
const float CALIDAD_MIN = 20.0f;           // por debajo no se calcula estres

// Pares de RR ADYACENTES validos (diferencias sucesivas)
const uint8_t PARES_SIZE = 128;
uint32_t paresT[PARES_SIZE];
float paresD[PARES_SIZE];
uint8_t paresSpot = 0, paresCount = 0, paresEnVentana = 0;
const double RMSSD_VENTANA_MS = 60000;     // ventana de 60 s
const uint8_t RMSSD_MIN_PARES = 10;
float rmssd = 0;
float porcentajeRMSSD = 0;

// ---------------- Calibracion ----------------
const uint16_t CALIB_MAX = 160;
const uint16_t CALIB_PARES_NECESARIOS = 120;    // ~2 min de datos buenos
const uint16_t CALIB_PARES_MINIMOS = 50;
const double CALIB_TIEMPO_MAX_MS = 360000;      // 6 min con contacto
const double CALIB_SIN_CONTACTO_MAX_MS = 15000; // sin contacto > 15 s = empezar de nuevo
// Cambio de sujeto: si la pulsera pasa este tiempo sin contacto, se asume
// que se la quitaron. La linea base se invalida y el siguiente que se la
// ponga se calibra de nuevo (la base de una persona NO sirve para otra).
const double CAMBIO_SUJETO_SIN_CONTACTO_MS = 30000;
uint16_t sesionId = 0;                          // aumenta con cada calibracion lograda
const float CALIB_CALIDAD_MIN = 25.0f;
const float RMSSD_BASAL_MIN = 8.0f;
const float RMSSD_BASAL_MAX = 150.0f;

bool calibrado = false, calibrando = false;
float calibD[CALIB_MAX];
uint16_t calibN = 0;
uint32_t calibEvaluados = 0, calibAceptados = 0;
double calibTiempo = 0, calibUltimaRev = 0;
float rmssdBasal = 0, calibRMSSD = 0, calibCalidad = 0;
bool calibBajaConfianza = false;

// ---------------- Contacto ----------------
uint16_t bajoUmbralSeguidos = 0;
bool hayContacto = false;
double sinContactoDesde = -1;

// ---------------- Estres ----------------
const float EDA_MIN_VALIDO_MV = 50.0f;
const float EDA_POLARIDAD = 1.0f;          // -1.0 si la senal BAJA con mas sudor
const float PESO_RMSSD = 0.50f;
const float PESO_EDA = 0.50f;
const float RMSSD_ZONA_NORMAL = 15.0f;     // caidas de hasta 15 % son variacion normal: 0 puntos
const float RMSSD_CAIDA_MAX = 50.0f;       // caida del 50 % = 100 puntos
const float EDA_SUBIDA_MAX = 40.0f;
const float SCR_SUBIDA_MAX = 5.0f;
const float UMBRAL_AMARILLO = 35.0f;
const float UMBRAL_ROJO = 65.0f;
const float ESTRES_HISTERESIS = 5.0f;
const float ESTRES_ALFA = 0.15f;

float estresScore = 0, estresRMSSD = 0, estresEDA = 0;
float edaNivel = 0, cambioEDA = 0;
bool edaUsada = false, estresInicializado = false;

// ---------- Utilidades ----------
void ordenar(float *v, uint16_t n)
{
  for (uint16_t i = 1; i < n; i++)
  {
    float x = v[i];
    int j = i - 1;
    while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; }
    v[j + 1] = x;
  }
}

// RMSSD robusto: descarta diferencias anormales (> 4.5x la mediana de |d|),
// que son restos de artefactos. Se usa IGUAL en la calibracion y en la
// medicion, para que la base y el valor actual sean comparables.
float rmssdRobusto(const float *d, uint16_t n)
{
  if (n < RMSSD_MIN_PARES) return 0;

  static float absd[CALIB_MAX];
  if (n > CALIB_MAX) n = CALIB_MAX;
  for (uint16_t i = 0; i < n; i++) absd[i] = fabsf(d[i]);
  ordenar(absd, n);

  float med = (n % 2) ? absd[n / 2] : 0.5f * (absd[n / 2 - 1] + absd[n / 2]);
  float lim = 4.5f * med;
  if (lim < 25.0f) lim = 25.0f;

  double suma = 0;
  uint16_t k = 0;
  for (uint16_t i = 0; i < n; i++)
  {
    if (fabsf(d[i]) <= lim) { suma += (double)d[i] * d[i]; k++; }
  }
  if (k < RMSSD_MIN_PARES) return 0;
  return sqrt(suma / k);
}

void registrarCalidad(bool ok)
{
  calidadBuf[calidadSpot] = ok;
  calidadSpot = (calidadSpot + 1) % CALIDAD_SIZE;
  if (calidadCount < CALIDAD_SIZE) calidadCount++;

  uint8_t buenos = 0;
  for (uint8_t i = 0; i < calidadCount; i++) if (calidadBuf[i]) buenos++;
  calidadRR = 100.0f * buenos / calidadCount;

  if (calibrando)
  {
    calibEvaluados++;
    if (ok) calibAceptados++;
  }
}

void agregarPar(double t, float d)
{
  paresT[paresSpot] = (uint32_t)t;
  paresD[paresSpot] = d;
  paresSpot = (paresSpot + 1) % PARES_SIZE;
  if (paresCount < PARES_SIZE) paresCount++;

  if (calibrando && calibN < CALIB_MAX) calibD[calibN++] = d;
}

void rmssdVentana(double tAhora)
{
  static float temp[PARES_SIZE];
  uint8_t n = 0;
  for (uint8_t i = 0; i < paresCount; i++)
  {
    if (tAhora - paresT[i] <= RMSSD_VENTANA_MS) temp[n++] = paresD[i];
  }
  paresEnVentana = n;
  rmssd = rmssdRobusto(temp, n);
}

float medianaRR()
{
  if (validRR < 3) return 0;
  uint8_t n = (validRR > RR_MEDIAN_SIZE) ? RR_MEDIAN_SIZE : validRR;
  float t[RR_MEDIAN_SIZE];
  for (uint8_t i = 0; i < n; i++) t[i] = rrIntervals[(rrSpot + RR_SIZE - 1 - i) % RR_SIZE];
  ordenar(t, n);
  return (n % 2) ? t[n / 2] : 0.5f * (t[n / 2 - 1] + t[n / 2]);
}

float referenciaRR()
{
  if (validRR == 0) return 0;
  if (validRR < 3) return rrIntervals[(rrSpot + RR_SIZE - 1) % RR_SIZE];
  return medianaRR();
}

ResultadoRR clasificarRR(float rr)
{
  float ref = referenciaRR();

  // Latido perdido: el intervalo mide ~2, 3 o 4 RR normales
  if (ref > 0)
  {
    float k = rr / ref;
    long n = lroundf(k);
    if (n >= 2 && n <= 4 && fabsf(k / n - 1.0f) <= 0.15f) return RR_PERDIDO;
  }

  if (rr < RR_MIN_MS || rr > RR_MAX_MS) return RR_FUERA;
  if (ref == 0) return RR_OK;
  return (fabsf(rr - ref) / ref <= RR_MAX_VARIATION) ? RR_OK : RR_INCONSISTENTE;
}

void reiniciarReferenciaRR()
{
  validRR = 0;
  rrSpot = 0;
  rrAnteriorValido = false;
  rrMalosSeguidos = 0;
}

void procesarRR(float rr, double t)
{
  ResultadoRR r = clasificarRR(rr);
  rrAceptado = (r == RR_OK);
  registrarCalidad(rrAceptado);

  if (!rrAceptado)
  {
    rrAnteriorValido = false;          // nunca se resta a traves de un hueco

    if (r == RR_PERDIDO)
    {
      latidosPerdidos++;               // la referencia sigue siendo buena:
      return;                          // NO cuenta para reiniciarla
    }

    rrRechazados++;
    rrMalosSeguidos++;
    uint8_t limite = (validRR < 3) ? 2 : RR_MALOS_PARA_REINICIAR;
    if (rrMalosSeguidos >= limite) reiniciarReferenciaRR();
    return;
  }

  rrMalosSeguidos = 0;
  rrAceptadosTotal++;

  rrIntervals[rrSpot] = rr;
  rrSpot = (rrSpot + 1) % RR_SIZE;
  if (validRR < RR_SIZE) validRR++;

  if (rrAnteriorValido)
  {
    float d = rr - rrAnterior;
    if (fabsf(d) <= RR_DIFF_MAX_MS) agregarPar(t, d);
  }
  rrAnterior = rr;
  rrAnteriorValido = true;

  bpm = 60000.0f / rr;
  float m = medianaRR();
  if (m > 0) bpmPromedio = 60000.0f / m;

  // Refractario del detector: 55 % del RR tipico (evita la muesca dicrota)
  float base = (m > 0) ? m : rr;
  uint16_t rf = (uint16_t)(0.55f * base / DT_MS);
  ppgRefractario = (rf > 30) ? rf : 30;
}

bool latidoAnteriorDebil = false;

void procesarLatido(double t, bool artefacto, bool debil)
{
  if (artefacto)
  {
    rrAnteriorValido = false;
    latidoAnteriorDebil = false;
    ultimoLatidoT = t;
    registrarCalidad(false);
    return;
  }

  if (ultimoLatidoT < 0) { ultimoLatidoT = t; latidoAnteriorDebil = debil; return; }

  float rr = (float)(t - ultimoLatidoT);
  float m = medianaRR();

  // Latido falso: llega demasiado pronto. Se ignora y NO se mueve la referencia.
  bool espurio = (rr < RR_MIN_MS) || (m > 0 && rr < RR_ESPURIO_FRACCION * m);
  if (espurio)
  {
    if (++espuriosSeguidos >= ESPURIOS_PARA_REINICIAR)
    {
      reiniciarReferenciaRR();
      espuriosSeguidos = 0;
      ultimoLatidoT = t;
      latidoAnteriorDebil = debil;
    }
    return;
  }
  espuriosSeguidos = 0;

  // Un pulso debil es un latido real, pero su instante es impreciso:
  // los dos intervalos que lo tocan se usan para la frecuencia y la
  // referencia, pero NO para el RMSSD (se rompe la continuidad).
  bool impreciso = debil || latidoAnteriorDebil;
  if (impreciso) rrAnteriorValido = false;

  procesarRR(rr, t);

  if (impreciso) rrAnteriorValido = false;

  ultimoLatidoT = t;
  latidoAnteriorDebil = debil;
}

void marcarDiscontinuidad()
{
  // Se perdieron muestras: el siguiente intervalo no es confiable
  ultimoLatidoT = -1;
  rrAnteriorValido = false;
  latidoAnteriorDebil = false;
  ppgEnPico = false;
}

void perderContacto()
{
  reiniciarDetector();
  reiniciarReferenciaRR();
  ultimoLatidoT = -1;
  espuriosSeguidos = 0;
  paresCount = 0; paresSpot = 0; paresEnVentana = 0;
  rmssd = 0;
  calidadCount = 0; calidadSpot = 0; calidadRR = 0;
  bpm = 0; bpmPromedio = 0;
  rrAceptado = false;
  porcentajeRMSSD = 0;
  estresInicializado = false;
}

void procesarMuestraPPG(float ir, uint32_t idx)
{
  double t = (double)idx * DT_MS;

  if (ir < IR_CONTACTO_MIN)
  {
    if (bajoUmbralSeguidos < 65535) bajoUmbralSeguidos++;
    if (hayContacto && bajoUmbralSeguidos >= CONTACTO_DEBOUNCE)
    {
      hayContacto = false;
      sinContactoDesde = t;
      perderContacto();
    }
    return;
  }

  if (!hayContacto)
  {
    hayContacto = true;
    sinContactoDesde = -1;
    reiniciarDetector();
  }
  else if (bajoUmbralSeguidos >= 3)
  {
    marcarDiscontinuidad();            // caida breve: se rompe la continuidad
  }
  bajoUmbralSeguidos = 0;

  double tLatido;
  bool artefacto = false, debil = false;
  if (detectarLatido(ir, idx, tLatido, artefacto, debil)) procesarLatido(tLatido, artefacto, debil);
}

// ---------- Calibracion ----------
void iniciarCalibracionNucleo(double t)
{
  calibrando = true;
  calibrado = false;
  calibN = 0;
  calibEvaluados = 0;
  calibAceptados = 0;
  calibTiempo = 0;
  calibUltimaRev = t;
  estresInicializado = false;
  estadoEstres = CALIBRANDO;
}

// 0 = sigue, 1 = lista, 2 = descartada
int revisarCalibracion(double t)
{
  if (!calibrando) return 0;

  double dt = t - calibUltimaRev;
  calibUltimaRev = t;

  if (hayContacto)
  {
    calibTiempo += dt;                 // el tiempo solo corre con contacto
  }
  else if (sinContactoDesde >= 0 && t - sinContactoDesde > CALIB_SIN_CONTACTO_MAX_MS && calibN > 0)
  {
    calibN = 0; calibEvaluados = 0; calibAceptados = 0; calibTiempo = 0;
  }

  bool completa = (calibN >= CALIB_PARES_NECESARIOS);
  bool agotada = (calibTiempo >= CALIB_TIEMPO_MAX_MS);
  if (!completa && !agotada) return 0;

  calibCalidad = calibEvaluados ? 100.0f * calibAceptados / calibEvaluados : 0;
  calibRMSSD = rmssdRobusto(calibD, calibN);
  calibBajaConfianza = !completa;
  calibrando = false;

  bool ok = calibN >= CALIB_PARES_MINIMOS &&
            calibCalidad >= CALIB_CALIDAD_MIN &&
            calibRMSSD >= RMSSD_BASAL_MIN &&
            calibRMSSD <= RMSSD_BASAL_MAX;

  if (!ok)
  {
    calibrado = false;                 // NO se vuelve a la base anterior:
    rmssdBasal = 0;                    // podria ser de otra persona
    estadoEstres = SIN_DATOS;
    return 2;
  }

  rmssdBasal = calibRMSSD;
  calibrado = true;
  sesionId++;
  estresInicializado = false;
  edaNivel = 0;
  estadoEstres = SIN_DATOS;
  return 1;
}

void invalidarLineaBase()
{
  calibrado = false;
  calibrando = false;
  rmssdBasal = 0;
  estresScore = 0;
  estresRMSSD = 0;
  estresEDA = 0;
  estresInicializado = false;
  porcentajeRMSSD = 0;
  estadoEstres = SIN_DATOS;
}

// true si se detecto que se retiro la pulsera (posible nuevo sujeto)
bool revisarCambioSujeto(double t)
{
  if (hayContacto || sinContactoDesde < 0) return false;
  if (!calibrado && !calibrando) return false;
  if (t - sinContactoDesde < CAMBIO_SUJETO_SIN_CONTACTO_MS) return false;
  invalidarLineaBase();
  return true;
}

bool listoParaCalibrar()
{
  return !calibrado && !calibrando && hayContacto && calidadCount >= 8;
}

// ---------- Estres ----------
EstadoEstres clasificarEstres(float s)
{
  const float h = ESTRES_HISTERESIS;
  EstadoEstres previo = estadoEstres;
  if (s >= UMBRAL_ROJO || (previo == ROJO && s >= UMBRAL_ROJO - h)) return ROJO;
  if (s >= UMBRAL_AMARILLO || ((previo == AMARILLO || previo == ROJO) && s >= UMBRAL_AMARILLO - h)) return AMARILLO;
  return VERDE;
}

void calcularEstres(double t, float edaSuave, bool edaValida, float scrMin, float edaBasal, float scrBasal)
{
  rmssdVentana(t);

  if (calibrando) { estadoEstres = CALIBRANDO; return; }

  bool rmssdValido = rmssd > 0 && paresEnVentana >= RMSSD_MIN_PARES && calidadRR >= CALIDAD_MIN;
  if (!calibrado || !rmssdValido)
  {
    estadoEstres = SIN_DATOS;
    porcentajeRMSSD = 0;
    return;
  }

  porcentajeRMSSD = ((rmssd - rmssdBasal) / rmssdBasal) * 100.0f;
  float sR = limitar01((-porcentajeRMSSD - RMSSD_ZONA_NORMAL) / (RMSSD_CAIDA_MAX - RMSSD_ZONA_NORMAL));

  edaUsada = edaValida && (edaBasal >= EDA_MIN_VALIDO_MV);
  float sE = 0;
  if (edaUsada)
  {
    if (edaNivel == 0) edaNivel = edaSuave;
    edaNivel += 0.1f * (edaSuave - edaNivel);
    cambioEDA = EDA_POLARIDAD * (edaNivel - edaBasal) / edaBasal * 100.0f;
    float sNivel = limitar01(cambioEDA / EDA_SUBIDA_MAX);
    float sSCR = limitar01((scrMin - scrBasal) / SCR_SUBIDA_MAX);
    sE = 0.6f * sNivel + 0.4f * sSCR;
  }
  else
  {
    edaNivel = 0;
    cambioEDA = 0;
  }

  float instantaneo = edaUsada ? (PESO_RMSSD * sR + PESO_EDA * sE) * 100.0f : sR * 100.0f;
  estresRMSSD = sR * 100.0f;
  estresEDA = sE * 100.0f;

  if (!estresInicializado) { estresScore = instantaneo; estresInicializado = true; }
  else estresScore += ESTRES_ALFA * (instantaneo - estresScore);

  estadoEstres = clasificarEstres(estresScore);
}
// ========================= NUCLEO_FIN ================================

// ---------------- Lectura del sensor ----------------
uint32_t muestraIdx = 0;
uint32_t ultimoIR = 0;
unsigned long ultimaLecturaPPG = 0;

// Lee TODAS las muestras del FIFO (antes se leia solo la ultima con
// getIR() y las demas se perdian, junto con latidos).
// La libreria guarda solo unas pocas muestras, por eso se llama varias
// veces en cada vuelta del loop.
void leerPPG()
{
  unsigned long ahora = millis();
  unsigned long hueco = (ultimaLecturaPPG == 0) ? 0 : ahora - ultimaLecturaPPG;
  ultimaLecturaPPG = ahora;

  uint16_t leidas = 0;
  particleSensor.check();
  while (particleSensor.available())
  {
    uint32_t ir = particleSensor.getFIFOIR();
    particleSensor.nextSample();
    ultimoIR = ir;
    procesarMuestraPPG((float)ir, muestraIdx);
    muestraIdx++;
    leidas++;
    if (DEBUG_IR) Serial.println(ir);
  }

  // Loop bloqueado mas de ~35 ms: pudieron perderse muestras
  if (hueco > 35)
  {
    uint32_t esperadas = hueco / (uint32_t)DT_MS;
    if (esperadas > (uint32_t)leidas + 2)
    {
      muestraIdx += esperadas - leidas;   // mantener la escala de tiempo
      marcarDiscontinuidad();
    }
  }
}

// ---------------- Linea base y comandos ----------------
// false (recomendado con varios sujetos): cada sesion se calibra de nuevo.
// true: recuerda la ultima base en la flash (solo si es SIEMPRE la misma persona).
const bool RECORDAR_LINEA_BASE = false;
float edaBasal = 0;
float scrBasal = 0;
unsigned long calibEDAmuestras = 0;
double calibSumaEDA = 0;

void cargarLineaBase()
{
  if (!RECORDAR_LINEA_BASE)
  {
    Serial.println("Linea base por sujeto: se calibrara al detectar pulso.");
    return;
  }

  prefs.begin("estres", false);
  rmssdBasal = prefs.getFloat("rmssd", 0);
  edaBasal = prefs.getFloat("eda", 0);
  scrBasal = prefs.getFloat("scr", 0);
  prefs.end();

  calibrado = (rmssdBasal >= RMSSD_BASAL_MIN && rmssdBasal <= RMSSD_BASAL_MAX);

  if (calibrado)
  {
    Serial.printf("Linea base cargada. RMSSD basal: %.1f ms | EDA basal: %.1f mV | SCR basal: %.1f\n",
                  rmssdBasal, edaBasal, scrBasal);
  }
  else
  {
    rmssdBasal = 0;
    Serial.println("Sin linea base guardada: se calibrara al detectar pulso.");
  }
}

void iniciarCalibracion()
{
  iniciarCalibracionNucleo((double)muestraIdx * DT_MS);
  calibEDAmuestras = 0;
  calibSumaEDA = 0;
  Serial.printf(">>> CALIBRACION: quieto y respirando normal. Se necesitan %u pares de latidos validos.\n",
                CALIB_PARES_NECESARIOS);
  Serial.println(">>> Los latidos perdidos se detectan y se descartan solos.");
}

void borrarLineaBase()
{
  prefs.begin("estres", false);
  prefs.clear();
  prefs.end();
  invalidarLineaBase();
  edaBasal = 0; scrBasal = 0;
  Serial.println(">>> Linea base borrada. Se recalibrara al detectar pulso.");
}

// Nuevo sujeto sin esperar 30 s: invalida la base y calibra al haber pulso
void nuevoSujeto()
{
  invalidarLineaBase();
  edaBasal = 0; scrBasal = 0;
  Serial.println(">>> NUEVO SUJETO: se calibrara en cuanto haya pulso estable.");
}

void procesarComando(String cmd)
{
  cmd.trim();
  cmd.toUpperCase();
  if (cmd == "CALIBRAR") iniciarCalibracion();       // recalibrar ahora (mismo sujeto)
  else if (cmd == "NUEVO") nuevoSujeto();            // cambio de sujeto
  else if (cmd == "BORRAR") borrarLineaBase();       // borrar tambien la flash
}

// ---------------- Variables EDA ----------------
const unsigned long EDA_INTERVALO = 50;     // 20 Hz
const byte EDA_OVERSAMPLE = 16;
const float EDA_DIVISOR = 1.6667;           // (10k + 15k) / 15k
const float EDA_ALFA_SUAVE = 0.30;
const float EDA_ALFA_TONICO = 0.005;
const float EDA_UMBRAL_SCR = 8.0;           // mV, AJUSTAR
const unsigned long EDA_REFRACTARIO = 1000;
const unsigned long EDA_CALENTAMIENTO = 15000;

unsigned long ultimoEDA = 0, inicioEDA = 0;
bool edaInicializado = false;
float edaRaw = 0, edaSuave = 0, edaTonico = 0, edaFasico = 0;
bool edaEnPico = false;
unsigned long ultimoSCR = 0;
const byte SCR_BUFFER = 20;
unsigned long scrTiempos[SCR_BUFFER];
byte scrSpot = 0, scrValidos = 0;
float scrPorMinuto = 0;

// Variables envio por wifi
// >>> CONFIGURAR antes de cargar (ver firmware/README.md) <<<
// ssid / password: red WiFi de 2,4 GHz a la que se conecta la pulsera.
// serverIP: IP del computador donde corre la app (la muestra "npm run dev" al iniciar).
const char* ssid = "NOMBRE_DE_LA_RED";
const char* password = "CONTRASENA_DE_LA_RED";
const char* serverIP = "192.168.1.100";
const int serverPort = 5000;
WiFiClient cliente;
unsigned long ultimoEnvio = 0;
const unsigned long INTERVALO_ENVIO = 1000;  // 1 segundo
unsigned long ultimoEstres = 0;
unsigned long ultimoLog = 0;

// =====================================================================
// SETUP
// =====================================================================
void setup()
{
  Serial.begin(115200);
  delay(2000);

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(400000);   // I2C rapido: vaciar el FIFO toma menos tiempo

  bool conectado = false;
  for (int intento = 0; intento < 10; intento++)
  {
    if (particleSensor.begin(Wire, I2C_SPEED_FAST)) { conectado = true; break; }
    delay(500);
  }

  if (!conectado)
  {
    Serial.println("No fue posible conectar con MAX30102.");
    while (true) delay(1000);
  }

  // 400 Hz con promedio de 4 = 100 muestras/s (DT_MS = 10)
  particleSensor.setup(LED_BRILLO, 4, 2, 400, 411, 4096);
  Serial.println("MAX30102 listo.");

  cargarLineaBase();

  analogReadResolution(12);
  analogSetPinAttenuation(EDA_PIN, ADC_11db);
  pinMode(EDA_PIN, INPUT);

  WiFi.begin(ssid, password);
  Serial.print("Conectando WiFi");
  while (WiFi.status() != WL_CONNECTED)
  {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("WiFi conectado. IP ESP32: ");
  Serial.println(WiFi.localIP());

  particleSensor.clearFIFO();
  ultimaLecturaPPG = millis();
}

// =====================================================================
// LOOP: leerPPG() entre cada tarea para no perder muestras
// =====================================================================
void loop()
{
  leerPPG();

  if (Serial.available()) procesarComando(Serial.readStringUntil('\n'));

  medirEDA();
  leerPPG();

  actualizarEstres();
  leerPPG();

  recibirComandosWiFi();

  if (millis() - ultimoEnvio >= INTERVALO_ENVIO)
  {
    ultimoEnvio = millis();
    enviarDatosWiFi();
    leerPPG();
  }

  imprimirResumen();
}

// =====================================================================
// ESTRES (cada 1 s)
// =====================================================================
const char* nombreEstado()
{
  switch (estadoEstres)
  {
    case VERDE: return "VERDE";
    case AMARILLO: return "AMARILLO";
    case ROJO: return "ROJO";
    case CALIBRANDO: return "CALIBRANDO";
    default: return "SIN_DATOS";
  }
}

void actualizarEstres()
{
  if (millis() - ultimoEstres < 1000) return;
  ultimoEstres = millis();

  double t = (double)muestraIdx * DT_MS;

  bool edaValida = edaInicializado &&
                   (millis() - inicioEDA > EDA_CALENTAMIENTO) &&
                   (edaSuave >= EDA_MIN_VALIDO_MV);

  if (revisarCambioSujeto(t))
  {
    edaBasal = 0; scrBasal = 0;
    Serial.println(">>> Pulsera retirada > 30 s: linea base descartada. Se calibrara al proximo sujeto.");
  }

  if (listoParaCalibrar()) iniciarCalibracion();

  if (calibrando && edaValida && hayContacto)
  {
    calibSumaEDA += edaSuave;
    calibEDAmuestras++;
  }

  int r = revisarCalibracion(t);

  if (r == 1)
  {
    edaBasal = (calibEDAmuestras >= 30) ? (calibSumaEDA / calibEDAmuestras) : 0;
    scrBasal = (edaBasal >= EDA_MIN_VALIDO_MV) ? scrPorMinuto : 0;

    if (RECORDAR_LINEA_BASE)
    {
      prefs.begin("estres", false);
      prefs.putFloat("rmssd", rmssdBasal);
      prefs.putFloat("eda", edaBasal);
      prefs.putFloat("scr", scrBasal);
      prefs.end();
    }

    Serial.printf(">>> CALIBRACION LISTA (sesion %u). RMSSD basal: %.1f ms (%u pares, calidad %.0f%%) | EDA basal: %.1f mV\n",
                  sesionId, rmssdBasal, calibN, calibCalidad, edaBasal);
    if (calibBajaConfianza) Serial.println(">>> Aviso: pocos datos, confianza baja. Conviene repetir (CALIBRAR).");
  }
  else if (r == 2)
  {
    Serial.printf(">>> CALIBRACION DESCARTADA: %u pares, calidad %.0f%%, RMSSD %.1f ms\n",
                  calibN, calibCalidad, calibRMSSD);
    edaBasal = 0; scrBasal = 0;
    if (calibN < CALIB_PARES_MINIMOS || calibCalidad < CALIB_CALIDAD_MIN)
      Serial.println(">>> Senal insuficiente: ajusta la pulsera (firme, sin luz) y no muevas la mano.");
    else
      Serial.println(">>> RMSSD fuera de rango creible: probable ruido o mala colocacion.");
    Serial.println(">>> Se reintentara automaticamente.");
  }

  if (calibrando)
  {
    Serial.printf("CALIBRANDO pares %u/%u | calidad %.0f%% | %.0f s\n",
                  calibN, CALIB_PARES_NECESARIOS, calidadRR, calibTiempo / 1000.0);
  }

  calcularEstres(t, edaSuave, edaValida, scrPorMinuto, edaBasal, scrBasal);
}

void imprimirResumen()
{
  if (DEBUG_IR || DEBUG_EDA) return;
  if (millis() - ultimoLog < 1000) return;
  ultimoLog = millis();

  Serial.printf("IR:%lu,Contacto:%d,BPM:%.1f,RMSSD:%.1f,Pares:%u,Calidad:%.0f%%,Perdidos:%lu,Estres:%.1f,Estado:%s\n",
                (unsigned long)ultimoIR, hayContacto ? 1 : 0, bpmPromedio, rmssd, paresEnVentana,
                calidadRR, (unsigned long)latidosPerdidos, estresScore, nombreEstado());
}

// =====================================================================
// EDA
// =====================================================================
void medirEDA()
{
  unsigned long ahora = millis();
  if (ahora - ultimoEDA < EDA_INTERVALO) return;
  ultimoEDA = ahora;

  uint32_t suma = 0;
  for (byte i = 0; i < EDA_OVERSAMPLE; i++) suma += analogReadMilliVolts(EDA_PIN);
  edaRaw = (suma / (float)EDA_OVERSAMPLE) * EDA_DIVISOR;

  if (!edaInicializado)
  {
    edaSuave = edaRaw;
    edaTonico = edaRaw;
    edaFasico = 0;
    inicioEDA = ahora;
    edaInicializado = true;
    return;
  }

  edaSuave += EDA_ALFA_SUAVE * (edaRaw - edaSuave);
  edaTonico += EDA_ALFA_TONICO * (edaSuave - edaTonico);
  edaFasico = EDA_POLARIDAD * (edaSuave - edaTonico);

  if (DEBUG_EDA)
  {
    Serial.printf("EDA_RAW:%.1f,EDA_SUAVE:%.1f,EDA_TONICO:%.1f,EDA_FASICO:%.2f\n",
                  edaRaw, edaSuave, edaTonico, edaFasico);
  }

  if (ahora - inicioEDA < EDA_CALENTAMIENTO) return;

  if (!edaEnPico && edaFasico > EDA_UMBRAL_SCR && (ahora - ultimoSCR) > EDA_REFRACTARIO)
  {
    edaEnPico = true;
    ultimoSCR = ahora;
    scrTiempos[scrSpot] = ahora;
    scrSpot = (scrSpot + 1) % SCR_BUFFER;
    if (scrValidos < SCR_BUFFER) scrValidos++;
  }
  else if (edaEnPico && edaFasico < EDA_UMBRAL_SCR * 0.5)
  {
    edaEnPico = false;
  }

  byte cuenta = 0;
  for (byte i = 0; i < scrValidos; i++)
  {
    if (ahora - scrTiempos[i] <= 60000UL) cuenta++;
  }
  scrPorMinuto = cuenta;
}

// =====================================================================
// WIFI
// =====================================================================
void enviarDatosWiFi()
{
  char buf[400];
  snprintf(buf, sizeof(buf),
           "BPM:%.2f,RMSSD:%.2f,RMSSD_BASAL:%.2f,CAMBIO:%.2f,ESTADO:%s,"
           "EDA:%.2f,EDA_TONICO:%.2f,EDA_FASICO:%.2f,SCR_MIN:%.0f,"
           "ESTRES:%.1f,ESTRES_RMSSD:%.1f,ESTRES_EDA:%.1f,EDA_BASAL:%.2f,SCR_BASAL:%.2f,EDA_USADA:%d,"
           "CALIDAD:%.0f,PARES:%u,PERDIDOS:%lu,CALIB_PARES:%u,SESION:%u\n",
           bpmPromedio, rmssd, rmssdBasal, porcentajeRMSSD, nombreEstado(),
           edaSuave, edaTonico, edaFasico, scrPorMinuto,
           estresScore, estresRMSSD, estresEDA, edaBasal, scrBasal, edaUsada ? 1 : 0,
           calidadRR, paresEnVentana, (unsigned long)latidosPerdidos, calibN, sesionId);

  if (DEBUG_WIFI)
  {
    Serial.print("TX WIFI -> ");
    Serial.print(buf);
  }

  if (WiFi.status() != WL_CONNECTED) return;

  if (!cliente.connected())
  {
    static unsigned long ultimoIntento = 0;
    if (ultimoIntento != 0 && millis() - ultimoIntento < 5000) return;
    ultimoIntento = millis();

    if (!cliente.connect(serverIP, serverPort, 250))   // timeout corto: no frenar el PPG
    {
      Serial.println("Envio TCP: SIN CONEXION");
      return;
    }
    cliente.setNoDelay(true);
    cliente.setTimeout(20);
    Serial.println("Aplicacion conectada.");
  }

  cliente.write((const uint8_t*)buf, strlen(buf));
}

void recibirComandosWiFi()
{
  if (cliente.connected() && cliente.available())
  {
    String comando = cliente.readStringUntil('\n');
    Serial.print("Comando WiFi: ");
    Serial.println(comando);
    procesarComando(comando);
  }
}
