// The guide: what each privacy option is for, with a small invented chat where its effect can be tried.
// Used by the overlay and by korochat's window. The example never touches the real chats.
globalThis.korochatGuide = (() => {
  'use strict';
  // key, name, what it protects from, what is given up, what the example does
  const CARDS = [
    ['idle', 'Bloqueo sin uso', 'Te levantas y dejas el computador abierto. Pasado ese tiempo todo se difumina, y solo tu huella o tu PIN lo abren.', 'Si lees despacio sin mover el ratón, puede bloquearse.', 'lock'],
    ['tab', 'Bloquear al cambiar de pestaña', 'Compartes la pantalla o alguien usa el navegador un momento: al volver a WhatsApp pide abrirse de nuevo.', 'Tendrás que confirmar cada vez que vuelvas.', 'lock'],
    ['start', 'Bloquear al abrir WhatsApp Web', 'Quien abra tu navegador no entra directo a tus chats.', 'Un paso más al empezar.', 'lock'],
    ['names', 'Difuminar nombres', 'Quien mire tu pantalla no sabe con quién hablas.', 'Pasas el ratón por encima para leer el nombre.', 'blur'],
    ['photos', 'Difuminar fotos de perfil', 'Una cara se reconoce de lejos, antes que un nombre.', 'Encontrar un chat de un vistazo cuesta más.', 'blur'],
    ['previews', 'Difuminar el último mensaje', 'La lista muestra un pedazo de cada conversación, también de las que no abriste.', 'No ves de qué se trata sin pasar el ratón.', 'blur'],
    ['messages', 'Difuminar mensajes', 'Lees de a un mensaje, el que señalas. Sirve en un bus, un café o una oficina.', 'Leer una conversación larga es más lento.', 'blur'],
    ['media', 'Difuminar fotos y videos', 'Una foto inesperada no aparece de golpe frente a otros.', 'Pasas el ratón para verla.', 'blur'],
    ['writing', 'Difuminar lo que escribo', 'Nadie lee por encima de tu hombro lo que estás respondiendo.', 'Es más fácil que se te escape un error.', 'blur'],
    ['hover', 'Mostrar al pasar el ratón', 'Lo difuminado se aclara solo donde pones el ratón.', 'Apagado, nada se aclara hasta quitar el difuminado.', 'blur'],
    ['camera', 'Cerrar la cámara', 'WhatsApp no puede encender la cámara, aunque el navegador ya le hubiera dado permiso.', 'Sin fotos desde la cámara ni videollamadas.', 'ask', 'usar la cámara'],
    ['mic', 'Cerrar el micrófono', 'WhatsApp no puede escuchar por este computador.', 'Sin notas de voz ni llamadas desde aquí.', 'ask', 'usar el micrófono'],
    ['rtc', 'Cerrar las llamadas', 'En una llamada, los dos equipos pueden conectarse directo: la otra persona podría conocer tu dirección IP, que indica más o menos dónde estás.', 'No haces ni recibes llamadas en este computador.', 'ask', 'conectar una llamada'],
    ['screen', 'Cerrar compartir pantalla', 'Evita mostrar por error otra ventana, con correos o claves.', 'No puedes compartir pantalla en una llamada.', 'ask', 'ver tu pantalla'],
    ['location', 'Cerrar la ubicación', 'WhatsApp Web no puede preguntar dónde está este computador.', 'Para enviar tu ubicación usas el teléfono.', 'ask', 'saber tu ubicación'],
    ['clip', 'Cerrar el portapapeles', 'Lo que copias, como una clave, no puede leerse sin que tú lo pegues.', 'Pegar con Ctrl+V sigue funcionando. Algún botón de pegar puede fallar.', 'ask', 'leer lo que copiaste'],
    ['notify', 'Avisos sin nombre ni texto', 'Los avisos salen encima de todo, incluso si otros miran tu pantalla. Así solo dicen que hay algo nuevo.', 'No sabes quién escribió hasta abrir WhatsApp.', 'notify'],
    ['title', 'Título de la pestaña neutro', 'El título muestra cuántos mensajes tienes sin leer. Neutro, solo dice WhatsApp.', 'Pierdes el contador en la pestaña.', 'title'],
    ['links', 'Limpiar y confirmar enlaces', 'Quita del enlace los códigos con que te siguen de un sitio a otro, y te muestra el sitio verdadero antes de abrirlo. Ayuda contra páginas que imitan a tu banco.', 'Un clic más por enlace.', 'link'],
  ];
  const css = `.gd{display:block;text-align:left}.gd .gtop{display:flex;justify-content:space-between;font-size:13px;opacity:.75}.gd h2{margin:6px 0 8px;font-size:19px}.gd p{margin:7px 0;line-height:1.45}.gd .demo{position:relative;margin:14px 0;border:1px solid #8886;border-radius:6px;overflow:hidden;background:#0b0f15;color:#dfe6f1;font-size:13px;height:196px}
.gd .in{display:flex;height:100%;transition:filter .2s}.gd .li{width:44%;border-right:1px solid #2b3648;background:#0d1117}.gd .it{display:flex;gap:7px;padding:8px;border-bottom:1px solid #2b3648;align-items:center}.gd .fa{flex:none;width:26px;height:26px;border-radius:50%;background:#b0762f}.gd .it:nth-child(2) .fa{background:#3f7fa8}.gd .it b,.gd .it small{display:block;white-space:nowrap}.gd .it small{opacity:.7}
.gd .ch{flex:1;padding:8px;position:relative}.gd .ms{width:fit-content;max-width:95%;background:#1c2533;border-radius:7px;padding:5px 8px;margin-bottom:6px}.gd .ms.o{background:#1c3d73;margin-left:auto}.gd .ph{width:76px;height:42px;border-radius:5px;background:linear-gradient(#7fb3d9 55%,#c9a86a 55%)}.gd .wr{position:absolute;left:8px;right:8px;bottom:8px;background:#1f2937;border-radius:5px;padding:5px 8px}
.gd .z{filter:blur(5px)}.gd .hov .in :hover>.z,.gd .hov .in .z:hover{filter:none}.gd .big{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;text-align:center}.gd .shutd .in{filter:blur(12px)}.gd .cover{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;background:#07090db0}.gd .pop{background:#1f2937;border-left:4px solid #f2b61f;padding:9px 13px;text-align:left}.gd .yes{color:#7fe0a1}.gd .nope{color:#ffb35c}.gd .gsw{display:flex;gap:9px;align-items:center;padding:6px 0;cursor:pointer;font-weight:600}.gd .demo button{background:#2b3a52;color:#eef3fb;border:1px solid #52658a}.gd .gsw{position:relative}.gd .gsw input{position:absolute;opacity:0}.gd .gsw i{flex:none;width:40px;height:22px;padding:3px;border-radius:11px;background:#7c879b}.gd .gsw i::after{content:"";display:block;width:16px;height:16px;border-radius:8px;background:#fff}.gd .gsw input:checked+i{background:#2fae66}.gd .gsw input:checked+i::after{margin-left:18px}.gd .gsw input:focus-visible+i{outline:2px solid #f2b61f}.gd .gnav{display:flex;gap:8px;margin-top:14px}.gd .gnav button{flex:1}`;
  // get(key): on or off now, or undefined where it cannot be changed. set(key, on). close().
  function open(box, {get, set, close, from}) {
    let n = Math.max(0, CARDS.findIndex(c => c[0] === from)), on = true, timer;
    const chat = () => { const z = k => { const c = CARDS[n][0]; return on && (c === k || (c === 'hover' && ['names', 'messages'].includes(k))) ? ' z' : ''; };
      const it = (a, b) => `<div class="it"><span class="fa${z('photos')}"></span><span><b class="t${z('names')}">${a}</b><small class="t${z('previews')}">${b}</small></span></div>`;
      const hov = CARDS[n][0] !== 'hover' || on; const zz = CARDS[n][0] === 'hover' ? ' z' : '';
      return `<div class="${hov ? 'hov' : ''}" style="height:100%"><div class="in"><div class="li">${it('Marta', 'Te mando la clave').replaceAll('class="t"', `class="t${zz}"`)}${it('Trabajo', 'La reunión es a las 3')}</div><div class="ch"><div class="ms t${z('messages') || zz}">¿Cómo te fue en el médico?</div><div class="ms o t${z('messages') || zz}">Bien, te cuento luego</div><div class="ms"><div class="ph t${z('media')}"></div></div><div class="wr"><span class="t${z('writing')}">Es que me dijeron que…</span></div></div></div></div>`; };
    function demo(step = 0) {
      const [k, , , , kind, wants] = CARDS[n], d = box.querySelector('.demo'); clearTimeout(timer);
      if (kind === 'blur') d.innerHTML = chat();
      else if (kind === 'lock') { d.innerHTML = `<div class="${step && on ? 'shutd' : ''}" style="height:100%">${chat()}</div>` + (step && on ? '<div class="cover"><b>Bloqueado</b><button data-g="demo">Abrir con la huella</button></div>' : step ? '<div class="cover"><span class="nope">Sigue abierto: cualquiera puede leerlo.</span><button data-g="demo">Volver</button></div>' : `<div class="cover" style="background:none;justify-content:flex-end;padding:10px"><button data-g="try">${k === 'idle' ? 'Dejar pasar el tiempo' : k === 'tab' ? 'Cambiar de pestaña' : 'Abrir WhatsApp Web'}</button></div>`); }
      else if (kind === 'ask') d.innerHTML = `<div class="big">${step ? on ? `<span class="yes">Cerrado: WhatsApp quiso ${wants} y no pudo.</span>` : `<span class="nope">Abierto: WhatsApp puede ${wants} si el navegador ya le dio permiso.</span>` : `<span>WhatsApp quiere ${wants}</span>`}<button data-g="${step ? 'demo' : 'try'}">${step ? 'Otra vez' : 'Simular que lo pide'}</button></div>`;
      else if (kind === 'notify') d.innerHTML = `<div class="big"><div class="pop"><b>${on ? 'WhatsApp' : 'Marta'}</b><br>${on ? 'Mensaje nuevo' : 'La clave es 4471, no se la des a nadie'}</div><span class="${on ? 'yes' : 'nope'}">${on ? 'Nadie sabe quién es ni qué dice.' : 'Lo lee cualquiera que esté mirando.'}</span></div>`;
      else if (kind === 'title') d.innerHTML = `<div class="big"><div class="pop">${on ? 'WhatsApp' : '(7) WhatsApp'}</div><span class="${on ? 'yes' : 'nope'}">${on ? 'No dice si tienes mensajes.' : 'Dice que tienes 7 sin leer.'}</span></div>`;
      else d.innerHTML = `<div class="big"><span>Te llega: tienda.example/oferta?utm_source=ana&amp;fbclid=8xK2</span>${step ? on ? '<div class="pop"><b>¿Abrir este enlace?</b><br>tienda.example<br>tienda.example/oferta</div>' : '<span class="nope">Se abrió de una vez, y el sitio supo de dónde vienes.</span>' : ''}<button data-g="${step ? 'demo' : 'try'}">${step ? 'Otra vez' : 'Pulsar el enlace'}</button></div>`;
    }
    function draw() {
      const [k, name, why, cost] = CARDS[n], real = get(k); on = real === undefined ? true : !!real;
      box.innerHTML = `<style>${css}</style><div class="gd" data-card="${k}"><div class="gtop"><span>Para qué sirve</span><span>${n + 1} de ${CARDS.length}</span></div><h2>${name}</h2><p>${why}</p><div class="demo"></div><label class="gsw"><input type="checkbox" data-g="sw" ${on ? 'checked' : ''}><i></i><span>${real === undefined ? 'Probar encendido o apagado' : 'Encendido en tu WhatsApp Web'}</span></label><p><b>A cambio:</b> ${cost}</p><div class="gnav"><button data-g="prev">Anterior</button><button data-g="next">Siguiente</button><button data-g="close">Cerrar</button></div></div>`;
      demo();
    }
    box.onclick = e => { const b = e.target.closest('[data-g]'); if (!b || b.dataset.g === 'sw') return; const g = b.dataset.g;
      if (g === 'close') { box.onclick = box.onchange = null; return close(); }
      if (g === 'try') return demo(1); if (g === 'demo') return demo(0);
      n = (n + (g === 'next' ? 1 : CARDS.length - 1)) % CARDS.length; draw(); };
    box.onchange = e => { if (e.target.dataset.g !== 'sw') return; on = e.target.checked; if (get(CARDS[n][0]) !== undefined) set(CARDS[n][0], on); demo(CARDS[n][4] === 'link' || CARDS[n][4] === 'ask' ? 1 : 0); };
    draw();
  }
  return {open, keys:CARDS.map(c => c[0])};
})();
