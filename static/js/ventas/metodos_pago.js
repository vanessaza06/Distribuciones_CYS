/**
 * METODOS_PAGO.JS — static/js/venta/metodos_pago.js
 * DataTables de ventas y de pagos a proveedores, buscador rápido
 * y validación del rango de fechas.
 */
(function () {
    'use strict';

    const PAGINACION = { first: '«', previous: '‹', next: '›', last: '»' };

    // ═══════ DATATABLES ═══════

    function esc(s) {
      return String(s || '').replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    // Bloque de "sin registros" (lee los data-empty-* de la tabla).
    // Ya NO se usa una fila con colspan dentro del tbody: rompe DataTables.
    function htmlVacio(selector) {
      const t = document.querySelector(selector);
      if (!t) return 'Sin registros.';
      const d = t.dataset;
      return '<div class="mp-empty">' +
      '<span class="mp-empty__icon"><i class="bi ' + esc(d.emptyIcon || 'bi-inbox') + '"></i></span>' +
      '<span class="mp-empty__title">' + esc(d.emptyTitle || 'Sin registros.') + '</span>' +
      '<span class="mp-empty__text">' + esc(d.emptyText || '') + '</span>' +
      '</div>';
    }

    // Quita las viñetas que algunos estilos dejan en la paginación
    function quitarVinetas() {
      const wrapper = this.api().table().container();
      wrapper
      .querySelectorAll(
        '.dataTables_paginate, .dataTables_paginate ul, .dataTables_paginate li, ' +
        '.dt-paging, .dt-paging ul, .dt-paging li'
      )
      .forEach(function (el) {
          el.style.listStyle = 'none';
          el.style.listStyleType = 'none';
      });
    }

    // Limpia filas residuales de DataTables (ej. dt-empty con colspan) antes de inicializar
    function limpiarFilasInvalidas(selector) {
      const tabla = document.querySelector(selector);
      if (!tabla) return;
      const cols = tabla.querySelectorAll('thead th').length;
      const tbody = tabla.querySelector('tbody');
      if (!tbody || !cols) return;
      Array.from(tbody.querySelectorAll('tr')).forEach(function (tr) {
          if (
            tr.querySelector('td.dt-empty, td.dataTables_empty, td[colspan]') ||
            tr.children.length !== cols
          ) {
            tr.remove();
          }
      });
    }

    // Crea una tabla una sola vez y conecta el buscador rápido a ella
    function crearTabla(selector, opciones) {
      if (!window.jQuery || !jQuery.fn.DataTable) return;
      if (!jQuery(selector).length) return;

      // Evitar alertas emergentes nativas de DataTables (tn/4) en recargas HTMX
      if (jQuery.fn.dataTable && jQuery.fn.dataTable.ext) {
        jQuery.fn.dataTable.ext.errMode = 'none';
      }

      if (jQuery.fn.DataTable.isDataTable(selector)) {
        return;
      }

      const tablaDom = document.querySelector(selector);
      if (tablaDom) {
        let wrap = tablaDom.closest('.dt-container, .dataTables_wrapper');
        if (wrap) {
          while (wrap.parentElement && wrap.parentElement.closest('.dt-container, .dataTables_wrapper')) {
            wrap = wrap.parentElement.closest('.dt-container, .dataTables_wrapper');
          }
          if (wrap.parentElement) {
            wrap.parentElement.insertBefore(tablaDom, wrap);
            wrap.remove();
          }
          tablaDom.classList.remove('dataTable', 'dtr-inline', 'collapsed');
          tablaDom.removeAttribute('style');
        }
      }

      limpiarFilasInvalidas(selector);

      const base = {
        // CAMBIO: bottomStart/bottomEnd (lo que espera el CSS del pie centrado)
        layout: {
          topStart: null,
          topEnd: null,
          bottomStart: 'info',
          bottomEnd: 'paging'
        },
        autoWidth: false,
        responsive: true,
        paging: true,
        pageLength: 10,
        lengthMenu: [5, 10, 25, 50, 100],
        searching: true,
        info: true,
        ordering: true,
        order: [[0, 'desc']],
        pagingType: 'full_numbers',
        drawCallback: quitarVinetas
      };

      let dt;
      try {
        dt = jQuery(selector).DataTable(Object.assign(base, opciones));
      } catch (e) {
        console.error('[metodos_pago] DataTables falló en ' + selector + ':', e);
        return;
      }

      if (typeof ResizeObserver !== 'undefined') {
        const tablaEl = document.querySelector(selector);
        const wrap = tablaEl ? (tablaEl.closest('.table-responsive') || tablaEl.parentElement) : null;
        if (wrap && !wrap.dataset.dtResizeBound) {
          wrap.dataset.dtResizeBound = '1';
          let resizeTimer = null;
          const ro = new ResizeObserver(function () {
              clearTimeout(resizeTimer);
              resizeTimer = setTimeout(function () {
                  if (jQuery.fn.DataTable.isDataTable(selector)) {
                    try {
                      const api = jQuery(selector).DataTable();
                      api.columns.adjust();
                      if (api.responsive && typeof api.responsive.recalc === 'function') {
                        api.responsive.recalc();
                      }
                    } catch (_e) {}
                  }
                }, 80);
          });
          ro.observe(wrap);
        }
      }

      const buscador = document.getElementById('buscadorTablaMetodosPago');
      if (buscador && !buscador.dataset.mpSearchBound) {
        buscador.dataset.mpSearchBound = '1';
        buscador.addEventListener('input', function () {
            if (jQuery.fn.DataTable.isDataTable(selector)) {
              jQuery(selector).DataTable().search(this.value.trim()).draw();
            }
        });
      }
    }

    function destruirTablas() {
      if (!window.jQuery || !jQuery.fn.DataTable) return;
      ['#tablaVentasMetodosPago', '#tablaPagosCompras'].forEach(function (sel) {
          if (jQuery(sel).length && jQuery.fn.DataTable.isDataTable(sel)) {
            try {
              jQuery(sel).DataTable().destroy();
            } catch (_e) {}
          }
      });
    }

    function iniciarTablas() {
      // Ventas y caja
      crearTabla('#tablaVentasMetodosPago', {
          columnDefs: [
            { responsivePriority: 1, targets: 0 },
            { responsivePriority: 2, targets: 6 },
            { responsivePriority: 3, targets: 5 },
            { responsivePriority: 4, targets: 2 },
            { responsivePriority: 5, targets: 4 },
            { responsivePriority: 6, targets: 1 },
            { responsivePriority: 7, targets: 3 }
          ],
          language: {
            zeroRecords: 'Sin resultados para tu búsqueda.',
            emptyTable: htmlVacio('#tablaVentasMetodosPago'),
            info: 'Mostrando _START_ a _END_ de _TOTAL_ ventas',
            infoEmpty: 'Mostrando 0 a 0 de 0 ventas',
            infoFiltered: '(filtrado de _MAX_ totales)',
            lengthMenu: 'Mostrar _MENU_ registros',
            search: 'Buscar en tabla:',
            paginate: PAGINACION
          }
      });

      // Pagos a proveedores
      crearTabla('#tablaPagosCompras', {
          columnDefs: [
            { responsivePriority: 1, targets: 0 },
            { responsivePriority: 2, targets: 5 },
            { responsivePriority: 3, targets: 6 },
            { responsivePriority: 4, targets: 3 },
            { responsivePriority: 5, targets: 4 },
            { responsivePriority: 6, targets: 1 },
            { responsivePriority: 7, targets: 2 },
            { targets: [6], orderable: false, searchable: false }
          ],
          language: {
            zeroRecords: 'Sin resultados para tu búsqueda.',
            emptyTable: htmlVacio('#tablaPagosCompras'),
            info: 'Mostrando _START_ a _END_ de _TOTAL_ pagos',
            infoEmpty: 'Mostrando 0 a 0 de 0 pagos',
            infoFiltered: '(filtrado de _MAX_ totales)',
            lengthMenu: 'Mostrar _MENU_ registros',
            search: 'Buscar en tabla:',
            paginate: PAGINACION
          }
      });
    }

    // ═══════ RANGO DE FECHAS (desde nunca puede ser mayor que hasta) ═══════

    function iniciarFechas() {
      const fIni = document.getElementById('filtroFechaIniMP');
      const fFin = document.getElementById('filtroFechaFinMP');

      function enlazar(origen) {
        if (!fIni || !fFin) return;

        if (fIni.value && fFin.value && fIni.value > fFin.value) {
          if (origen === 'ini') fFin.value = fIni.value;
          else fIni.value = fFin.value;
        }

        if (fIni.value) fFin.min = fIni.value;
        else fFin.removeAttribute('min');

        if (fFin.value) fIni.max = fFin.value;
        else fIni.removeAttribute('max');
      }

      if (fIni) {
        fIni.addEventListener('change', function () { enlazar('ini'); });
        fIni.addEventListener('input', function () { enlazar('ini'); });
      }
      if (fFin) {
        fFin.addEventListener('change', function () { enlazar('fin'); });
        fFin.addEventListener('input', function () { enlazar('fin'); });
      }

      const form = fIni ? fIni.closest('form') : null;
      if (form) {
        form.addEventListener('submit', function () {
            if (fIni.value && fFin.value && fIni.value > fFin.value) {
              fFin.value = fIni.value;
            }
        });
      }

      enlazar();
    }

    // ═══════ EXPORTAR (menú desplegable + sincronización de filtros) ═══════

    function iniciarExportar() {
      const dropdown = document.getElementById('exportDropdownMP');
      const btn = document.getElementById('btnExportarMP');
      const menu = document.getElementById('menuExportarMP');
      if (!dropdown || !btn || !menu) return;

      const form = dropdown.closest('form');
      const links = menu.querySelectorAll('a[data-base-url]');

      function actualizarEnlacesExport() {
        const params = new URLSearchParams();
        if (form) {
          const fd = new FormData(form);
          fd.forEach(function (val, key) {
              const limpio = String(val || '').trim();
              if (limpio !== '' || key === 'tab') {
                params.set(key, limpio);
              }
          });
        } else if (dropdown.dataset.tab) {
          params.set('tab', dropdown.dataset.tab);
        }
        const qs = params.toString();
        links.forEach(function (link) {
            const base = link.getAttribute('data-base-url') || '';
            link.href = qs ? (base + '?' + qs) : base;
        });
      }

      function cerrarMenu() {
        menu.classList.remove('show');
        btn.setAttribute('aria-expanded', 'false');
      }

      if (!btn.dataset.mpExportBound) {
        btn.dataset.mpExportBound = '1';

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            actualizarEnlacesExport();
            const abierto = menu.classList.toggle('show');
            btn.setAttribute('aria-expanded', abierto ? 'true' : 'false');
        });

        links.forEach(function (link) {
            link.addEventListener('click', function () {
                actualizarEnlacesExport();
                cerrarMenu();
            });
        });

        if (form) {
          form.addEventListener('input', actualizarEnlacesExport);
          form.addEventListener('change', actualizarEnlacesExport);
        }
      }

      // Limpiar manejadores globales previos (necesario con HTMX hx-boost)
      if (window._mpExportOutsideClick) {
        document.removeEventListener('click', window._mpExportOutsideClick);
      }
      if (window._mpExportKeydown) {
        document.removeEventListener('keydown', window._mpExportKeydown);
      }

      window._mpExportOutsideClick = function (e) {
        if (!menu.contains(e.target) && !btn.contains(e.target)) {
          cerrarMenu();
        }
      };
      window._mpExportKeydown = function (e) {
        if (e.key === 'Escape') cerrarMenu();
      };

      document.addEventListener('click', window._mpExportOutsideClick);
      document.addEventListener('keydown', window._mpExportKeydown);

      actualizarEnlacesExport();
    }

    // ═══════ ARRANQUE ═══════

    function initMetodosPago() {
      iniciarTablas();
      iniciarFechas();
      iniciarExportar();

      if (window.setupStrictCYSTooltips) {
        window.setupStrictCYSTooltips();
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initMetodosPago);
    } else {
      initMetodosPago();
    }

    if (window._mpInitHandler) {
      document.body.removeEventListener('htmx:afterSettle', window._mpInitHandler);
      document.body.removeEventListener('htmx:load', window._mpInitHandler);
    }
    if (window._mpCleanupHandler) {
      document.body.removeEventListener('htmx:beforeHistorySave', window._mpCleanupHandler);
      document.body.removeEventListener('htmx:beforeSwap', window._mpCleanupHandler);
    }

    window._mpInitHandler = initMetodosPago;
    window._mpCleanupHandler = destruirTablas;

    document.body.addEventListener('htmx:afterSettle', window._mpInitHandler);
    document.body.addEventListener('htmx:load', window._mpInitHandler);
    document.body.addEventListener('htmx:beforeHistorySave', window._mpCleanupHandler);
    document.body.addEventListener('htmx:beforeSwap', window._mpCleanupHandler);
})();
// ── Ajusta el tamaño de las cifras KPI para que quepan en su tarjeta ──
function ajustarKpi() {
  document.querySelectorAll('.mp-kpi__value').forEach(function (el) {
      el.style.fontSize = '';                       // vuelve al tamaño original del CSS
      var tamano = parseFloat(getComputedStyle(el).fontSize);
      var minimo = 12;                              // nunca baja de 12px

      // scrollWidth = ancho real del texto, clientWidth = ancho disponible
      while (el.scrollWidth > el.clientWidth && tamano > minimo) {
        tamano -= 1;
        el.style.fontSize = tamano + 'px';
      }
  });
}

document.addEventListener('DOMContentLoaded', ajustarKpi);
window.addEventListener('load', ajustarKpi);      // otra vez cuando ya cargó la tipografía
window.addEventListener('resize', ajustarKpi);
