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

  // Crea una tabla una sola vez y conecta el buscador rápido a ella
  function crearTabla(selector, opciones) {
    if (!window.jQuery || !jQuery.fn.DataTable) return;
    if (!jQuery(selector).length || jQuery.fn.DataTable.isDataTable(selector)) return;

    const base = {
      // CAMBIO: bottomStart/bottomEnd (lo que espera el CSS del pie centrado)
      layout: {
        topStart: null,
        topEnd: null,
        bottomStart: 'info',
        bottomEnd: 'paging'
      },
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

    const buscador = document.getElementById('buscadorTablaMetodosPago');
    if (buscador) {
      buscador.addEventListener('input', function () {
        dt.search(this.value.trim()).draw();
      });
    }
  }

  function iniciarTablas() {
    // Ventas y caja
    crearTabla('#tablaVentasMetodosPago', {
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
      columnDefs: [{ targets: [6], orderable: false, searchable: false }],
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

  // ═══════ ARRANQUE ═══════

  function initMetodosPago() {
    iniciarTablas();
    iniciarFechas();

    if (window.setupStrictCYSTooltips) {
      window.setupStrictCYSTooltips();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMetodosPago);
  } else {
    initMetodosPago();
  }
  document.body.addEventListener('htmx:afterSettle', initMetodosPago);
  document.body.addEventListener('htmx:load', initMetodosPago);
})();