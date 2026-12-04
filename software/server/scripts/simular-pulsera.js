// Simula la pulsera del equipo (sketch_PPG_v2.ino): se conecta al puerto TCP de la app
// y envía una línea por segundo con el mismo formato que el ESP32.
//
//   npm run simular                  -> calibra ~20 s y luego queda en VERDE
//   npm run simular -- --estres      -> después de calibrar sube a AMARILLO y luego a ROJO
//   npm run simular -- --id pulsera-02 --host 192.168.1.20 --port 5000
//
// Responde a los comandos de la app: CALIBRAR y NUEVO.

import net from 'node:net';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const HOST = opt('--host', '127.0.0.1');
const PORT = Number(opt('--port', 5000));
const ID = opt('--id', null);
const STRESS = args.includes('--estres');

const CALIB_PARES_NECESARIOS = 60;
let calibPares = 0;
let sesion = 0;
let rmssdBasal = 0;
let edaBasal = 0;
let segundosCalibrado = 0;
let estresScore = 0;
let previo = 'SIN_DATOS';

const ruido = (a) => (Math.random() - 0.5) * a;

function reiniciarCalibracion() {
  calibPares = 0;
  rmssdBasal = 0;
  edaBasal = 0;
  segundosCalibrado = 0;
  estresScore = 0;
}

function siguienteLinea() {
  let estado;
  // Activación simulada: en modo estrés sube de a poco desde los 15 s tras calibrar
  const act = STRESS && rmssdBasal ? Math.min(1, Math.max(0, (segundosCalibrado - 15) / 60)) : 0;
  const bpm = 82 + 35 * act + ruido(3);
  const rmssd = 46 * (1 - 0.6 * act) + ruido(4);
  const eda = 800 * (1 + 0.5 * act) + ruido(10);

  if (!rmssdBasal) {
    calibPares = Math.min(CALIB_PARES_NECESARIOS, calibPares + 3); // ~20 s (la real tarda ~1 min con 60 pares)
    estado = 'CALIBRANDO';
    if (calibPares >= CALIB_PARES_NECESARIOS) {
      rmssdBasal = 46 + ruido(2);
      edaBasal = 800 + ruido(5);
      sesion++;
      estado = 'VERDE';
      console.log(`>>> CALIBRACION LISTA (sesion ${sesion}). RMSSD basal ${rmssdBasal.toFixed(1)} ms`);
    }
  } else {
    segundosCalibrado++;
    const caida = Math.max(0, ((rmssdBasal - rmssd) / rmssdBasal) * 100);
    const sR = Math.min(1, Math.max(0, (caida - 15) / 35));
    const sE = Math.min(1, Math.max(0, ((eda - edaBasal) / edaBasal) * 100 / 40));
    estresScore += 0.15 * ((0.5 * sR + 0.5 * sE) * 100 - estresScore);
    if (estresScore >= 65 || (previo === 'ROJO' && estresScore >= 60)) estado = 'ROJO';
    else if (estresScore >= 35 || (['AMARILLO', 'ROJO'].includes(previo) && estresScore >= 30)) estado = 'AMARILLO';
    else estado = 'VERDE';
  }
  previo = estado;
  const cambio = rmssdBasal ? ((rmssd - rmssdBasal) / rmssdBasal) * 100 : 0;
  const f2 = (v) => v.toFixed(2);
  return `${ID ? `ID:${ID},` : ''}BPM:${f2(bpm)},RMSSD:${f2(rmssd)},RMSSD_BASAL:${f2(rmssdBasal)},CAMBIO:${f2(cambio)},ESTADO:${estado},`
    + `EDA:${f2(eda)},EDA_TONICO:${f2(eda)},EDA_FASICO:0.00,SCR_MIN:0,ESTRES:${estresScore.toFixed(1)},`
    + `ESTRES_RMSSD:0.0,ESTRES_EDA:0.0,EDA_BASAL:${f2(edaBasal)},SCR_BASAL:0.00,EDA_USADA:1,`
    + `CALIDAD:${Math.round(92 + ruido(6))},PARES:40,PERDIDOS:0,CALIB_PARES:${calibPares},SESION:${sesion}\n`;
}

function conectar() {
  const socket = net.connect(PORT, HOST);
  let timer;
  socket.setEncoding('utf8');
  socket.on('connect', () => {
    console.log(`Conectada a ${HOST}:${PORT}${ID ? ` como ${ID}` : ''} (${STRESS ? 'modo estrés' : 'reposo'}). Ctrl+C para detener.`);
    timer = setInterval(() => {
      const linea = siguienteLinea();
      socket.write(linea);
      const f = Object.fromEntries(linea.trim().split(',').map((p) => p.split(':')));
      console.log(`${f.ESTADO.padEnd(10)} BPM ${f.BPM}  RMSSD ${f.RMSSD}  EDA ${f.EDA}  estrés ${f.ESTRES}`);
    }, 1000);
  });
  socket.on('data', (d) => {
    for (const cmd of d.split('\n').map((c) => c.trim().toUpperCase()).filter(Boolean)) {
      console.log(`Comando recibido: ${cmd}`);
      if (cmd === 'CALIBRAR' || cmd === 'NUEVO') reiniciarCalibracion();
    }
  });
  socket.on('error', (err) => console.log(`Sin conexión con la app (${err.code}). ¿Está abierta con npm run dev?`));
  socket.on('close', () => {
    clearInterval(timer);
    setTimeout(conectar, 5000); // igual que el ESP32: reintenta cada 5 s
  });
}

conectar();
