// The help window: everything that korochat can do, where it is, and a way to its card in the guide.
// A new capability goes here too: web/tests/plasma.py checks that no card of the guide is missing.
globalThis.korochatHelp = (() => {
  'use strict';
  // name, what it does, where it is or its keys, its card in the guide; 'app': only in korochat's own window
  const ALL = [
    ['Atajos', [
      ['Ayuda', 'Abre y cierra esta ventana.', 'F1'],
      ['Bloquear ya', 'Cierra WhatsApp hasta que pongas la huella o el PIN.', 'Alt+Mayús+L'],
      ['Tapadera', 'Pone la hoja de cálculo falsa, y otra vez la quita.', 'Alt+Mayús+T', 'cover'],
      ['Otros chats', 'Abre los archivados, si los sacaste de la lista.', 'Alt+Mayús+A', 'archive'],
      ['Tamaño', 'Más grande, más pequeño, normal.', 'Ctrl++  Ctrl+-  Ctrl+0', '', 'app'],
      ['Cargar de nuevo', 'Vuelve a abrir WhatsApp si algo se quedó pegado.', 'F5', '', 'app'],
      ['Salir del todo', 'Cerrar la ventana la deja en la bandeja; esto la apaga, y ya no llegan avisos.', 'Ctrl+Q', '', 'app']]],
    ['Avisos y escritorio', [
      ['Avisos de Plasma', 'Uno por chat, con nombre, texto y foto. Al pulsarlo se abre ese chat. Bloqueado, nunca sale el texto.', 'Escudo, Sin dejar rastro a la vista', 'notify', 'app'],
      ['Decir quién escribe con el bloqueo puesto', 'Solo el nombre.', 'Escudo, En el escritorio', 'who', 'app'],
      ['Tonos', 'Seis propios, o un archivo de sonido tuyo. Callan con No molestar.', 'Escudo, En el escritorio', 'tones', 'app'],
      ['Chats especiales', 'Esa persona tiene su propio tono, y el icono brilla hasta que la leas.', 'Abre el chat; escudo, Hacer especial', 'special', 'app'],
      ['Brillo del icono', 'En la bandeja, en el widget y en el Dock de KoroUITalgias.', 'Escudo, En el escritorio', 'shine', 'app'],
      ['Número sin leer en el icono', 'Cuántos mensajes te esperan.', 'Escudo, En el escritorio', 'badge', 'app'],
      ['Bandeja', 'Cierras la ventana y sigue avisando. Clic en su icono: abrir o esconder.', 'Escudo, En el escritorio', 'tray', 'app'],
      ['Abrir al iniciar sesión', 'Empieza escondido en la bandeja.', 'Escudo, En el escritorio', '', 'app'],
      ['Widget', 'Quién escribió, con botones para abrir, bloquear y poner la tapadera.', 'Clic derecho en el escritorio, Añadir widgets, korochat', '', 'app']]],
    ['Bloqueo', [
      ['Huella del teléfono o PIN', 'Abren WhatsApp en este computador. La huella se usa desde la app de korochat en tu teléfono, en el mismo Wi-Fi.', 'Ventana «Bloqueo y chats viejos»'],
      ['Bloqueo sin uso', 'De 15 segundos a 5 minutos, o nunca.', 'Escudo, Bloqueo sin uso', 'idle'],
      ['Bloquear al ocultar la ventana', 'Pide identidad cada vez que vuelves.', 'Escudo, Bloqueo sin uso', 'tab'],
      ['Bloquear al abrir WhatsApp', 'Nadie entra directo a tus chats.', 'Escudo, Bloqueo sin uso', 'start'],
      ['Bloquear con la tapadera puesta', 'Bloqueado, se ve la hoja de cálculo y no un candado.', 'Escudo, Bloqueo sin uso', 'coverlock'],
      ['PIN de coacción', 'Abre como siempre, pero sin los chats clasificados.', 'Ventana «Bloqueo y chats viejos»', 'duress'],
      ['Intentos fallidos', 'Al entrar te dice si alguien probó un PIN equivocado, y cuándo.', 'Solo'],]],
    ['Cada chat', [
      ['Clasificar', 'Queda tachado y pide tu identidad cada vez.', 'Abre el chat; escudo, Este chat', 'sealed'],
      ['Alias', 'El nombre que se ve en la lista, arriba del chat y en los avisos.', 'Abre el chat; escudo, Este chat', 'alias'],
      ['Quitar su nombre o su foto', 'Solo de ese chat.', 'Abre el chat; escudo, Este chat'],
      ['Sobre cifrado', 'Un mensaje que solo se abre con la clave que acordaron, y se borra de la pantalla a los 30 segundos.', 'Escudo, Sobre cifrado', 'cipher']]],
    ['Que nadie lea por encima del hombro', [
      ['Niveles de riesgo', 'Base, En misión y Zona hostil: cambian todo de una vez.', 'Escudo, Nivel de riesgo'],
      ['Velo', 'Se difumina al salir de la ventana.', 'Escudo', 'veil'],
      ['Difuminar nombres', 'En la lista y arriba del chat.', 'Escudo', 'names'], ['Difuminar fotos de perfil', 'Las caras no se reconocen.', 'Escudo', 'photos'],
      ['Difuminar el último mensaje', 'El pedazo de texto que muestra la lista.', 'Escudo', 'previews'], ['Difuminar mensajes', 'Lees solo el que señalas.', 'Escudo', 'messages'],
      ['Difuminar fotos y videos', 'Los que te envían.', 'Escudo', 'media'], ['Difuminar lo que escribo', 'Tu respuesta, mientras la escribes.', 'Escudo', 'writing'],
      ['Quitar los nombres del todo', 'Desaparecen; los alias se quedan.', 'Escudo', 'noname'], ['Quitar las fotos de perfil del todo', 'No queda ni el hueco borroso.', 'Escudo', 'nophoto'],
      ['Tinta negra', 'Tacha en vez de difuminar.', 'Escudo', 'ink'], ['Mostrar al pasar el ratón', 'Aclara solo lo que señalas.', 'Escudo', 'hover'],
      ['Título neutro', 'Sin el número de mensajes.', 'Escudo', 'title'],
      ['Limpiar y confirmar enlaces', 'Quita los rastreadores y te muestra el sitio verdadero.', 'Escudo', 'links']]],
    ['Permisos cerrados para WhatsApp', [
      ['Cámara', 'Sin videollamadas ni fotos desde aquí.', 'Escudo', 'camera'], ['Micrófono', 'Sin notas de voz desde aquí.', 'Escudo', 'mic'], ['Llamadas', 'Ocultan tu dirección IP.', 'Escudo', 'rtc'],
      ['Compartir pantalla', 'No muestra otras ventanas por error.', 'Escudo', 'screen'], ['Ubicación', 'No sabe dónde está el computador.', 'Escudo', 'location'], ['Portapapeles', 'No lee lo que copiaste.', 'Escudo', 'clip']]],
    ['Aspecto', [
      ['WhatsApp, Estación y Expediente', 'Claros u oscuros, como KoroUI o como elijas, con siete colores.', 'Escudo, Aspecto'],
      ['Editor de código', 'Parece que programas: lluvia de Matrix detrás y consolas inventadas que se mueven. El título de la ventana también cambia.', 'Escudo, Aspecto'],
      ['Nombre en clave', 'Con él te saluda al entrar.', 'Escudo, Nombre en clave']]],
    ['Chats viejos', [
      ['Leer chats exportados', 'Abre un .zip, un .txt, una carpeta o una copia de KoroMove. Los originales no se tocan.', 'Ventana «Bloqueo y chats viejos»'],
      ['Buscar en ellos', 'También por fotos y videos, audios, documentos y enlaces.', 'Ventana «Bloqueo y chats viejos»']]],
  ];
  const esc = s => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return {
    keys: ALL.flatMap(([, l]) => l.map(e => e[3])).filter(Boolean),
    /* hide: cards that must not be named now. */
    html: (app, hide = []) => `<div id="hh"><b>Todo lo que hace korochat</b><input id="hq" type="search" placeholder="Buscar: tono, alias, foto…" autocomplete="off"><button id="hx">Cerrar</button></div><div id="hb">${ALL.map(([t, l]) => {
      const some = l.filter(e => (app || e[4] !== 'app') && !hide.includes(e[3]));
      return `<section><h3>${esc(t)}</h3>${some.map(([n, what, where, card]) => `<div class="hi" data-find="${esc(plain([t, n, what, where].join(' ')))}"><div><b>${esc(n)}</b><p>${esc(what)}</p><small>${esc(where)}</small></div>${card ? `<button data-card="${card}">Probar</button>` : ''}</div>`).join('')}</section>`; }).join('')}<p id="hn" hidden>No hay nada con esas palabras.</p></div>`,
    find(box, q) { // every word, anywhere
      const words = plain(q).split(/\s+/).filter(Boolean); let any = false;
      for (const s of box.querySelectorAll('section')) { let some = false; for (const i of s.querySelectorAll('.hi')) { i.hidden = !words.every(w => i.dataset.find.includes(w)); some ||= !i.hidden; } s.hidden = !some; any ||= some; }
      box.querySelector('#hn').hidden = any;
    },
  };
})();
