/* StudyNook · help/help-es.js — Artículos de ayuda (español). Misma estructura que help-en.js. */
(function (root) {
  root.NookHelp = root.NookHelp || {};
  root.NookHelp.es = [
    {
      id: 'start', icon: 'rocket', title: 'Primeros pasos',
      lead: 'StudyNook es un temporizador de concentración que cierra las apps y bloquea los sitios que te distraen mientras estudias. Todo se queda en tu equipo.',
      blocks: [
        { h: 'Tu primera sesión' },
        { ol: [
          'Abre **Tareas** y añade lo que quieres estudiar (opcional).',
          'En **Concentración**, elige **Pomodoro** (rondas con descansos) o **Concentración libre** (un solo bloque de la duración que quieras).',
          'Elige una tarea en la lista **Tareas** si quieres que el tiempo cuente para ella.',
          'Pulsa **Empezar**. El temporizador sigue aunque ocultes la ventana.'
        ] },
        { h: 'Activa el bloqueo' },
        { ul: [
          '**Aplicaciones**: añade los programas que te distraen. Durante la concentración se cierran tras un breve aviso.',
          '**Sitios web**: añade los sitios que te distraen y luego instala y vincula la extensión (consulta **Bloquear sitios**).'
        ] },
        { h: 'Dónde está el temporizador' },
        { p: 'Al cerrar la ventana, StudyNook se cierra cuando nada necesita seguir activo. Se oculta en la bandeja (abajo a la derecha de la barra de tareas) si hay una sesión en curso, si el guardián o el bloqueo de sitios funcionan todo el tiempo, o si activas Ajustes → General → Seguir en la bandeja. Durante una sesión, un pequeño **minitemporizador** queda por encima de las demás ventanas; haz clic en él para volver a StudyNook.' },
        { note: 'Durante una sesión normal puedes cerrar o salir de StudyNook cuando quieras: cerrar lo oculta en la bandeja y el temporizador sigue, y **Salir** en el menú de la bandeja cierra StudyNook pero conserva la sesión: abre StudyNook de nuevo y sigue donde la dejaste (el tiempo que estuvo cerrado no cuenta). Usa **Terminar sesión** cuando acabes. Solo una sesión Iron mantiene StudyNook abierto hasta que termina.', kind: 'info' }
      ]
    },
    {
      id: 'focus', icon: 'timer', title: 'Sesiones de concentración',
      lead: 'Dos modos de temporizador, un modo estricto opcional y un modo Iron para los días en que necesitas un compromiso firme.',
      blocks: [
        { h: 'Pomodoro y concentración libre' },
        { table: { head: ['Modo', 'Cómo funciona'], rows: [
          ['Pomodoro', 'Rondas de concentración (25 min por defecto) separadas por descansos cortos, con un descanso largo tras cierto número de rondas. Cambia las duraciones en **Ajustes → Temporizador**. Los puntos bajo la cuenta atrás son las rondas de la serie actual: cada ronda terminada rellena uno, un descanso corto los mantiene y vuelven a vaciarse tras el descanso largo.'],
          ['Concentración libre', 'Un solo bloque continuo. Ajusta la duración con − y +, o escribe cualquier duración de hasta 599 minutos (9 h 59 min).']
        ] } },
        { h: 'Ambiente' },
        { p: 'En la página Concentración, usa el interruptor de la tarjeta **Ambiente** para iniciar o detener el sonido. Reproduce el último sonido elegido (lluvia al principio). Elegir un sonido también lo activa. El control de volumen aparece mientras suena. La flecha al final de la cabecera de la tarjeta la contrae (el interruptor sigue visible), y **Actividad reciente** se contrae igual. StudyNook recuerda lo que contraes.' },
        { h: 'Pausar y terminar' },
        { ul: [
          '**Pausa** detiene el reloj. El bloqueo de apps y sitios sigue activo.',
          '**Terminar sesión** acaba antes de tiempo. Los minutos que ya te concentraste cuentan, pero pierdes la bonificación por completar.',
          '**Saltar descanso** pasa directamente a la siguiente ronda.',
          '**Lejos del PC:** tras un rato sin usar el ratón ni el teclado (Ajustes → Temporizador), el temporizador se pausa solo y esos minutos no cuentan. Se reanuda en cuanto mueves el ratón o pulsas una tecla. Una notificación te avisa de la pausa y de lo que marca ahora el temporizador: los minutos de ausencia se devuelven, así que 0:39 restantes tras 2 minutos fuera pasan a 2:39.'
        ] },
        { h: 'Modo estricto' },
        { p: 'Con el modo estricto, terminar una ronda antes de tiempo no da XP por esa ronda. Actívalo en **Ajustes → Temporizador**.' },
        { h: 'Sesiones Iron' },
        { p: 'Una sesión Iron es una promesa que te haces. Mientras dura una concentración Iron:' },
        { ul: [
          'La guardia cierra las apps bloqueadas al instante y no se puede pausar.',
          'El bloqueo de sitios no se puede desactivar.',
          'Bloquear más apps o sitios es inmediato. Quitar o desactivar una app o un sitio bloqueado, o permitir uno, primero pregunta **¿Seguro?** (puedes marcar **No volver a preguntar**) y luego hay una cuenta atrás de 60 segundos. Quitar una app o un sitio permitido es inmediato.',
          'La cuenta atrás es la misma espera de 60 segundos que para terminar antes; puedes volver a activar la pregunta en **Ajustes → Temporizador → Preguntar antes de aflojar Iron**.',
          'Terminar antes requiere esperar 60 segundos y escribir una frase exactamente.',
          'StudyNook no se puede cerrar ni salir de él hasta que termine la sesión. Si se cierra a la fuerza, se vuelve a abrir y la sesión continúa.',
          'Lista de bloqueo o lista permitida sigue siendo tu elección, para apps y para sitios.',
          'Si la extensión desaparece, StudyNook cierra el navegador tras unos 90 segundos.'
        ] },
        { note: 'Al activar Iron, el interruptor queda bloqueado durante los días indicados en **Duración del bloqueo Iron** (4 por defecto). Elige una duración con la que te sientas cómodo antes de activarlo.', kind: 'warning' },
        { h: 'Qué da XP' },
        { p: 'Cada minuto de concentración da 1 XP, una ronda completada suma 10 XP y cada tarea completada suma 5 XP.' }
      ]
    },
    {
      id: 'apps', icon: 'app-window', title: 'Bloquear apps',
      lead: 'La guardia de apps vigila los programas abiertos y cierra los que has decidido bloquear.',
      blocks: [
        { h: 'Añadir apps' },
        { ul: [
          '**Biblioteca**: con un clic añades distracciones habituales con los nombres de proceso correctos.',
          '**En ejecución**: muestra todos los programas abiertos para que puedas bloquearlos o permitirlos.',
          '**Por nombre**: escribe un nombre y los nombres de proceso (búscalos en **En ejecución**).'
        ] },
        { h: 'Quitar apps y sitios bloqueados' },
        { p: 'Añadir y quitar es libre fuera de Iron: puedes añadir, quitar, desactivar o permitir apps y sitios en cualquier momento, incluso durante una concentración normal. Mientras Iron está activo (una concentración Iron o el bloqueo Iron), bloquear más es inmediato, pero quitar o desactivar una app o un sitio bloqueado, o permitir uno nuevo, te pide confirmar y esperar 60 segundos. Una sesión completa de 2 horas (todas las rondas terminadas, sin terminar antes) te deja quitar sin espera durante 30 minutos, pero nunca durante una concentración Iron.' },
        { h: 'Lista de bloqueo o de permitidas' },
        { table: { head: ['Modo', 'Qué se cierra'], rows: [
          ['Lista de bloqueo', 'Solo las apps de tu lista **Bloqueadas**.'],
          ['Lista de permitidas', 'Todas las apps con una ventana visible que **no** están en tu lista **Permitidas**. Los programas en segundo plano o en la bandeja se dejan en paz. Usa **Vista previa** para ver qué se cerraría antes de confiar en este modo.']
        ] } },
        { h: 'Qué pasa cuando se abre una app bloqueada' },
        { ul: [
          '**Avisar y cerrar**: una tarjeta de aviso hace una cuenta atrás (15 segundos por defecto) y luego la app se cierra.',
          '**Cerrar al instante**: la app se cierra en cuanto se detecta.',
          '**Solo avisar**: recibes un recordatorio y no se cierra nada.'
        ] },
        { p: 'En la tarjeta de aviso, **Mantener 5 min** da a esa app una excepción breve. Cambia estas opciones en **Ajustes → Bloqueo**.' },
        { h: 'Pausa de emergencia' },
        { p: 'Pausa la guardia 5, 15 o 60 minutos desde la página Aplicaciones o **Ajustes → Bloqueo**. No disponible durante una concentración Iron.' },
        { note: 'Los procesos del sistema (Explorador de Windows, servicios del sistema y similares) nunca se cierran, digan lo que digan tus listas. StudyNook tampoco puede cerrar un programa que se ejecuta como administrador: la tarjeta de aviso lo indica y lo cierras tú.', kind: 'info' }
      ]
    },
    {
      id: 'sites', icon: 'globe', title: 'Bloquear sitios',
      lead: 'El bloqueo de sitios lo hace la extensión de StudyNook, que sigue tus sesiones automáticamente una vez vinculada.',
      blocks: [
        { h: 'Instalar la extensión' },
        { ol: [
          'Abre Chrome, Edge o Brave y ve a `chrome://extensions`.',
          'Activa el **Modo de desarrollador** (arriba a la derecha).',
          'Haz clic en **Cargar descomprimida** y elige la carpeta que aparece en la página **Sitios web** (**Copiar ruta** la copia).',
          'Haz clic en el icono de la extensión StudyNook, escribe el código de 6 letras de la página Sitios web y pulsa **Vincular**.'
        ] },
        { h: 'Listas' },
        { ul: [
          '**Lista de bloqueo**: se bloquean los sitios de tu lista de bloqueados.',
          '**Lista de permitidos**: durante la concentración solo se abren los sitios de tu lista de permitidos.',
          'Una entrada puede incluir una ruta: `youtube.com/shorts` bloquea solo los Shorts, no todo YouTube.'
        ] },
        { h: 'Cuándo funciona el bloqueo' },
        { p: 'Elige **Durante la concentración** o **Siempre** en **Ajustes → Bloqueo**. Un sitio bloqueado muestra una página con el tiempo que le queda a tu sesión.' },
        { h: 'Si la aplicación se cierra durante una sesión' },
        { p: 'La extensión sigue bloqueando hasta la hora en que habría terminado la sesión, así que cerrar StudyNook no desbloquea los sitios.' },
        { note: 'Los navegadores no permiten que ninguna app te impida quitar o desactivar una extensión. StudyNook te avisa si la extensión deja de responder durante la concentración y, en una sesión Iron, cierra el navegador.', kind: 'info' }
      ]
    },
    {
      id: 'tasks', icon: 'list-checks', title: 'Tareas y notas',
      lead: 'Lleva el control de lo que tienes que estudiar y vincula tu tiempo de concentración a ello.',
      blocks: [
        { h: 'Tareas' },
        { ul: [
          '**Asignatura**: elige entre las asignaturas de **Ajustes → General**.',
          '**Tiempo libre**: indica los minutos que calculas (5–599). **Usar tiempo de la tarea** en la página Concentración inicia una concentración libre con los minutos que faltan.',
          '**Pomodoro**: indica cuántos Pomodoros planeas (1–8). Un Pomodoro es una serie de las rondas de **Ajustes → Temporizador** (4 por defecto), así que 2 Pomodoros son 8 rondas. Si cambias ese ajuste, tus tareas abiertas conservan sus Pomodoros con el nuevo tamaño (2 Pomodoros de 6 rondas son 12). **Usar tiempo de la tarea** planifica las rondas que faltan y los puntos muestran en qué punto de la serie estás.',
          '**Fuentes**: adjunta lo que usas para estudiar (sitios web como vídeos de clase, archivos, carpetas y programas instalados) y ábrelos con un clic desde la tarjeta de la tarea. Una página enlazada sigue abierta durante el enfoque, aunque su sitio esté bloqueado (durante Iron, enlazar una página bloqueada pide antes la espera de 60 segundos).'
        ] },
        { p: 'Elige una tarea en la lista **Tareas** de la página Concentración antes de empezar y la sesión contará para ella. Al marcar una tarea se pide confirmación (puedes marcar **No volver a preguntar** y reactivar la pregunta en **Ajustes → General**). Completar una tarea da 5 XP una sola vez y elimina la tarea.' },
        { h: 'Notas' },
        { p: 'Las notas son de texto sencillo y se guardan solas mientras escribes. Se almacenan con el resto de tus datos en este equipo.' },
        { ul: [
          '**Lista de notas**: la columna izquierda muestra tus notas, de la más reciente a la más antigua. Usa **Buscar en las notas** para encontrar una por su título o su texto. El icono de panel junto al título **Notas** oculta la lista para que la nota ocupe todo el ancho; haz clic de nuevo para volver a mostrarla.',
          '**Dirección del texto**: cada nota tiene su propio ajuste **Auto / LTR / RTL**. Auto sigue el idioma en el que escribes, así que las notas en árabe se leen de derecha a izquierda y las de español de izquierda a derecha. Elige LTR o RTL para forzarlo.',
          '**PDF**: pulsa **Adjuntar PDF**, o suelta archivos PDF sobre una nota, para guardar contigo las diapositivas y los artículos (hasta 20 por nota, 50 MB cada uno). Haz clic en un PDF para abrirlo en tu lector de PDF.',
          'Los PDF se copian a la carpeta **attachments** dentro de tu carpeta de datos (**Ajustes → Datos y privacidad → Carpeta de datos**). Las copias automáticas y **Exportar datos** los incluyen, así que restaurar una copia devuelve los PDF de cada nota.'
        ] }
      ]
    },
    {
      id: 'progress', icon: 'chart-column', title: 'Progreso',
      lead: 'El XP, los niveles, las rachas, el objetivo diario, el compañero y los logros reflejan lo mismo: el tiempo que pasas concentrado.',
      blocks: [
        { h: 'Niveles y rachas' },
        { ul: [
          'Cada nivel necesita algo más de XP que el anterior; la barra de la barra de título muestra tu progreso.',
          'Tu racha cuenta los días seguidos con al menos un minuto de concentración. Si te saltas un día, vuelve a cero. Los puntos de debajo muestran esta semana, de lunes a domingo: dorados para los días de racha, y una semana completa pone un dibujo de rombos en el domingo. La concentración total se divide en tiempo Normal e Iron (el tiempo Iron se cuenta desde esta actualización; el tiempo anterior aparece como Normal).',
          'Define un **objetivo diario** en **Ajustes → General** para seguirlo en la página Concentración.'
        ] },
        { h: 'Tu compañero' },
        { table: { head: ['Etapa', 'Concentración total'], rows: [
          ['Huevo', 'Inicio'], ['Recién nacido', '45 min'], ['Gatito', '3 h'], ['Gato estudioso', '9 h'], ['Erudito', '20 h'], ['Leyenda', '40 h']
        ] } },
        { h: 'Logros' },
        { p: 'Hay 24 logros, desde tu primera sesión hasta una racha de 30 días. Los bloqueados indican qué necesitan en la página Progreso.' }
      ]
    },
    {
      id: 'settings', icon: 'settings', title: 'Referencia de ajustes',
      lead: 'Cada ajuste se guarda al instante. Esto es lo que controla cada sección.',
      blocks: [
        { table: { head: ['Sección', 'Ajustes'], rows: [
          ['General', 'Idioma, inicio con Windows, tu nombre, nombre del compañero, objetivo diario, asignaturas.'],
          ['Apariencia', 'Tema (Sistema, Claro, Oscuro, Auto) y minitemporizador.'],
          ['Temporizador', 'Duración de rondas y descansos, rondas antes de un descanso largo, inicio automático, modo estricto, sesión Iron y duración del bloqueo.'],
          ['Bloqueo', 'Cuándo funciona la guardia, lista de bloqueo o de permitidas, qué pasa al abrirse una app bloqueada, tiempo de aviso, frecuencia de comprobación, cuándo funciona el bloqueo de sitios, pausa de emergencia.'],
          ['Notificaciones', 'Concentración terminada, descanso terminado, avisos del bloqueador.'],
          ['Sonido', 'Sonido de aviso, archivos de ambiente propios.'],
          ['Datos y privacidad', 'Copias de seguridad, exportar, importar, carpeta de datos, restablecer.'],
          ['Acerca de', 'Versión, recorrido de bienvenida, ayuda.']
        ] } },
        { h: 'Tema' },
        { p: '**Sistema** sigue el ajuste claro u oscuro de Windows. **Auto** es oscuro de 19:00 a 7:00 y claro durante el día. Toda la aplicación, incluidos el minitemporizador y la tarjeta de aviso, cambia a la vez.' }
      ]
    },
    {
      id: 'data', icon: 'database', title: 'Datos y privacidad',
      lead: 'StudyNook no tiene cuentas y no abre ninguna conexión a internet por su cuenta. Todos los datos se quedan en una carpeta de tu equipo.',
      blocks: [
        { h: 'Archivos' },
        { table: { head: ['Archivo', 'Contenido'], rows: [
          ['`data.json`', 'Tus ajustes, tareas, notas, listas y progreso.'],
          ['`session.json`', 'La sesión en curso, para poder reanudarla tras un cierre inesperado.'],
          ['`session.seal`', 'Una copia protegida y cifrada de la sesión en curso. No se puede leer ni editar, y es la que vale si `session.json` se cambió o se borró.'],
          ['`backups/`', 'Una copia automática al día (un .zip con tus datos y los PDF de tus notas); se guardan las 7 últimas.'],
          ['`lifecycle.log`', 'Cuándo se inició, cerró o reinició la aplicación, para resolver problemas.']
        ] } },
        { p: 'Abre la carpeta desde **Ajustes → Datos y privacidad → Abrir carpeta de datos**.' },
        { h: 'Exportar e importar' },
        { p: '**Exportar** guarda todo en un solo archivo .zip: tus datos en JSON y los PDF de tus notas tal cual, sin el secreto de vinculación de la extensión. **Importar** sustituye tus datos por un .zip de **Exportar** o de la carpeta **backups**, y devuelve cada PDF a su nota; un archivo .json de una versión anterior se sigue importando. Importar y restablecer no están disponibles durante una sesión, ni mientras el modo Iron protege tus datos (el bloqueo Iron o las listas protegidas).' },
        { h: 'Recuperación automática' },
        { p: 'En una sesión Iron, si StudyNook se cierra o falla, un pequeño asistente en segundo plano lo vuelve a abrir y la sesión continúa donde se quedó. Una sesión normal nunca se reabre sola: abre StudyNook de nuevo y la sesión continúa (el tiempo que estuvo cerrado no cuenta). Terminar una sesión de forma normal detiene el asistente.' },
        { h: 'La extensión' },
        { p: 'La extensión solo se comunica con StudyNook en tu propio equipo (`127.0.0.1`, puerto 47470), protegida por el código de vinculación.' }
      ]
    },
    {
      id: 'trouble', icon: 'wrench', title: 'Solución de problemas',
      lead: 'Soluciones para los problemas más habituales.',
      blocks: [
        { h: 'La extensión dice «sin conectar»' },
        { ul: [
          'Comprueba que StudyNook está abierto.',
          'Comprueba que el código de la página Sitios web coincide con el que escribiste en la extensión.',
          'Usa **Comprobar extensión** en la página Sitios web: te dice si está conectada, instalada, desactivada, ausente, cargada desde otra carpeta o desactualizada. Una copia desactualizada también se avisa en la página Sitios web: quítala en chrome://extensions y carga la carpeta indicada.',
          'Carga la extensión desde la carpeta que aparece en la página Sitios web, no desde una copia antigua.'
        ] },
        { h: '«Error de enlace» o «el puerto 47470 está ocupado»' },
        { p: 'Otro programa u otra copia de StudyNook está usando el puerto. Cierra las otras copias y reinicia StudyNook.' },
        { h: 'La ventana del temporizador desapareció' },
        { p: 'StudyNook está en la bandeja. Haz clic en su icono o en el minitemporizador.' },
        { h: 'No hay sonido' },
        { p: 'Haz clic una vez en cualquier parte de la ventana y vuelve a elegir un ambiente. Revisa **Ajustes → Sonido**.' },
        { h: 'La aplicación se cerró de forma inesperada' },
        { p: 'Vuelve a abrirla: tu sesión continúa. El archivo `lifecycle.log` de la carpeta de datos registra lo que pasó.' },
        { h: 'El modo lista de permitidas cerró algo que necesitaba' },
        { p: 'Añádelo en **Aplicaciones → Permitidas**, o usa **Vista previa** para ver qué cerraría ese modo antes de empezar una sesión.' }
      ]
    }
  ];
})(typeof self !== 'undefined' ? self : this);
