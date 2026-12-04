# Manual de usuario y operación: Sensoria PIE

Para docentes y educadores diferenciales. Las imágenes están en `../media/capturas_app/`.

## ⚠️ Precauciones de seguridad (leer antes de usar)

**Uso del dispositivo**
- Este es un **prototipo académico**. **No es un dispositivo médico certificado**, no hace
  diagnósticos y no reemplaza el criterio del equipo PIE ni el plan de apoyo de cada estudiante.
- Una alerta es una **señal de apoyo**: siempre se confirma observando al estudiante.
  La ausencia de alerta tampoco garantiza que el estudiante esté bien.
- Úsenlo solo con el **consentimiento informado de los apoderados**, el asentimiento del
  estudiante y la autorización del establecimiento.

**Seguridad eléctrica**
- El prototipo actual se alimenta con una **fuente de poder de laboratorio de 5 V** y está
  armado en protoboard. **No es apto para usarlo con estudiantes en la sala de clases.**
  Úsenlo solo en pruebas de laboratorio con integrantes adultos del equipo, supervisadas y
  por poco tiempo.
- Una fuente conectada a la red eléctrica (y un computador enchufado por USB) **no aísla a la
  persona** de la red. Usen una fuente en buen estado, con conexión a tierra, y **nunca toquen
  los electrodos ni el circuito con las manos mojadas**. Desconecten todo ante cualquier olor,
  calor o chispa.
- Para usarlo con estudiantes se necesita la versión con **batería** propuesta en el informe
  (sin conexión a la red mientras se usa), cumpliendo IEC 60601-1 y 60601-1-11.
- No mojar el circuito. No usar durante actividades con agua.

**Piel y comodidad**
- Revisar la piel bajo los electrodos al inicio y al final de cada uso. Si hay
  **enrojecimiento, picazón o molestia, retirar la pulsera** y no volver a usarla en esa
  persona hasta consultar.
- Los electrodos **3M Red Dot 2228** son **desechables y de un solo uso**: usar tres nuevos en
  cada medición. No usarlos sobre piel lastimada ni en personas con alergia al adhesivo o al gel.
- Ajustar firme pero sin apretar: debe caber un dedo bajo la correa.
- Limpiar el sensor y la correa con un paño con alcohol isopropílico al 70 % entre usos.
- Respetar si el estudiante no quiere usarla (hipersensibilidad táctil).

**Privacidad**
- La app guarda datos de salud de menores. Usen un usuario por docente, cierren sesión en
  computadores compartidos y usen el **modo discreto** cuando otros puedan ver la pantalla.
- La pantalla del docente no debe quedar a la vista del curso.

## 1. Encender la app

1. En el computador, abrir la carpeta `software/`, escribir `cmd` en la barra de dirección
   y presionar Enter.
2. Escribir `npm run dev` y esperar el mensaje "esperando conexiones en el puerto 5000".
3. Abrir Chrome en **http://localhost:5173** e iniciar sesión.
   - Datos de demostración: usuario `docente`, contraseña `demo1234`.
4. **No cerrar** la ventana negra mientras se usa la app. Para apagar: **Ctrl + C**.

La instalación inicial está en `../software/README.md`.

## 2. Salas y estudiantes

- **Mis salas:** se ven las salas PIE del docente. **+ Nueva sala** para crear una.
- **Sala:** lista de clase con el semáforo de cada estudiante. Se actualiza sola cada 5 s.
  Arriba, en **"Requieren atención"**, aparecen quienes están en amarillo o rojo.
- **+ Estudiante:** agregar nombre, apellido, fecha de nacimiento, curso, diagnóstico
  (opcional) y observaciones (estrategias que le ayudan, gatillantes conocidos).
- **Modo discreto** (arriba): muestra solo las iniciales.

## 3. Poner y conectar la pulsera

1. Encender la fuente de poder de 5 V. La pulsera se conecta sola a la red WiFi, que debe
   ser la misma del computador.
2. Pegar tres electrodos 3M Red Dot nuevos en la cara interna de la muñeca y el antebrazo y
   conectarles el cable de 3 broches del módulo de EDA. Ajustar la correa del reloj con el sensor
   PPG tocando la piel.
3. En la app, entrar a la ficha del estudiante → tarjeta **Pulsera** →
   **Conectar pulsera WiFi**.
4. La pulsera aparece como "Pulsera en 192.168.x.x". Presionar **Asignar a [nombre]**.

## 4. Calibración

La pulsera **calibra sola** al detectar pulso estable. Una barra muestra el avance en
latidos válidos.
- Durante la calibración, el estudiante debe estar **sentado, quieto y respirando normal**,
  con el brazo apoyado. Con buena señal tarda **unos 2 minutos**.
- Si la **calidad de señal** es baja (menos de 40 %), ajustar la pulsera, quedarse quieto y
  tapar la luz directa. Con una calidad bajo 25 % la calibración no se completa.
- **Calibrar de nuevo:** repite la calibración del mismo estudiante.
- **Se la puso otro estudiante:** borra la línea base y calibra a la nueva persona.
  La app lo hace sola si se asigna la pulsera a otro estudiante.

## 5. El semáforo y qué hacer

| Estado | Significado | Acción recomendada |
|---|---|---|
| ● **Tranquilo** (verde) | Valores dentro de su rango habitual | Ninguna |
| ▲ **Atención** (amarillo) | Activación sostenida: baja la variabilidad cardíaca y/o sube la EDA respecto a su base | Acercarse con discreción; ofrecer una pausa sensorial o la estrategia de regulación de su plan |
| ■ **Intervenir** (rojo) | Activación intensa y sostenida: posible crisis inminente | Intervenir según su plan individual (rincón de calma, salida acompañada, reducir estímulos) |
| ◐ **Calibrando** | La pulsera está midiendo la línea base | Esperar con el estudiante tranquilo |
| ◌ **Sin lectura estable** | Hay conexión, pero no un pulso confiable | Ajustar la pulsera |
| ○ **Sin pulsera** | Sin pulsera o sin datos recientes | Revisar la alimentación y la conexión |

## 6. Avisos de alerta

- Cuando un estudiante pasa a amarillo o rojo, aparece un **aviso arriba de la pantalla**,
  en cualquier página, **sin sonido**. La pestaña del navegador muestra el número de alertas.
- **Ver** abre la ficha. **Ocultar** quita el aviso; si la alerta sube a rojo, vuelve a aparecer.
- Cada alerta queda en el **Historial de alertas** de la ficha, con hora de inicio y duración.
  Después de atenderla, registrar el resultado: **Intervención a tiempo**, **Escaló a crisis**
  o **Se resolvió solo**.

## 7. Ficha y gráficos

- **Pulsera:** valores en vivo (HR, RMSSD, EDA), calidad de señal, nivel de estrés (0–100) y
  línea base.
- **Baseline:** los valores en reposo con los que se compara al estudiante.
- **Datos fisiológicos:** gráficos de HR, RMSSD y EDA por día y tramo horario. La línea
  punteada es el baseline. Al pasar el mouse se ve el valor exacto.
  - Una **HR que sube** y un **RMSSD que baja** respecto a la línea punteada indican activación.
  - Una **EDA que sube** indica más sudoración por activación simpática.
- **Importar archivo:** permite cargar mediciones guardadas en un archivo CSV.

## 8. Problemas frecuentes

| Problema | Solución |
|---|---|
| La pulsera no aparece en "Conectar pulsera WiFi" | Revisar que la app esté encendida, que el computador y la pulsera estén en la misma red, que el Firewall de Windows permita Node.js en redes privadas y que la IP del firmware (`serverIP`) sea la del computador |
| "El puerto 5000 está ocupado" al iniciar | Cerrar otro programa que reciba la pulsera (por ejemplo, un receptor en Spyder) y volver a iniciar la app |
| La pulsera aparece "Sin señal" después de reiniciarla | Puede haber cambiado de IP: usar **Cambiar pulsera** y asignarla de nuevo |
| La calibración no termina | Calidad de señal baja: ajustar la pulsera, mano quieta, sin luz directa |
| "npm no se reconoce" | Instalar Node.js y abrir una ventana `cmd` nueva (o reiniciar el computador) |
