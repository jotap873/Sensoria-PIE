import { openDb } from './db.js';
import { createApp } from './app.js';
import { serverInfo } from './routes/devices.js';
import { createTcpHub, DEFAULT_TCP_PORT } from './tcp.js';

const PORT = Number(process.env.PORT) || 3001;
const TCP_PORT = Number(process.env.TCP_PORT) || DEFAULT_TCP_PORT;
const db = openDb();

// Receptor de la pulsera del equipo (el ESP32 se conecta a serverIP:serverPort).
const tcpHub = createTcpHub(db, { port: TCP_PORT });
let tcpPort = null;
try {
  tcpPort = await tcpHub.start();
  console.log(`Pulsera del equipo: esperando conexiones en el puerto ${tcpPort}`);
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.log(`\n*** El puerto ${TCP_PORT} está ocupado por otro programa (¿el receptor de Spyder?).`);
    console.log('*** Ciérralo y vuelve a iniciar la app para recibir los datos de la pulsera.\n');
  } else {
    console.log(`No se pudo abrir el puerto ${TCP_PORT} para la pulsera: ${err.message}`);
  }
}

createApp(db, { port: PORT, tcpHub, tcpPort }).listen(PORT, () => {
  console.log(`API escuchando en http://localhost:${PORT}`);
  const { addresses } = serverInfo(PORT);
  if (addresses.length) console.log(`IP de este computador (para serverIP en el ESP32): ${addresses.join('  o  ')}`);
});
