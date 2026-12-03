(function () {
    let cfg = {};
    try { cfg = JSON.parse(localStorage.getItem('cys_config') || '{}'); } catch (e) { cfg = {}; }
    const root = document.documentElement;

    // ── FUENTE ÚNICA DE VERDAD DE TEMAS ──
    // Cualquier script de página (ej. configuracion.js) debe reutilizar
    // window.CYS_TEMAS / window.aplicarTemaCYS en vez de definir su propia
    // copia, para que los 5 temas nunca se desincronicen entre archivos.
    //
    // --azul-oscuro  -> fondo del header y del aside
    // --azul-medio   -> fondo de la franja del título (.cys-subnav)
    // --btn-close-filter -> filtro de la X de cierre de los modales
    const temas = {
        oscuro: {
            '--fondo':'#011936','--fondo-card':'#0a2240','--fondo-card2':'#0d2a4d',
            '--texto':'#e2e8f0','--texto-muted':'#7a9bbf','--azul-claro':'#4DA8DA',
            '--azul-borde':'rgba(77,168,218,.2)','--azul-oscuro':'#05244a',
            '--azul-medio':'#0F3B6C','--azul-glow':'rgba(77,168,218,.15)',
            '--verde':'#2ecc71','--rojo':'#c0392b','--blanco':'#e8edf2','--gris-claro':'#8899aa',
            '--btn-close-filter':'brightness(0) saturate(100%) invert(1)',
        },
        claro: {
            '--fondo':'#f0f4f8','--fondo-card':'#ffffff','--fondo-card2':'#e8eef5',
            '--texto':'#1a2a3a','--texto-muted':'#4a6a8a','--azul-claro':'#B22A1A',
            '--azul-borde':'rgba(178,42,26,.18)','--azul-oscuro':'#ddeaf5',
            '--azul-medio':'#cfe0f0','--azul-glow':'rgba(178,42,26,.12)',
            '--verde':'#1a8a4a','--rojo':'#B22A1A','--blanco':'#1a2a3a','--gris-claro':'#3a5a7a',
            '--btn-close-filter':'none',
        },
        'alto-contraste': {
            '--fondo':'#000000','--fondo-card':'#0a0a0a','--fondo-card2':'#111111',
            '--texto':'#ffffff','--texto-muted':'#cccccc','--azul-claro':'#00cfff',
            '--azul-borde':'rgba(0,207,255,.4)','--azul-oscuro':'#001a22',
            '--azul-medio':'#00262f','--azul-glow':'rgba(0,207,255,.25)',
            '--verde':'#00ff88','--rojo':'#ff4444','--blanco':'#ffffff','--gris-claro':'#aaaaaa',
            '--btn-close-filter':'brightness(0) saturate(100%) invert(1)',
        },
        basecys: {
            '--fondo':'#241008','--fondo-card':'#34160D','--fondo-card2':'#421B10',
            '--texto':'#F2DFB8','--texto-muted':'#C9A876','--azul-claro':'#D9A441',
            '--azul-borde':'rgba(217,164,65,.25)','--azul-oscuro':'#1A0A06',
            '--azul-medio':'#4A2216','--azul-glow':'rgba(217,164,65,.15)',
            '--verde':'#8AB86F','--rojo':'#B0392E','--blanco':'#F2DFB8','--gris-claro':'#B89868',
            '--btn-close-filter':'brightness(0) saturate(100%) invert(1)',
        },
        sepia: {
            '--fondo':'#1a0f05','--fondo-card':'#2c1f0e','--fondo-card2':'#3d2b14',
            '--texto':'#f5e6c8','--texto-muted':'#a08060','--azul-claro':'#d4a060',
            '--azul-borde':'rgba(212,160,96,.25)','--azul-oscuro':'#150c04',
            '--azul-medio':'#4a3418','--azul-glow':'rgba(212,160,96,.15)',
            '--verde':'#7ab870','--rojo':'#c05030','--blanco':'#f5e6c8','--gris-claro':'#907060',
            '--btn-close-filter':'brightness(0) saturate(100%) invert(1)',
        },
    };

    const densidades = {
        compacto: { '--card-padding': '.75rem', '--gap-base': '.4rem', '--font-base': '.8rem' },
        normal: { '--card-padding': '1.25rem', '--gap-base': '.75rem', '--font-base': '.875rem' },
        relajado: { '--card-padding': '1.75rem', '--gap-base': '1.1rem', '--font-base': '.95rem' },
    };

    function aplicarTema(nombreTema) {
        const vars = temas[nombreTema] || temas.oscuro;
        Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
        root.dataset.cysTema = nombreTema;
        const esClaro = (nombreTema === 'claro');
        root.classList.toggle('cys-modo-claro', esClaro);
        root.classList.toggle('cys-a11y-modo-claro', esClaro);
        root.setAttribute('data-tema', nombreTema);
        if (nombreTema === 'claro') {
            root.classList.add('cys-a11y-modo-claro');
        } else {
            try {
                const a11y = JSON.parse(localStorage.getItem('cys_a11y') || '{}');
                if (a11y.modo !== 'claro') {
                    root.classList.remove('cys-a11y-modo-claro');
                }
            } catch (e) {
                root.classList.remove('cys-a11y-modo-claro');
            }
        }
    }

    function aplicarDensidad(nombreDensidad) {
        const vars = densidades[nombreDensidad] || densidades.normal;
        Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    }

    // Tema del sistema (lo fija un administrador; viene de <html data-tema-sistema="...">)
    const temaSistema = temas[root.dataset.temaSistema] ? root.dataset.temaSistema : 'oscuro';

    // Tema propio del usuario: SOLO cuenta si lleva la marca temaPersonal === true
    // (la escribe configuracion.js cuando el usuario elige un tema él mismo).
    // Un "tema" viejo sin marca (guardado por versiones anteriores) se ignora,
    // así todos siguen el del sistema hasta que elijan uno propio.
    const temaInicial = (cfg.temaPersonal === true && temas[cfg.tema]) ? cfg.tema : temaSistema;

    // Aplica de inmediato (antes del primer paint)
    aplicarTema(temaInicial);
    aplicarDensidad(cfg.densidad);

    // Expone todo para que otras páginas/scripts (ej. configuracion.js) lo reutilicen
    window.CYS_TEMAS = temas;
    window.CYS_DENSIDADES = densidades;
    window.aplicarTemaCYS = aplicarTema;
    window.aplicarDensidadCYS = aplicarDensidad;

    // Tema predeterminado del sistema (servidor)
    window.CYS_TEMA_SISTEMA = temaSistema;

    // Tema efectivo de este usuario: el widget de accesibilidad lo restaura
    // cuando su modo está en "predeterminado" en vez de forzar 'oscuro'.
    window.CYS_TEMA_SITIO = temaInicial;

    // ── RESINCRONIZACIÓN DEL TEMA (necesaria con htmx / hx-boost) ──
    // Con hx-boost la página NO se recarga al navegar, así que este archivo
    // no se vuelve a ejecutar y el <html> tampoco se reemplaza. Por eso:
    //  1) si la respuesta de htmx trae una página completa, se lee de ella el
    //     data-tema-sistema actual (así el tema que fijó el admin para todo el
    //     sistema le llega a los usuarios que no tienen tema propio);
    //  2) se vuelve a leer localStorage (tema personal) y se reaplica todo.
    // configuracion.js la dispara justo después de guardar el tema.
    function sincronizarTemaCYS(evt) {
        try {
            const xhr = evt && evt.detail && evt.detail.xhr;
            const html = (xhr && typeof xhr.responseText === 'string') ? xhr.responseText : '';
            const m = html.match(/<html[^>]*\sdata-tema-sistema="([^"]*)"/i);
            if (m && temas[m[1]]) root.dataset.temaSistema = m[1];
        } catch (e) {}

        let cfgActual = {};
        try { cfgActual = JSON.parse(localStorage.getItem('cys_config') || '{}'); } catch (e) { cfgActual = {}; }

        const sistemaActual = temas[root.dataset.temaSistema] ? root.dataset.temaSistema : 'oscuro';
        const temaActual = (cfgActual.temaPersonal === true && temas[cfgActual.tema]) ? cfgActual.tema : sistemaActual;

        window.CYS_TEMA_SISTEMA = sistemaActual;
        window.CYS_TEMA_SITIO = temaActual;

        aplicarTema(temaActual);
        aplicarDensidad(cfgActual.densidad);

        // El modo de accesibilidad (si no es "predeterminado") se aplica encima, igual que al cargar
        if (typeof window.reaplicarA11yCYS === 'function') window.reaplicarA11yCYS();
    }
    window.sincronizarTemaCYS = sincronizarTemaCYS;

    // Después de cada navegación/intercambio de htmx
    document.addEventListener('htmx:afterSettle', function () {
        sincronizarTemaCYS();
        // Limpieza de posibles backdrops huérfanos tras navegación/swaps de htmx
        if (!document.querySelector('.modal.show')) {
            document.querySelectorAll('.modal-backdrop').forEach(function (b) { b.remove(); });
            document.body.classList.remove('modal-open');
            document.body.style.removeProperty('overflow');
            document.body.style.removeProperty('padding-right');
        }
    });

    // Al volver con el botón atrás/adelante (htmx restaura la página desde su caché)
    document.addEventListener('htmx:historyRestore', function () { sincronizarTemaCYS(); });
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) sincronizarTemaCYS();
    });

    // Si el tema o la accesibilidad cambian desde otra pestaña
    window.addEventListener('storage', function (e) {
        if (e.key === 'cys_config' || e.key === 'cys_a11y') sincronizarTemaCYS();
    });
})();
document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[title]').forEach(function (el) {
        new bootstrap.Tooltip(el, {
            placement: 'top',
            trigger: 'hover',
            container: 'body'
        });
    });
});

/* ============================================================
   WIDGET DE ACCESIBILIDAD — agregado al final de base.js
   Se guarda todo en localStorage bajo la clave 'cys_a11y' y se
   reaplica solo en cada carga de página, en cualquier plantilla
   que extienda base.html (por eso funciona igual en Reportes,
   Ventas, Inventario, etc. sin repetir nada).

   El "Modo de color" (Predeterminado / Alto contraste / Claro) reutiliza
   window.aplicarTemaCYS() definida arriba en este mismo archivo,
   así nunca queda desincronizado con el sistema de temas.
   ============================================================ */
(function () {

    const A11Y_STORAGE_KEY = 'cys_a11y';
    const a11yRoot = document.documentElement;

    const a11yDefaults = {
        fontSize: 100,       // porcentaje
        modo: 'predeterminado',
        contraste: false,
        espaciado: false,
        enlaces: false,
        fuente: false,
    };

    function cargarConfigA11y() {
        try {
            return { ...a11yDefaults, ...JSON.parse(localStorage.getItem(A11Y_STORAGE_KEY) || '{}') };
        } catch (e) {
            return { ...a11yDefaults };
        }
    }

    function guardarConfigA11y(cfg) {
        localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(cfg));
    }

    let configA11y = cargarConfigA11y();

    function aplicarTodoA11y(cfg) {
        // Tamaño de texto
        a11yRoot.style.fontSize = cfg.fontSize + '%';

        // Modo de color -> delega en aplicarTemaCYS (definida arriba en este archivo).
        // "predeterminado" = usar el tema efectivo del usuario (el suyo, o el del sistema).
        if (typeof window.aplicarTemaCYS === 'function') {
            if (cfg.modo === 'predeterminado') {
                window.aplicarTemaCYS(window.CYS_TEMA_SITIO || 'oscuro');
            } else {
                window.aplicarTemaCYS(cfg.modo); // 'alto-contraste', 'claro', etc.
            }
        }

        const esClaro = (cfg.modo === 'claro') || (cfg.modo === 'predeterminado' && (window.CYS_TEMA_SITIO === 'claro'));
        a11yRoot.classList.toggle('cys-a11y-modo-claro', esClaro);
        a11yRoot.classList.toggle('cys-modo-claro', esClaro);
        if (esClaro) {
            a11yRoot.dataset.cysTema = 'claro';
        }

        // Alto contraste
        a11yRoot.classList.toggle('cys-a11y-contraste', cfg.contraste);
        // Espaciado de texto
        a11yRoot.classList.toggle('cys-a11y-espaciado', cfg.espaciado);
        // Resaltar enlaces
        a11yRoot.classList.toggle('cys-a11y-enlaces', cfg.enlaces);
        // Fuente legible
        a11yRoot.classList.toggle('cys-a11y-fuente', cfg.fuente);
    }

    // Aplica de inmediato al cargar la página (antes de esperar el DOM completo)
    aplicarTodoA11y(configA11y);

    // Permite que la resincronización del tema (primer bloque de este archivo)
    // vuelva a leer 'cys_a11y' y reaplique el modo de color tras una navegación htmx.
    window.reaplicarA11yCYS = function () {
        configA11y = cargarConfigA11y();
        aplicarTodoA11y(configA11y);
    };

    document.addEventListener('DOMContentLoaded', function () {

        const toggleBtn = document.getElementById('cysA11yToggle');
        const panel = document.getElementById('cysA11yPanel');
        const closeBtn = document.getElementById('cysA11yClose');

        const fontMinus = document.getElementById('cysA11yFontMinus');
        const fontPlus = document.getElementById('cysA11yFontPlus');
        const fontVal = document.getElementById('cysA11yFontVal');

        const modoBtns = document.querySelectorAll('.cys-a11y-colormode__btn');

        const chkContraste = document.getElementById('cysA11yContraste');
        const chkEspaciado = document.getElementById('cysA11yEspaciado');
        const chkEnlaces = document.getElementById('cysA11yEnlaces');
        const chkFuente = document.getElementById('cysA11yFuente');

        const resetBtn = document.getElementById('cysA11yReset');

        if (!toggleBtn || !panel) return; // por si algún template no tiene el panel, no rompe la página

        // ---- Refleja el estado guardado en los controles del panel ----
        function sincronizarUIA11y() {
            fontVal.textContent = configA11y.fontSize + '%';

            modoBtns.forEach(btn => {
                btn.classList.toggle('cys-a11y-colormode__btn--active', btn.dataset.modo === configA11y.modo);
            });

            chkContraste.checked = configA11y.contraste;
            chkEspaciado.checked = configA11y.espaciado;
            chkEnlaces.checked = configA11y.enlaces;
            chkFuente.checked = configA11y.fuente;
        }
        sincronizarUIA11y();

        // ---- Abrir / cerrar panel ----
        function abrirPanelA11y() {
            panel.classList.add('cys-a11y-panel--open');
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
        function cerrarPanelA11y() {
            panel.classList.remove('cys-a11y-panel--open');
            toggleBtn.setAttribute('aria-expanded', 'false');
        }

        toggleBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            panel.classList.contains('cys-a11y-panel--open') ? cerrarPanelA11y() : abrirPanelA11y();
        });
        closeBtn.addEventListener('click', cerrarPanelA11y);

        // Cierra si haces click fuera del panel
        document.addEventListener('click', function (e) {
            if (!panel.contains(e.target) && e.target !== toggleBtn) {
                cerrarPanelA11y();
            }
        });

        // ---- Tamaño de texto ----
        fontMinus.addEventListener('click', function () {
            configA11y.fontSize = Math.max(70, configA11y.fontSize - 10);
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
            sincronizarUIA11y();
        });
        fontPlus.addEventListener('click', function () {
            configA11y.fontSize = Math.min(150, configA11y.fontSize + 10);
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
            sincronizarUIA11y();
        });

        // ---- Modo de color ----
        modoBtns.forEach(btn => {
            btn.addEventListener('click', function () {
                configA11y.modo = btn.dataset.modo;
                aplicarTodoA11y(configA11y);
                guardarConfigA11y(configA11y);
                sincronizarUIA11y();
            });
        });

        // ---- Switches ----
        chkContraste.addEventListener('change', function () {
            configA11y.contraste = chkContraste.checked;
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
        });
        chkEspaciado.addEventListener('change', function () {
            configA11y.espaciado = chkEspaciado.checked;
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
        });
        chkEnlaces.addEventListener('change', function () {
            configA11y.enlaces = chkEnlaces.checked;
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
        });
        chkFuente.addEventListener('change', function () {
            configA11y.fuente = chkFuente.checked;
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
        });

        // ---- Restablecer ----
        resetBtn.addEventListener('click', function () {
            configA11y = { ...a11yDefaults };
            aplicarTodoA11y(configA11y);
            guardarConfigA11y(configA11y);
            sincronizarUIA11y();
        });
    });

})();
/* ===== Botón de accesibilidad: se mueve libremente por toda la pantalla ===== */
function initCysA11yDrag() {
  const widget = document.getElementById('cys-a11y-widget');
  if (!widget || widget.dataset.dragInit) return;
  const btn = document.getElementById('cysA11yToggle');
  const panel = document.getElementById('cysA11yPanel');
  if (!btn || !panel) return;
  widget.dataset.dragInit = '1';

  const KEY = 'cysA11yPos2';
  const M = 8;            // margen mínimo con los bordes
  const GAP = 10;         // separación botón ↔ panel
  const THRESHOLD = 5;    // px para considerar arrastre y no clic

  let dragging = false, moved = false, blockClick = false;
  let startX = 0, startY = 0, offX = 0, offY = 0;

  const vw = () => document.documentElement.clientWidth;
  const vh = () => window.innerHeight;
  const size = () => btn.offsetWidth || 56;
  const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));
  const imp = (el, prop, val) => el.style.setProperty(prop, val, 'important');

  /* Forzar estilos base (por si tu CSS original los pisa) */
  imp(widget, 'position', 'fixed');
  imp(widget, 'right', 'auto');
  imp(widget, 'bottom', 'auto');
  imp(widget, 'z-index', '9999');
  imp(btn, 'position', 'relative');
  imp(btn, 'inset', 'auto');
  imp(btn, 'touch-action', 'none');
  imp(btn, 'cursor', 'grab');
  imp(btn, 'user-select', 'none');
  imp(panel, 'position', 'fixed');
  imp(panel, 'right', 'auto');
  imp(panel, 'bottom', 'auto');
  imp(panel, 'margin', '0');

  /* ---------- Panel junto al botón ---------- */
  function positionPanel() {
    const r = btn.getBoundingClientRect();
    const pw = panel.offsetWidth || 300;
    const ph = panel.offsetHeight || 380;

    const derecha = r.left + r.width / 2 > vw() / 2;
    const abajo = r.top + r.height / 2 > vh() / 2;

    let left = derecha ? r.right - pw : r.left;
    let top = abajo ? r.top - ph - GAP : r.bottom + GAP;

    left = clamp(left, M, vw() - pw - M);
    top = clamp(top, M, vh() - ph - M);

    imp(panel, 'left', left + 'px');
    imp(panel, 'top', top + 'px');
  }

  /* ---------- Colocar el botón (sin imán: queda donde lo sueltes) ---------- */
  function place(x, y) {
    const s = size();
    x = clamp(x, M, vw() - s - M);
    y = clamp(y, M, vh() - s - M);
    imp(widget, 'left', x + 'px');
    imp(widget, 'top', y + 'px');
    positionPanel();
  }

  function save() {
    const s = size();
    const r = btn.getBoundingClientRect();
    const pos = {
      x: clamp((r.left - M) / Math.max(1, vw() - s - 2 * M), 0, 1),
      y: clamp((r.top - M) / Math.max(1, vh() - s - 2 * M), 0, 1),
    };
    try { localStorage.setItem(KEY, JSON.stringify(pos)); } catch (e) {}
  }

  function readSaved() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY));
      if (p && typeof p.x === 'number' && typeof p.y === 'number') return p;
    } catch (e) {}
    return { x: 1, y: 0.9 };   // por defecto: abajo a la derecha
  }

  function applyPos(pos) {
    const s = size();
    place(M + pos.x * (vw() - s - 2 * M), M + pos.y * (vh() - s - 2 * M));
  }

  /* ---------- Arrastre libre (mouse + táctil) ---------- */
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragging = true;
    moved = false;
    const r = btn.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    offX = e.clientX - r.left;
    offY = e.clientY - r.top;
    try { btn.setPointerCapture(e.pointerId); } catch (err) {}
  });

  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < THRESHOLD) return;
    moved = true;
    imp(btn, 'cursor', 'grabbing');
    place(e.clientX - offX, e.clientY - offY);
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    try { btn.releasePointerCapture(e.pointerId); } catch (err) {}
    imp(btn, 'cursor', 'grab');
    if (moved) {
      blockClick = true;                      // no abrir el panel al soltar
      setTimeout(() => { blockClick = false; }, 80);
      save();                                 // se queda EXACTAMENTE donde lo soltaste
    }
  }
  btn.addEventListener('pointerup', endDrag);
  btn.addEventListener('pointercancel', endDrag);

  widget.addEventListener('click', (e) => {
    if (blockClick && btn.contains(e.target)) {
      e.stopPropagation();
      e.preventDefault();
      blockClick = false;
    }
  }, true);

  /* ---------- Teclado: flechas mueven el botón ---------- */
  btn.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 40 : 12;
    const r = btn.getBoundingClientRect();
    let x = r.left, y = r.top;
    if (e.key === 'ArrowLeft') x -= step;
    else if (e.key === 'ArrowRight') x += step;
    else if (e.key === 'ArrowUp') y -= step;
    else if (e.key === 'ArrowDown') y += step;
    else return;
    e.preventDefault();
    place(x, y);
    save();
  });

  /* ---------- Reposicionar al redimensionar / abrir el panel ---------- */
  window.addEventListener('resize', () => applyPos(readSaved()));
  if ('ResizeObserver' in window) new ResizeObserver(positionPanel).observe(panel);
  btn.addEventListener('click', () => setTimeout(positionPanel, 0));

  /* ---------- Restablecer también devuelve el botón a su lugar ---------- */
  const reset = document.getElementById('cysA11yReset');
  if (reset) {
    reset.addEventListener('click', () => {
      try { localStorage.removeItem(KEY); } catch (e) {}
      applyPos(readSaved());
    });
  }

  applyPos(readSaved());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCysA11yDrag);
} else {
  initCysA11yDrag();
}
document.body.addEventListener('htmx:afterSettle', initCysA11yDrag);