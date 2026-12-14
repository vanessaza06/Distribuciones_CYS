/**
 * VENTAS_DIA.JS — static/js/ventas/ventas_dia.js
 * DataTables de transacciones, filtros en vivo, exportación, gráficas
 * (dona + selector de vista), modal de cobro e impresión de comprobantes.
 * Misma lógica que tenía la plantilla; solo se movió a un archivo.
 */
(function () {
    'use strict';

    const TABLA = '#tablaVentasDia';
    let dt = null;
    let longitudOriginal = null;

    const $id = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

      // ═══════ FILTRO PERSONALIZADO (fecha, estado, método) PARA DATATABLES ═══════
      function registrarFiltro() {
        if (window._vdFiltroOk || typeof DataTable === 'undefined') return;
        window._vdFiltroOk = true;

        DataTable.ext.search.push(function (settings, data, idx) {
            if (settings.nTable.id !== 'tablaVentasDia') return true;
            const aoData = settings.aoData[idx];
            const tr = aoData && aoData.nTr;
            if (!tr) return true;

            const ini = $id('filtroFechaIni') ? $id('filtroFechaIni').value : '';
            const fin = $id('filtroFechaFin') ? $id('filtroFechaFin').value : '';
            const est = $id('filtroEstadoVentasDia') ? $id('filtroEstadoVentasDia').value.toLowerCase().trim() : '';
            const met = $id('filtroMetodoVentasDia') ? $id('filtroMetodoVentasDia').value.toLowerCase().trim() : '';

            const fecha  = tr.dataset.fecha || '';
            const estado = (tr.dataset.estado || '').toLowerCase();
            const metodo = (tr.dataset.metodo || '').toLowerCase();

            if (ini && fecha && fecha < ini) return false;
            if (fin && fecha && fecha > fin) return false;
            if (est && estado !== est) return false;
            if (met && !metodo.includes(met)) return false;
            return true;
        });
      }

      // ═══════ URLS DE EXPORTACIÓN (fechas + estado + método + búsqueda) ═══════
      function actualizarUrlsExport() {
        const q = $id('buscadorTablaVentasDia') ? $id('buscadorTablaVentasDia').value.trim() : '';
        const params = new URLSearchParams();
        const campos = [
          ['fecha_inicio', 'filtroFechaIni'],
          ['fecha_fin', 'filtroFechaFin'],
          ['estado', 'filtroEstadoVentasDia'],
          ['metodo', 'filtroMetodoVentasDia']
        ];
        campos.forEach(function (c) {
            const el = $id(c[1]);
            if (el && el.value) params.set(c[0], el.value);
        });
        if (q) params.set('q', q);
        const qs = params.toString() ? '?' + params.toString() : '';

        ['btnExportWord', 'btnExportExcel', 'btnExportPdf'].forEach(function (id) {
            const a = $id(id);
            if (a) a.href = a.href.split('?')[0] + qs;
        });
      }

      // ═══════ RANGO DE FECHAS (desde nunca puede ser mayor que hasta) ═══════
      function validarFechas(origen) {
        const fIni = $id('filtroFechaIni');
        const fFin = $id('filtroFechaFin');
        if (!fIni || !fFin) return;

        if (fIni.value && fFin.value && fIni.value > fFin.value) {
          if (origen === 'fin') fIni.value = fFin.value;
          else fFin.value = fIni.value;
        }
        if (fIni.value) fFin.min = fIni.value; else fFin.removeAttribute('min');
        if (fFin.value) fIni.max = fFin.value; else fIni.removeAttribute('max');
      }

      function aplicarFiltros(origen) {
        if (origen === 'ini' || origen === 'fin') validarFechas(origen);
        actualizarUrlsExport();
        if (dt) dt.draw();
      }

      // ═══════ DATATABLES ═══════
      function quitarVinetas() {
        const cont = dt ? dt.table().container() : null;
        if (!cont) return;
        cont.querySelectorAll('.dt-paging, .dt-paging ul, .dt-paging li').forEach(function (el) {
            el.style.listStyle = 'none';
        });
      }

      function iniciarTabla() {
        const el = document.querySelector(TABLA);
        if (!el || typeof DataTable === 'undefined') return;
        if (DataTable.isDataTable(el)) { dt = new DataTable(el); return; }

        registrarFiltro();

        dt = new DataTable(el, {
            pageLength: 10,
            lengthChange: false,
            searching: true,
            ordering: true,
            order: [],
            autoWidth: false,
            responsive: true,
            pagingType: 'full_numbers',
            layout: { topStart: null, topEnd: null, bottomStart: 'info', bottomEnd: 'paging' },
            columnDefs: [
              { responsivePriority: 1, targets: 0 },
              { responsivePriority: 2, targets: 2 },
              { responsivePriority: 3, targets: 5 },
              { responsivePriority: 4, targets: 7 },
              { responsivePriority: 5, targets: 1 },
              { responsivePriority: 6, targets: 3 },
              { responsivePriority: 7, targets: 4 },
              { responsivePriority: 8, targets: 6 },
              { targets: [2, 3, 4, 7], orderable: false }
            ],
            language: {
              emptyTable: 'No hay ventas registradas aún para esta consulta.',
              zeroRecords: 'No se encontraron ventas que coincidan con la búsqueda.',
              info: 'Mostrando _START_ a _END_ de _TOTAL_ transacciones',
              infoEmpty: 'Mostrando 0 a 0 de 0 transacciones',
              infoFiltered: '(filtrado de _MAX_ totales)',
              paginate: { first: '«', previous: '‹', next: '›', last: '»' }
            },
            drawCallback: function () {
              quitarVinetas();
              if (window.setupStrictCYSTooltips) window.setupStrictCYSTooltips();
            }
        });

        if (typeof ResizeObserver !== 'undefined') {
          const wrap = el.closest('.table-responsive') || el.parentElement;
          if (wrap && !wrap.dataset.dtResizeBound) {
            wrap.dataset.dtResizeBound = '1';
            let resizeTimer = null;
            const ro = new ResizeObserver(function () {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(function () {
                    if (dt && document.body.contains(el)) {
                      try {
                        dt.columns.adjust();
                        if (dt.responsive && typeof dt.responsive.recalc === 'function') {
                          dt.responsive.recalc();
                        }
                      } catch (_e) {}
                    }
                  }, 80);
            });
            ro.observe(wrap);
          }
        }
      }

      // ═══════ FILTROS, BUSCADOR Y LIMPIAR ═══════
      function iniciarFiltros() {
        const buscador = $id('buscadorTablaVentasDia');
        const fIni = $id('filtroFechaIni');
        const fFin = $id('filtroFechaFin');
        const fEst = $id('filtroEstadoVentasDia');
        const fMet = $id('filtroMetodoVentasDia');

        if (fIni) {
          fIni.addEventListener('change', () => aplicarFiltros('ini'));
          fIni.addEventListener('input', () => aplicarFiltros('ini'));
        }
        if (fFin) {
          fFin.addEventListener('change', () => aplicarFiltros('fin'));
          fFin.addEventListener('input', () => aplicarFiltros('fin'));
        }
        if (fEst) fEst.addEventListener('change', () => aplicarFiltros('estado'));
        if (fMet) fMet.addEventListener('change', () => aplicarFiltros('metodo'));

        if (buscador) {
          buscador.addEventListener('input', function () {
              actualizarUrlsExport();
              if (dt) dt.search(this.value.trim()).draw();
          });
          buscador.addEventListener('keydown', function (e) {
              if (e.key === 'Enter') e.preventDefault();
          });
          if (dt && buscador.value.trim()) dt.search(buscador.value.trim());
        }

        const btnLimp = $id('btnLimpiarVentasDia');
        if (btnLimp) {
          btnLimp.addEventListener('click', function (e) {
              const tieneParams = window.location.search && window.location.search.length > 1;
              if (!tieneParams) {
                e.preventDefault();
                if (fIni) { fIni.value = ''; fIni.removeAttribute('max'); }
                if (fFin) { fFin.value = ''; fFin.removeAttribute('min'); }
                if (fEst) fEst.value = '';
                if (fMet) fMet.value = '';
                if (buscador) buscador.value = '';
                actualizarUrlsExport();
                if (dt) dt.search('').draw();
              }
          });
        }

        const form = $id('formFiltroVentasDia');
        if (form) {
          form.addEventListener('submit', function () {
              if (fIni && fFin && fIni.value && fFin.value && fIni.value > fFin.value) {
                fFin.value = fIni.value;
              }
          });
        }

        validarFechas();
        actualizarUrlsExport();
        if (dt) dt.draw();
      }

      // ═══════ GRÁFICAS: DONA Y SELECTOR DE VISTA ═══════
      function dibujarDona() {
        const dona = $id('donutHorario');
        if (!dona) return;
        let acc = 0;
        const partes = [];
        document.querySelectorAll('.vd-leg').forEach(function (li, i) {
            const p = Math.max(0, parseFloat(li.dataset.pct) || 0);
            const fin = Math.min(100, acc + p);
            if (fin > acc) partes.push('var(--vd-c' + (i + 1) + ') ' + acc + '% ' + fin + '%');
            acc = fin;
        });
        if (acc < 100) partes.push('var(--vd-line) ' + acc + '% 100%');
        dona.style.background = 'conic-gradient(' + partes.join(', ') + ')';
      }

      function iniciarSelectorVista() {
        document.querySelectorAll('.vd-seg__btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                document.querySelectorAll('.vd-seg__btn').forEach(function (b) {
                    const on = b === btn;
                    b.classList.toggle('is-on', on);
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                });
                const destino = btn.dataset.pane;
                const pP = $id('paneProductos');
                const pH = $id('paneHorario');
                if (pP) pP.classList.toggle('is-on', destino === 'productos');
                if (pH) pH.classList.toggle('is-on', destino === 'horario');
            });
        });
      }

      // ═══════ MODAL DE COBRO DE SALDO PENDIENTE ═══════
      function configurarModalCobro(btn) {
        if (!btn) return;
        const vid = btn.dataset.ventaId;
        const cliente = btn.dataset.cliente || 'Consumidor final';
        const total = parseFloat(btn.dataset.total) || 0;
        const cobrado = parseFloat(btn.dataset.cobrado) || 0;
        const deuda = parseFloat(btn.dataset.deuda) || 0;
        const obs = btn.dataset.obs || '';
        const fmt = (n) => '$' + Math.round(n).toLocaleString('es-CO');

        if ($id('cobroVentaId')) $id('cobroVentaId').textContent = vid;
        if ($id('cobroCliente')) $id('cobroCliente').textContent = cliente;
        if ($id('cobroTotalVenta')) $id('cobroTotalVenta').textContent = fmt(total);
        if ($id('cobroYaCobrado')) $id('cobroYaCobrado').textContent = fmt(cobrado);
        if ($id('cobroSaldoDeuda')) $id('cobroSaldoDeuda').textContent = fmt(deuda);

        const inp = $id('inputMontoCobro');
        if (inp) {
          inp.value = Math.round(deuda);
          inp.max = Math.round(deuda);
          inp.min = 1;
        }

        const obsBox = $id('cobroObsBox');
        const obsTxt = $id('cobroMotivoTexto');
        if (obs && obsBox && obsTxt) {
          obsTxt.textContent = obs;
          obsBox.style.display = 'block';
        } else if (obsBox) {
          obsBox.style.display = 'none';
        }

        const form = $id('formCobrarSaldo');
        if (form && vid) {
          const url = '/ventas/cobrar-saldo/' + vid + '/';
          form.action = url;
          form.setAttribute('action', url);
        }
        if ($id('cobroHiddenVentaId') && vid) $id('cobroHiddenVentaId').value = vid;
      }

      // ═══════ COMPROBANTE INDIVIDUAL ═══════
      function imprimirComprobante(btn) {
        const vid = btn.dataset.ventaId || '';
        const cliente = btn.dataset.cliente || 'Consumidor final';
        const fecha = btn.dataset.fecha || '';
        const metodo = btn.dataset.metodo || 'Efectivo';
        const total = btn.dataset.total || '0';
        const cobrado = btn.dataset.cobrado || '0';
        const saldo = btn.dataset.saldo || '0';

        const tr = btn.closest('tr');
        const leer = (col) => tr ? Array.from(tr.querySelectorAll('[data-col="' + col + '"] .vd-line'))
        .map((e) => e.textContent.trim()) : [];
        const prods = leer('prod');
        const cants = leer('cant');
        const precios = leer('precio');

        let items = '';
        prods.forEach(function (p, i) {
            items += '<tr><td>' + esc(p) + '</td><td style="text-align:center;">' + esc(cants[i] || '') +
            '</td><td style="text-align:right;">' + esc(precios[i] || '') + '</td></tr>';
        });

        const win = window.open('', '_blank', 'width=720,height=640');
        if (!win) { window.print(); return; }
        win.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Comprobante Venta #' + esc(vid) + '</title>' +
          '<style>body{font-family:"Plus Jakarta Sans",sans-serif;color:#0f172a;padding:28px;max-width:640px;margin:0 auto;}' +
          '.hdr{text-align:center;border-bottom:2px solid #0A2A52;padding-bottom:12px;margin-bottom:16px;}' +
          '.hdr h2{margin:0;color:#0A2A52;font-size:20px;}.hdr p{margin:4px 0 0;color:#64748b;font-size:12px;font-style:italic;}' +
          '.badge-id{display:inline-block;margin-top:8px;background:#a82315;color:#fff;padding:4px 12px;border-radius:999px;font-weight:700;font-size:13px;}' +
          '.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;font-size:13px;margin-bottom:16px;background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;}' +
          'table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;}th{background:#0A2A52;color:#fff;padding:8px 10px;text-align:left;}' +
          'td{border-bottom:1px solid #e2e8f0;padding:8px 10px;}.totales{text-align:right;font-size:14px;line-height:1.7;}' +
          '.totales .grand{font-size:18px;font-weight:800;color:#15803d;}.totales .pend{color:#b91c1c;font-weight:700;}' +
          '.foot{text-align:center;color:#64748b;font-size:11px;margin-top:24px;border-top:1px dashed #cbd5e1;padding-top:10px;}</style></head><body>' +
          '<div class="hdr"><h2>DISTRIBUCIONES CYS LTDA</h2><p>Calidad que llega más lejos</p>' +
          '<span class="badge-id">COMPROBANTE DE VENTA #' + esc(vid) + '</span></div>' +
          '<div class="meta"><div><strong>Cliente:</strong> ' + esc(cliente) + '</div><div><strong>Fecha:</strong> ' + esc(fecha) + '</div>' +
          '<div><strong>Método de pago:</strong> ' + esc(metodo) + '</div><div><strong>Estado:</strong> ' + (saldo !== '0' ? 'PENDIENTE' : 'PAGADA') + '</div></div>' +
          '<table><thead><tr><th>Producto / Ítem</th><th style="text-align:center;">Cant.</th><th style="text-align:right;">Precio Uni.</th></tr></thead><tbody>' + items + '</tbody></table>' +
          '<div class="totales"><div class="grand">Total Venta: $' + esc(total) + '</div><div>Total Cobrado: $' + esc(cobrado) + '</div>' +
          (saldo !== '0' ? '<div class="pend">Saldo Pendiente: $' + esc(saldo) + '</div>' : '') + '</div>' +
          '<div class="foot">Gracias por su compra — Distribuciones CYS Ltda</div>' +
          '<script>window.onload=function(){window.print();};<\/script></body></html>');
        win.document.close();
      }

      // ═══════ EVENTOS GLOBALES (se registran una sola vez) ═══════
      function registrarEventosGlobales() {
        if (window._vdGlobales) return;
        window._vdGlobales = true;

        document.addEventListener('click', function (e) {
            const cobro = e.target.closest('.btn-abrir-cobro');
            if (cobro) { configurarModalCobro(cobro); return; }

            const imp = e.target.closest('.btn-imprimir-venta-individual');
            if (imp) { imprimirComprobante(imp); return; }

            if (e.target.closest('#btnPagarTodo')) {
              const inp = $id('inputMontoCobro');
              if (inp && inp.max) inp.value = inp.max;
              return;
            }

            // Imprimir toda la tabla filtrada (todas las páginas)
            if (e.target.closest('#btnImprimirVentasDia')) {
              if (!dt) { window.print(); return; }
              longitudOriginal = dt.page.len();
              dt.page.len(-1).draw(false);
              setTimeout(function () { window.print(); }, 80);
            }
        });

        window.addEventListener('afterprint', function () {
            if (dt && longitudOriginal !== null) {
              dt.page.len(longitudOriginal).draw(false);
              longitudOriginal = null;
            }
        });

        document.addEventListener('show.bs.modal', function (e) {
            if (e.target && e.target.id === 'modalCobrarSaldo' && e.relatedTarget) {
              configurarModalCobro(e.relatedTarget);
            }
        });

        document.addEventListener('submit', function (e) {
            if (!e.target || e.target.id !== 'formCobrarSaldo') return;
            const hid = $id('cobroHiddenVentaId');
            const vid = hid ? hid.value : (($id('cobroVentaId') || {}).textContent || '').trim();
            if (vid) {
              const url = '/ventas/cobrar-saldo/' + vid + '/';
              e.target.action = url;
              e.target.setAttribute('action', url);
            }
            const mEl = $id('modalCobrarSaldo');
            if (mEl && window.bootstrap && window.bootstrap.Modal) {
              const inst = window.bootstrap.Modal.getInstance(mEl);
              if (inst) inst.hide();
            }
            document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
            document.body.classList.remove('modal-open');
            document.body.style.removeProperty('overflow');
            document.body.style.removeProperty('padding-right');
        });
      }

      // ═══════ ARRANQUE ═══════
      function initVentasDia() {
        if (!window.jQuery || typeof DataTable === 'undefined') return;
        if (!$id('seccionTablaVentasDia') && !$id('panelAnalisisDia')) return;

        registrarEventosGlobales();
        iniciarTabla();
        iniciarFiltros();
        iniciarSelectorVista();
        dibujarDona();

        if (window.setupStrictCYSTooltips) window.setupStrictCYSTooltips();
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initVentasDia);
      } else {
        initVentasDia();
      }
      document.body.addEventListener('htmx:afterSettle', initVentasDia);
  })();
