/* ============================================================
CYS — Tooltips propios
- Convierte cualquier title="" en un tooltip con el estilo del sitio,
incluso en elementos que JavaScript crea después (notificaciones).
- Usa las mismas variables que el desplegable de notificaciones
(--fondo-card2, --texto, --azul-claro), así que es claro en modo
claro y oscuro en modo oscuro.
- Los estilos van en línea con !important: ninguna hoja de estilos
(header.css, header-inline.css, Bootstrap) puede pisarlos.
============================================================ */
(function () {
    'use strict';

    if (window.__cysTips) return;
    window.__cysTips = true;

    var tip = null;
    var actual = null;

    var ESTILO =
    'position:fixed !important;' +
    'left:0;top:0;' +
    'z-index:2000 !important;' +
    'pointer-events:none !important;' +
    'width:max-content;max-width:260px;' +
    'padding:.45rem .8rem !important;' +
    'border-radius:8px !important;' +
    'font-family:inherit !important;' +
    'font-size:.78rem !important;' +
    'font-weight:600 !important;' +
    'line-height:1.3 !important;' +
    'text-align:center;' +
    'background-color:var(--fondo-card2) !important;' +
    'color:var(--texto) !important;' +
    'border:1px solid color-mix(in srgb, var(--azul-claro) 25%, transparent) !important;' +
    'box-shadow:0 4px 14px rgba(0,0,0,.25) !important;' +
    'opacity:0;' +
    'transition:opacity .12s ease;';

    function crear() {
      tip = document.createElement('div');
      tip.className = 'cys-tip';
      tip.setAttribute('role', 'tooltip');
      tip.style.cssText = ESTILO;
      document.body.appendChild(tip);
    }

    function ocultar() {
      if (tip) tip.style.opacity = '0';
      actual = null;
    }

    function mostrar(el, texto) {
      if (!tip) crear();
      actual = el;
      tip.textContent = texto;

      // Medimos en (0,0) y luego colocamos
      tip.style.left = '0px';
      tip.style.top = '0px';

      var r = el.getBoundingClientRect();
      var t = tip.getBoundingClientRect();

      var left = r.left + r.width / 2 - t.width / 2;
      var top = r.top - t.height - 8;          // encima del elemento
      if (top < 4) top = r.bottom + 8;         // si no cabe, debajo

      left = Math.max(4, Math.min(left, window.innerWidth - t.width - 4));

      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
      tip.style.opacity = '1';
    }

    // Fase de captura: corre antes que cualquier otro manejador y le quita
    // el title al elemento, así el navegador nunca muestra su tooltip nativo.
    document.addEventListener('mouseover', function (e) {
        var el = e.target.closest ? e.target.closest('[title], [data-cys-tip]') : null;

        if (!el) {
          if (actual) ocultar();
          return;
        }

        // El aside y los tooltips con data-bs-toggle tienen su propio manejo
        if (el.closest('#sidebarRight') || el.matches('[data-bs-toggle="tooltip"]')) return;

        var texto = el.getAttribute('data-cys-tip');

        if (el.hasAttribute('title')) {
          texto = el.getAttribute('title');
          el.setAttribute('data-cys-tip', texto);
          el.removeAttribute('title');

          // Un botón solo con icono sigue teniendo nombre accesible
          if (!el.hasAttribute('aria-label') && !el.textContent.trim()) {
            el.setAttribute('aria-label', texto);
          }
        }

        if (!texto) return;
        if (el === actual) return;
        mostrar(el, texto);
      }, true);

    // Ocultar al salir del elemento
    document.addEventListener('mouseout', function (e) {
        if (actual && !actual.contains(e.relatedTarget)) ocultar();
      }, true);

    // Ocultar al hacer clic, hacer scroll o presionar Escape
    document.addEventListener('click', ocultar, true);
    document.addEventListener('scroll', ocultar, true);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') ocultar();
      }, true);
    window.addEventListener('pagehide', ocultar);
    window.addEventListener('beforeunload', ocultar);
    document.addEventListener('htmx:beforeSwap', ocultar);

    // Si el elemento desaparece mientras el tooltip está visible
    // (por ejemplo, la lista de notificaciones se vuelve a dibujar), se oculta.
    setInterval(function () {
        if (actual && !document.body.contains(actual)) ocultar();
      }, 400);
})();
