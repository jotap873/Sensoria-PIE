# Software: aplicación web Sensoria PIE

Aplicación para el docente. Recibe los datos de la pulsera, muestra un semáforo por
estudiante, avisa en pantalla (sin sonido) cuando alguien pasa a amarillo o rojo, y guarda
el historial fisiológico y de alertas de cada estudiante.

Arquitectura completa: [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Contenido

```
server/                API (Node.js + Express) y base de datos SQLite
  src/tcp.js           Receptor de la pulsera (TCP, puerto 5000)
  src/routes/          Endpoints: login, salas, estudiantes, lecturas, pulseras, alertas
  src/seed.js          Datos de demostración (ficticios)
  scripts/simular-pulsera.js   Simulador de la pulsera (mismo protocolo que el ESP32)
  test/                Tests automáticos de la API y del receptor
web/                   Interfaz (React + Vite)
  src/pages/           Login, salas, sala, ficha del estudiante, ayuda
  src/components/      Semáforo, tarjeta de pulsera, gráficos, avisos de alerta, importación CSV
  public/ejemplo_mediciones.csv   Archivo de ejemplo para importar
  test/                Tests del lector de archivos CSV
herramientas/enviar_a_app.py      Enviar a la app datos procesados en Python (opcional)
docs/                  Arquitectura, formato de datos y prompt para replicar la app
```

## Dependencias

| Herramienta | Versión probada |
|---|---|
| Node.js | 22.13 o superior (probado con 22.23 en Linux y con la versión LTS de nodejs.org en Windows 11) |
| npm | 10 o superior |
| Navegador | Chrome o Edge (recomendado) |

Librerías (se instalan solas con `npm install`, versiones exactas en `package-lock.json`):
Express 5.2, cookie-parser 1.4, React 19.3, React Router 7.18, Vite 8.4,
@vitejs/plugin-react 6.1, concurrently 10.1. La base de datos usa `node:sqlite`, que
viene incluido en Node.js: **no hace falta instalar Python ni compiladores**.

## Instalación y ejecución (Windows)

1. Instalar **Node.js LTS** desde https://nodejs.org (opciones por defecto). Al instalar se
   puede **desmarcar** "Automatically install the necessary tools": no se necesitan.
2. Abrir la carpeta `software/`, hacer clic en la barra de dirección, escribir `cmd` y
   presionar Enter.
3. Ejecutar, uno por uno:
   ```
   npm install
   npm run seed
   npm run dev
   ```
   - `npm install` descarga las dependencias (solo la primera vez).
   - `npm run seed` crea datos de demostración ficticios (solo la primera vez).
   - `npm run dev` enciende la app. Debe mostrar:
     ```
     Pulsera del equipo: esperando conexiones en el puerto 5000
     API escuchando en http://localhost:3001
     IP de este computador (para serverIP en el ESP32): 192.168.x.x
     ```
4. Si aparece el aviso del **Firewall de Windows**, permitir el acceso en **Redes privadas**.
   Si la red WiFi está marcada como "Pública" en Windows, cambiarla a **Privada**
   (Configuración → Red e Internet → Wi-Fi → la red → Tipo de perfil de red).
5. Abrir **http://localhost:5173** en Chrome. Usuario `docente`, contraseña `demo1234`.
6. Para apagar: **Ctrl + C** en la ventana negra.

En macOS o Linux los comandos son los mismos, desde una terminal en la carpeta `software/`.

### Versión de producción (opcional)

```
npm run build
npm start
```
La app queda en http://localhost:3001 (un solo servidor entrega la API y la interfaz).

## Conectar la pulsera

1. Cargar el firmware con `serverIP` = IP de este computador (ver `../firmware/README.md`).
2. Si estaba abierto un receptor en Python (Spyder) en el puerto 5000, cerrarlo.
3. En la app: **3° Básico A → un estudiante → Pulsera → Conectar pulsera WiFi**. La pulsera
   aparece como "Pulsera en 192.168.x.x"; presionar **Asignar**.
4. La pulsera calibra sola (barra de progreso). Luego se ven en vivo el semáforo, HR, RMSSD,
   EDA y los gráficos.

Otras formas de cargar datos (opcionales): **Bluetooth** desde Chrome/Edge, **token HTTP**
desde Python (`herramientas/enviar_a_app.py`) e **importar un archivo CSV**
([formato](docs/FORMATO_DATOS.md)).

## Probar sin pulsera

Con la app encendida, en otra ventana `cmd` en `software/`:

```
npm run simular                 # calibra ~20 s y queda en VERDE
npm run simular -- --estres     # después de calibrar sube a AMARILLO y luego a ROJO
```

El simulador envía exactamente el mismo mensaje que el firmware.

## Tests

```
npm test
```

21 tests: login y sesiones, aislamiento entre docentes, salas y estudiantes, importación
de archivos, baseline, envío con token, Bluetooth, migración de la base de datos, receptor
de la pulsera (con el mismo formato que el ESP32: detección, asignación, calibración,
alertas amarillas/rojas, comandos) y lector de CSV. Resultados en
`../pruebas/resultados/resultados_tests_software.txt`.

## Datos y privacidad

- La base de datos se crea en `server/data/sensoria.db` y **no se sube** al repositorio
  (`.gitignore`). Contiene datos de salud de menores: no compartirla.
- Contraseñas con scrypt; sesiones con token aleatorio (solo se guarda su hash).
- Cada docente solo ve sus salas.
- Los datos de demostración (`npm run seed`) son ficticios.
