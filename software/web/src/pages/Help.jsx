import Semaforo from '../components/Semaforo.jsx';

// Versión inicial; el tutorial completo con pasos visuales es el módulo 7.
export default function Help() {
  return (
    <>
      <h1>Ayuda</h1>
      <section className="card">
        <h2>¿Qué significa cada color?</h2>
        <ul className="list">
          <li><Semaforo status="green" /> Valores dentro de su rango habitual. No se requiere acción.</li>
          <li><Semaforo status="yellow" /> Activación sostenida sobre su baseline. Acercarse con discreción y ofrecer estrategias de regulación.</li>
          <li><Semaforo status="red" /> Activación intensa y sostenida: posible crisis inminente. Intervenir según su plan individual.</li>
          <li><Semaforo status="offline" /> La pulsera no está conectada o no envía datos.</li>
        </ul>
      </section>

      <section className="card">
        <h2>Conectar una pulsera</h2>
        <p>Entra a la ficha del estudiante. En la tarjeta <strong>Pulsera</strong> elige una de estas opciones:</p>
        <h3>Pulsera WiFi del equipo</h3>
        <ol>
          <li>Abre la app en el computador (<code>npm run dev</code>) y enciende la pulsera.</li>
          <li>Presiona <strong>Conectar pulsera WiFi</strong>. La pulsera aparece en la lista: presiona <strong>Asignar</strong>.</li>
          <li>La pulsera calibra sola (1 a 2 minutos en reposo) y luego muestra el estado del semáforo.</li>
        </ol>
        <p className="muted small">Si no aparece: revisa que en el código del ESP32 <code>serverIP</code> sea la IP de este computador, que estén en la misma red WiFi y que el Firewall de Windows permita Node.js.</p>
        <h3>Por Bluetooth</h3>
        <ol>
          <li>Enciende una pulsera con el programa <code>firmware/alternativa_bluetooth/sensoria_ble</code>.</li>
          <li>Presiona <strong>Conectar por Bluetooth</strong> y elige la pulsera (su nombre empieza con “Sensoria”).</li>
        </ol>
        <p className="muted small">Funciona en Chrome o Edge, en computador o Android. Si cierras o recargas la pestaña, se desconecta.</p>
        <h3>Con un archivo</h3>
        <p>Si la medición se hizo sin conexión, guarda lo que imprime el ESP32 en un archivo .csv e impórtalo en <strong>Datos fisiológicos → Importar archivo</strong>.</p>
      </section>

      <section className="card">
        <h2>Cuando aparece una alerta</h2>
        <p>Arriba de la pantalla aparece un aviso silencioso con el estudiante y su sala (en modo discreto, solo iniciales). La alerta queda en el historial de su ficha: ahí puedes anotar si se <strong>intervino a tiempo</strong>, si <strong>escaló a crisis</strong> o si <strong>se resolvió solo</strong>.</p>
      </section>

      <section className="card">
        <h2>Calibrar (baseline)</h2>
        <p>La pulsera del equipo <strong>calibra sola</strong> cuando detecta pulso estable: el estudiante debe estar quieto 1 a 2 minutos. Para repetirla, usa <strong>Calibrar de nuevo</strong>; si la pulsera pasa a otro estudiante, usa <strong>Se la puso otro estudiante</strong>.</p>
        <p>Con datos importados: en los gráficos de la ficha ajusta <strong>Desde/Hasta</strong> al tramo en reposo (10–15 min) y presiona <strong>Usar este tramo como baseline</strong>.</p>
      </section>
    </>
  );
}
