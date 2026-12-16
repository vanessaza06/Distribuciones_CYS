/**
 * CAJA.JS — static/js/ventas/caja.js
 * Control de caja: filtros, paginación, exportación y modales de apertura/cierre.
 */
(function () {
    'use strict';

    function obtenerConfigCaja() {
      const root = document.getElementById('cajaPageRoot');
      return {
        urlApertura: root?.dataset.urlAperturaCaja || '/ventas/caja/apertura/',
        urlCierre: root?.dataset.urlCierreCaja || '/ventas/caja/cierre/',
        csrfToken: root?.dataset.csrf || '',
      };
    }
    // Evitar teclas inválidas en las denominaciones
    function preventInvalidDenomKeys(e) {
      if (e.key === '-' || e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '.') {
        e.preventDefault();
      }
    }
    function handleDenomPaste(e) {
      const pasteData = (e.clipboardData || window.clipboardData).getData('text');
      if (/[^0-9]/.test(pasteData)) {
        e.preventDefault();
      }
    }
    const MAX_CANT_DENOM = 5000;
    const MAX_BASE_APERTURA = 5000000;

    function obtenerBaseEsperadaCaja() {
      const modal = document.getElementById('modalConteo');
      if (!modal) return 0;
      const val = Math.max(0, parseInt(modal.dataset.baseEsperada || '0', 10) || 0);
      return val > MAX_BASE_APERTURA ? 0 : val;
    }

    function sanitizeDenomInput(input) {
      if (input.value && /[^0-9]/.test(input.value)) {
        input.value = input.value.replace(/[^0-9]/g, '');
      }
      if (input.value && input.value.length > 4) {
        input.value = input.value.slice(0, 4);
      }
      if (input.classList.contains('denom-ct')) {
        const baseEsp = obtenerBaseEsperadaCaja();
        const limiteMax = baseEsp > 0 ? baseEsp : MAX_BASE_APERTURA;
        const denomVal = parseInt(input.dataset.valor, 10) || 0;
        if (denomVal > 0 && input.value !== '') {
          let otros = 0;
          document.querySelectorAll('.denom-ct').forEach(d => {
              if (d !== input) {
                otros += (parseInt(d.value, 10) || 0) * (parseInt(d.dataset.valor, 10) || 0);
              }
          });
          const restante = Math.max(0, limiteMax - otros);
          const maxCant = Math.min(MAX_CANT_DENOM, Math.floor(restante / denomVal));
          const cantActual = parseInt(input.value, 10) || 0;
          if (cantActual > maxCant) {
            input.value = maxCant > 0 ? String(maxCant) : '';
            input.classList.add('border-danger');
            setTimeout(() => { input.classList.remove('border-danger'); }, 2500);
            const msg = baseEsp > 0
            ? `No puedes superar la base dejada en el turno anterior ($${baseEsp.toLocaleString('es-CO')}).`
            : `La base inicial no puede superar el máximo permitido ($${limiteMax.toLocaleString('es-CO')}) ni ${MAX_CANT_DENOM.toLocaleString('es-CO')} unidades por denominación.`;
            mostrarAvisoCaja('conteo', msg);
          }
        }
      } else if (input.classList.contains('denom-ci')) {
        const cantActual = parseInt(input.value, 10) || 0;
        if (cantActual > MAX_CANT_DENOM) {
          input.value = String(MAX_CANT_DENOM);
          input.classList.add('border-danger');
          setTimeout(() => { input.classList.remove('border-danger'); }, 2500);
          mostrarAvisoCaja('cierre', `Máximo ${MAX_CANT_DENOM.toLocaleString('es-CO')} unidades por denominación.`);
        }
      }
    }

    function mostrarAvisoCaja(tipo, msg) {
      const box = document.getElementById(tipo === 'conteo' ? 'ctErrorMsg' : 'ciErrorMsg');
      const txt = document.getElementById(tipo === 'conteo' ? 'ctErrorText' : 'ciErrorText');
      if (box && txt) {
        txt.textContent = msg;
        box.classList.remove('d-none');
        box.classList.add('d-flex');
      }
    }
    function ocultarAvisoCaja(tipo) {
      const box = document.getElementById(tipo === 'conteo' ? 'ctErrorMsg' : 'ciErrorMsg');
      if (box) {
        box.classList.remove('d-flex');
        box.classList.add('d-none');
      }
    }

    // Recalcular Apertura
    function recalcApertura() {
      const baseEsp = obtenerBaseEsperadaCaja();
      const limiteMax = baseEsp > 0 ? baseEsp : 5000000;
      let totalBilletes = 0;
      let totalMonedas = 0;
      let total = 0;
      let hasNegative = false;

      document.querySelectorAll('.denom-ct').forEach(i => {
          const denom = parseInt(i.dataset.valor, 10) || 0;
          const card = i.closest('.cys-denom-card') || i.closest('.p-2');
          if (baseEsp > 0 && denom > baseEsp) {
            i.value = '';
            i.disabled = true;
            i.title = `Supera la base anterior ($${baseEsp.toLocaleString('es-CO')})`;
            if (card) card.style.opacity = '0.42';
          } else {
            i.disabled = false;
            i.removeAttribute('title');
            if (card) card.style.opacity = '';
          }

          const raw = String(i.value || '').trim();
          if (raw.includes('-') || (raw !== '' && /[^0-9]/.test(raw))) {
            hasNegative = true;
            i.classList.add('border-danger');
          } else {
            i.classList.remove('border-danger');
          }
          const val = parseInt(raw, 10) || 0;
          const sub = val * denom;

          const subEl = card?.querySelector('.cys-denom-subtotal span') || card?.querySelector('.small span');
          if (subEl) subEl.textContent = '$' + sub.toLocaleString('es-CO');

          if (denom >= 1000 && !denom.toString().endsWith('000') || denom < 2000) {
            if (denom >= 2000) totalBilletes += sub;
            else totalMonedas += sub;
          } else {
            totalBilletes += sub;
          }
          total += sub;
      });

      const totEl = document.getElementById('totalAperturaCalculado');
      if (totEl) totEl.textContent = '$' + total.toLocaleString('es-CO');

      const tbBadge = document.getElementById('totalBilletesCt');
      if (tbBadge) tbBadge.textContent = '$' + totalBilletes.toLocaleString('es-CO');
      const tmBadge = document.getElementById('totalMonedasCt');
      if (tmBadge) tmBadge.textContent = '$' + totalMonedas.toLocaleString('es-CO');

      const badgeEstado = document.getElementById('badgeEstadoBaseApertura');
      const btnConfirmar = document.getElementById('btnConfirmarConteo');
      if (baseEsp > 0) {
        const diff = total - baseEsp;
        if (badgeEstado) {
          if (diff === 0) {
            badgeEstado.textContent = '✓ Coincide exactamente';
            badgeEstado.style.background = 'var(--vn-m-green-soft)';
            badgeEstado.style.color = 'var(--vn-m-green)';
            badgeEstado.style.border = '1px solid color-mix(in srgb, var(--vn-m-green) 40%, transparent)';
            ocultarAvisoCaja('conteo');
          } else if (diff < 0) {
            badgeEstado.textContent = 'Faltan $' + Math.abs(diff).toLocaleString('es-CO');
            badgeEstado.style.background = 'var(--vn-m-warning-soft)';
            badgeEstado.style.color = 'var(--vn-m-warning)';
            badgeEstado.style.border = '1px solid color-mix(in srgb, var(--vn-m-warning) 40%, transparent)';
          } else {
            badgeEstado.textContent = 'Excede por $' + diff.toLocaleString('es-CO');
            badgeEstado.style.background = 'var(--vn-m-danger-soft)';
            badgeEstado.style.color = 'var(--vn-m-danger)';
            badgeEstado.style.border = '1px solid color-mix(in srgb, var(--vn-m-danger) 40%, transparent)';
          }
        }
        if (btnConfirmar) {
          btnConfirmar.disabled = (total !== baseEsp);
        }
      } else if (btnConfirmar) {
        btnConfirmar.disabled = (total > limiteMax);
      }

      if (hasNegative) {
        mostrarAvisoCaja('conteo', 'No se permiten números negativos ni caracteres inválidos.');
      }
    }

    // Recalcular Cierre
    function recalcCierre() {
      ocultarAvisoCaja('cierre');
      let totalBilletes = 0;
      let totalMonedas = 0;
      let total = 0;
      let hasNegative = false;

      document.querySelectorAll('.denom-ci').forEach(i => {
          const raw = String(i.value || '').trim();
          if (raw.includes('-') || (raw !== '' && /[^0-9]/.test(raw))) {
            hasNegative = true;
            i.classList.add('border-danger');
          } else {
            i.classList.remove('border-danger');
          }
          const val = parseInt(raw, 10) || 0;
          const denom = parseInt(i.dataset.valor, 10) || 0;
          const sub = val * denom;

          const subCard = i.closest('.cys-denom-card') || i.closest('.p-2');
          const subEl = subCard?.querySelector('.cys-denom-subtotal span') || subCard?.querySelector('.small span');
          if (subEl) subEl.textContent = '$' + sub.toLocaleString('es-CO');

          if (denom >= 2000) totalBilletes += sub;
          else totalMonedas += sub;
          total += sub;
      });

      const totEl = document.getElementById('totalCierreCalculado');
      if (totEl) totEl.textContent = '$' + total.toLocaleString('es-CO');

      const baseInput = document.getElementById('baseSiguiente');
      const baseValRaw = baseInput ? String(baseInput.value || '').trim() : '';
      if (baseValRaw.includes('-') || (baseValRaw !== '' && /[^0-9]/.test(baseValRaw))) {
        hasNegative = true;
        if (baseInput) baseInput.classList.add('border-danger');
      } else if (baseInput) {
        baseInput.classList.remove('border-danger');
      }
      const base = Math.max(0, parseInt(baseInput ? baseInput.value : 0, 10) || 0);
      const resBaseEl = document.getElementById('resumenBaseSig');
      if (resBaseEl) resBaseEl.textContent = '$' + base.toLocaleString('es-CO');

      const retEl = document.getElementById('resumenRetirar');
      if (retEl) retEl.textContent = '$' + Math.max(0, total - base).toLocaleString('es-CO');

      const tbBadge = document.getElementById('totalBilletesCi');
      if (tbBadge) tbBadge.textContent = '$' + totalBilletes.toLocaleString('es-CO');
      const tmBadge = document.getElementById('totalMonedasCi');
      if (tmBadge) tmBadge.textContent = '$' + totalMonedas.toLocaleString('es-CO');

      // Cuadre vs Esperado en Caja (Base + Vendido)
      const espEl = document.getElementById('sistemaEsperadoEnCaja');
      const esperado = espEl ? (parseFloat(espEl.dataset.esperado) || 0) : 0;
      const badgeCuadre = document.getElementById('badgeCuadreCaja');
      if (badgeCuadre) {
        if (total === 0) {
          badgeCuadre.textContent = 'Ingresa el conteo';
          badgeCuadre.style.background = 'var(--vn-m-surface)';
          badgeCuadre.style.color = 'var(--vn-m-muted)';
          badgeCuadre.style.border = '1px solid var(--vn-m-border)';
        } else {
          const diff = total - esperado;
          if (Math.abs(diff) < 0.01) {
            badgeCuadre.textContent = '✓ Cuadre exacto ($0)';
            badgeCuadre.style.background = 'var(--vn-m-green-soft)';
            badgeCuadre.style.color = 'var(--vn-m-green)';
            badgeCuadre.style.border = '1px solid color-mix(in srgb, var(--vn-m-green) 40%, transparent)';
          } else if (diff > 0) {
            badgeCuadre.textContent = '+ $' + diff.toLocaleString('es-CO') + ' (Sobrante)';
            badgeCuadre.style.background = 'var(--vn-m-green-soft)';
            badgeCuadre.style.color = 'var(--vn-m-green)';
            badgeCuadre.style.border = '1px solid color-mix(in srgb, var(--vn-m-green) 40%, transparent)';
          } else {
            badgeCuadre.textContent = '- $' + Math.abs(diff).toLocaleString('es-CO') + ' (Faltante)';
            badgeCuadre.style.background = 'var(--vn-m-danger-soft)';
            badgeCuadre.style.color = 'var(--vn-m-danger)';
            badgeCuadre.style.border = '1px solid color-mix(in srgb, var(--vn-m-danger) 40%, transparent)';
          }
        }
      }

      if (hasNegative) {
        mostrarAvisoCaja('cierre', 'No se permiten números negativos ni caracteres inválidos en el cierre.');
      }
    }

    function initCaja() {
      if (window.setupStrictCYSTooltips) {
        window.setupStrictCYSTooltips();
      }

      // ══ DATATABLES DE TURNOS DE CAJA ══
      let dtTurnos = null;

      function htmlVacioTurnos() {
        const t = document.getElementById('tablaTurnos');
        const d = t ? t.dataset : {};
        const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            return '<div class="mp-empty">' +
            '<span class="mp-empty__icon"><i class="bi ' + esc(d.emptyIcon || 'bi-inbox') + '"></i></span>' +
            '<span class="mp-empty__title">' + esc(d.emptyTitle || 'No hay turnos registrados para los filtros seleccionados.') + '</span>' +
            '<span class="mp-empty__text">' + esc(d.emptyText || 'Prueba con otro estado o rango de fechas.') + '</span>' +
            '</div>';
          }

          function actualizarEnlacesExportCaja() {
            const form = document.getElementById('formFiltrosCaja');
            const menu = document.getElementById('menuExportarCaja');
            if (!menu) return;
            const params = new URLSearchParams();
            if (form) {
              const fd = new FormData(form);
              fd.forEach(function (val, key) {
                  const limpio = String(val || '').trim();
                  if (limpio !== '') params.set(key, limpio);
              });
            }
            const qs = params.toString();
            menu.querySelectorAll('a[data-base-url]').forEach(function (link) {
                const base = link.getAttribute('data-base-url') || '';
                link.href = qs ? (base + '?' + qs) : base;
            });
          }

          function actualizarTotalCajaDT(api) {
            let totalVendido = 0;
            api.rows({ search: 'applied' }).nodes().each(function (tr) {
                totalVendido += parseFloat(tr.dataset?.vendido || '0') || 0;
            });
            const totalEl = document.getElementById('totalVendidoCajaFiltrado');
            if (totalEl) {
              totalEl.textContent = '$' + Math.round(totalVendido).toLocaleString('es-CO');
            }
          }

          function limpiarWrappersHuerfanosCaja(el) {
            if (!el) return;
            let wrap = el.closest('.dt-container, .dataTables_wrapper');
            if (!wrap) return;
            while (wrap.parentElement && wrap.parentElement.closest('.dt-container, .dataTables_wrapper')) {
              wrap = wrap.parentElement.closest('.dt-container, .dataTables_wrapper');
            }
            if (wrap.parentElement) {
              wrap.parentElement.insertBefore(el, wrap);
              wrap.remove();
            }
            el.classList.remove('dataTable', 'dtr-inline', 'collapsed');
            el.removeAttribute('style');
          }

          function iniciarDataTableTurnos() {
            if (!window.jQuery || !jQuery.fn.DataTable) return null;
            const sel = '#tablaTurnos';
            const tablaEl = document.querySelector(sel);
            if (!tablaEl) return null;

            if (jQuery.fn.dataTable && jQuery.fn.dataTable.ext) {
              jQuery.fn.dataTable.ext.errMode = 'none';
            }

            if (jQuery.fn.DataTable.isDataTable(sel)) {
              return jQuery(sel).DataTable();
            }

            limpiarWrappersHuerfanosCaja(tablaEl);

            // Limpiar filas inválidas (colspan / dt-empty) antes de inicializar DataTables
            const numCols = tablaEl.querySelectorAll('thead th').length;
            const tbody = tablaEl.querySelector('tbody');
            if (tbody && numCols) {
              Array.from(tbody.querySelectorAll('tr')).forEach(function (tr) {
                  if (tr.querySelector('td.dt-empty, td.dataTables_empty, td[colspan]') || tr.children.length !== numCols) {
                    tr.remove();
                  }
              });
            }

            if (window._cjDtFilter) {
              const idx = jQuery.fn.dataTable.ext.search.indexOf(window._cjDtFilter);
              if (idx !== -1) jQuery.fn.dataTable.ext.search.splice(idx, 1);
            }
            window._cjDtFilter = function (settings, _data, dataIndex) {
              if (!settings || !settings.nTable || settings.nTable.id !== 'tablaTurnos') return true;
              const rowMeta = settings.aoData[dataIndex];
              const f = rowMeta && rowMeta.nTr ? rowMeta.nTr : null;
              if (!f) return true;

              const busqEl = document.getElementById('buscadorTurnos');
              const estEl = document.getElementById('filtroEstadoCaja');
              const fIniEl = document.getElementById('filtroFechaIniCaja');
              const fFinEl = document.getElementById('filtroFechaFinCaja');

              const q = busqEl ? busqEl.value.toLowerCase().trim() : '';
              const estadoSel = estEl ? estEl.value.toUpperCase().trim() : '';
              const fIni = fIniEl ? fIniEl.value : '';
              const fFin = fFinEl ? fFinEl.value : '';

              const rowEstado = (f.dataset.estado || '').toUpperCase();
              const rowFecha = f.dataset.fechaIni || '';
              const texto = ((f.dataset.search || '') + ' ' + (f.textContent || '')).toLowerCase();

              if (q && !texto.includes(q)) return false;
              if (estadoSel && rowEstado !== estadoSel) return false;
              if (fIni && rowFecha && rowFecha < fIni) return false;
              if (fFin && rowFecha && rowFecha > fFin) return false;
              return true;
            };
            jQuery.fn.dataTable.ext.search.push(window._cjDtFilter);

            const dt = jQuery(sel).DataTable({
                layout: {
                  topStart: null,
                  topEnd: null,
                  bottomStart: 'info',
                  bottomEnd: 'paging',
                },
                autoWidth: false,
                responsive: true,
                paging: true,
                pageLength: 10,
                searching: true,
                info: true,
                ordering: true,
                order: [[0, 'desc']],
                pagingType: 'full_numbers',
                columnDefs: [
                  { responsivePriority: 1, targets: 0 },
                  { responsivePriority: 2, targets: 9 },
                  { responsivePriority: 3, targets: 1 },
                  { responsivePriority: 4, targets: 6 },
                  { responsivePriority: 5, targets: 7 },
                  { responsivePriority: 6, targets: 4 },
                  { responsivePriority: 7, targets: 2 },
                  { responsivePriority: 8, targets: 5 },
                  { responsivePriority: 9, targets: 3 },
                  { responsivePriority: 10, targets: 8 },
                  { targets: [9], orderable: false, searchable: false },
                ],
                language: {
                  zeroRecords: htmlVacioTurnos(),
                  emptyTable: htmlVacioTurnos(),
                  info: 'Mostrando _START_ a _END_ de _TOTAL_ turnos',
                  infoEmpty: 'Mostrando 0 a 0 de 0 turnos',
                  infoFiltered: '(filtrado de _MAX_ totales)',
                  paginate: { first: '«', previous: '‹', next: '›', last: '»' },
                },
                drawCallback: function () {
                  const api = this.api();
                  const wrapper = api.table().container();
                  wrapper
                  .querySelectorAll('.dataTables_paginate, .dataTables_paginate ul, .dataTables_paginate li, .dt-paging, .dt-paging ul, .dt-paging li')
                  .forEach(function (el) {
                      el.style.listStyle = 'none';
                      el.style.listStyleType = 'none';
                  });
                  actualizarTotalCajaDT(api);
                },
            });

            // Recalcular responsive al cambiar el tamaño de la ventana / DevTools
            if (typeof ResizeObserver !== 'undefined') {
              const wrap = tablaEl.closest('.cj-table-wrap') || tablaEl.closest('.table-responsive') || tablaEl.parentElement;
              if (wrap && !wrap.dataset.dtResizeBound) {
                wrap.dataset.dtResizeBound = '1';
                let resizeTimer = null;
                const ro = new ResizeObserver(function () {
                    clearTimeout(resizeTimer);
                    resizeTimer = setTimeout(function () {
                        if (jQuery.fn.DataTable.isDataTable(sel)) {
                          try {
                            const api = jQuery(sel).DataTable();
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

            // Sincronizar botón "Ver" cuando DataTables Responsive abre/cierra una fila hija
            dt.on('responsive-display.dt', function (_e, _dt, row) {
                const node = row && typeof row.node === 'function' ? row.node() : null;
                if (node) {
                  const btnVer = node.querySelector('.cj-btn-detail');
                  if (btnVer) btnVer.setAttribute('aria-expanded', 'false');
                }
            });

            // Filas hijas (desglose "Ver") compatibles 100% con DataTables + Responsive
            if (!tablaEl.dataset.cjChildBound) {
              tablaEl.dataset.cjChildBound = '1';
              tablaEl.addEventListener('click', function (e) {
                  const btn = e.target.closest('.cj-btn-detail');
                  if (!btn) return;
                  e.stopPropagation();
                  const tr = btn.closest('tr');
                  const id = btn.dataset.detalleTurno;
                  if (!tr || !id || !jQuery.fn.DataTable.isDataTable(sel)) return;
                  const api = jQuery(sel).DataTable();
                  const row = api.row(tr);
                  const yaAbiertoVer = btn.getAttribute('aria-expanded') === 'true' && row.child.isShown();
                  if (yaAbiertoVer) {
                    row.child.hide();
                    tr.classList.remove('dtr-expanded');
                    btn.setAttribute('aria-expanded', 'false');
                  } else {
                    const tpl = document.getElementById('tplDetalleTurno' + id);
                    if (tpl) {
                      tr.classList.remove('dtr-expanded');
                      row.child(tpl.innerHTML, 'cj-detail-row').show();
                      btn.setAttribute('aria-expanded', 'true');
                    }
                  }
              });
            }

            if (window._cjDtCleanup) {
              document.body.removeEventListener('htmx:beforeHistorySave', window._cjDtCleanup);
              document.body.removeEventListener('htmx:beforeSwap', window._cjDtCleanup);
            }
            window._cjDtCleanup = function () {
              if (window.jQuery && jQuery.fn.DataTable && jQuery(sel).length && jQuery.fn.DataTable.isDataTable(sel)) {
                try { jQuery(sel).DataTable().destroy(); } catch (_e) {}
              }
            };
            document.body.addEventListener('htmx:beforeHistorySave', window._cjDtCleanup);
            document.body.addEventListener('htmx:beforeSwap', window._cjDtCleanup);

            return dt;
          }

          function aplicarFiltroTurnos() {
            if (!dtTurnos) {
              dtTurnos = iniciarDataTableTurnos();
            }
            if (dtTurnos) {
              dtTurnos.draw();
            }
            actualizarEnlacesExportCaja();
          }

          const busq = document.getElementById('buscadorTurnos');
          const estSel = document.getElementById('filtroEstadoCaja');
          const fIniEl = document.getElementById('filtroFechaIniCaja');
          const fFinEl = document.getElementById('filtroFechaFinCaja');

          function enlazarFechasCaja(origen) {
            if (!fIniEl || !fFinEl) return;
            if (fIniEl.value && fFinEl.value && fIniEl.value > fFinEl.value) {
              if (origen === 'ini') fFinEl.value = fIniEl.value;
              else fIniEl.value = fFinEl.value;
            }
            if (fIniEl.value) fFinEl.min = fIniEl.value;
            else fFinEl.removeAttribute('min');
            if (fFinEl.value) fIniEl.max = fFinEl.value;
            else fIniEl.removeAttribute('max');
          }

          if (busq && !busq.dataset.cjBound) {
            busq.dataset.cjBound = '1';
            busq.addEventListener('input', function() { aplicarFiltroTurnos(1); });
            busq.addEventListener('keydown', function(e) {
              if (e.key === 'Enter') {
                e.preventDefault();
                aplicarFiltroTurnos(1);
              }
            });
          }
          if (estSel && !estSel.dataset.cjBound) {
            estSel.dataset.cjBound = '1';
            estSel.addEventListener('change', function() { aplicarFiltroTurnos(1); });
          }
          if (fIniEl && !fIniEl.dataset.cjBound) {
            fIniEl.dataset.cjBound = '1';
            fIniEl.addEventListener('change', function() { enlazarFechasCaja('ini'); aplicarFiltroTurnos(1); });
          }
          if (fFinEl && !fFinEl.dataset.cjBound) {
            fFinEl.dataset.cjBound = '1';
            fFinEl.addEventListener('change', function() { enlazarFechasCaja('fin'); aplicarFiltroTurnos(1); });
          }

          function recargarSeccionCaja(url, mantenerFiltrosAbiertos) {
            const mainEl = document.querySelector('.cys-main');
            const scrollMain = mainEl ? mainEl.scrollTop : 0;
            const scrollWin = window.scrollY || 0;
            const advActual = document.getElementById('mpFiltrosCaja');
            const estabaAbierto = Boolean(mantenerFiltrosAbiertos && advActual && advActual.classList.contains('show'));
            const secActual = document.getElementById('seccionHistorialCaja');
            if (secActual) secActual.style.opacity = '0.7';

            fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })
              .then(function (r) { return r.text(); })
              .then(function (html) {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const nuevaSec = doc.getElementById('seccionHistorialCaja');
                const actual = document.getElementById('seccionHistorialCaja');
                if (!nuevaSec || !actual) {
                  window.location.href = url;
                  return;
                }
                if (estabaAbierto) {
                  const nuevoAdv = nuevaSec.querySelector('#mpFiltrosCaja');
                  const nuevoToggle = nuevaSec.querySelector('.mp-searchbar__toggle');
                  if (nuevoAdv) nuevoAdv.classList.add('show');
                  if (nuevoToggle) nuevoToggle.setAttribute('aria-expanded', 'true');
                }
                if (window.jQuery && jQuery.fn.DataTable && jQuery('#tablaTurnos').length && jQuery.fn.DataTable.isDataTable('#tablaTurnos')) {
                  try { jQuery('#tablaTurnos').DataTable().destroy(); } catch (_e) {}
                }
                actual.replaceWith(nuevaSec);
                try { window.history.replaceState({}, '', url); } catch (_e) {}
                initCaja();
                const restaurar = function () {
                  if (mainEl) mainEl.scrollTop = scrollMain;
                  else window.scrollTo(0, scrollWin);
                };
                restaurar();
                requestAnimationFrame(restaurar);
              })
              .catch(function () {
                window.location.href = url;
              })
              .finally(function () {
                const sec = document.getElementById('seccionHistorialCaja');
                if (sec) sec.style.opacity = '';
              });
          }

          const formCaja = document.getElementById('formFiltrosCaja');
          if (formCaja && !formCaja.dataset.cjSubmitBound) {
            formCaja.dataset.cjSubmitBound = '1';
            formCaja.addEventListener('submit', function(e) {
              e.preventDefault();
              enlazarFechasCaja();
              const tieneParams = window.location.search && window.location.search.length > 1;
              if (!tieneParams) {
                aplicarFiltroTurnos(1);
                return;
              }
              const params = new URLSearchParams();
              const fd = new FormData(formCaja);
              fd.forEach(function (val, key) {
                const v = String(val || '').trim();
                if (v) params.set(key, v);
              });
              const base = formCaja.getAttribute('action') || window.location.pathname;
              const url = params.toString() ? (base + '?' + params.toString()) : base;
              recargarSeccionCaja(url, true);
            });
          }

          const btnLimpCaja = document.getElementById('btnLimpiarCaja');
          if (btnLimpCaja && !btnLimpCaja.dataset.cjBound) {
            btnLimpCaja.dataset.cjBound = '1';
            btnLimpCaja.addEventListener('click', function(e) {
              e.preventDefault();
              const tieneParams = window.location.search && window.location.search.length > 1;
              if (tieneParams) {
                recargarSeccionCaja(btnLimpCaja.getAttribute('href') || window.location.pathname, true);
              } else {
                if (busq) busq.value = '';
                if (estSel) estSel.value = '';
                if (fIniEl) { fIniEl.value = ''; fIniEl.removeAttribute('max'); }
                if (fFinEl) { fFinEl.value = ''; fFinEl.removeAttribute('min'); }
                aplicarFiltroTurnos(1);
              }
            });
          }

          // Menú desplegable "Exportar" en Caja
          const btnExpCaja = document.getElementById('btnExportarCaja');
          const menuExpCaja = document.getElementById('menuExportarCaja');
          if (btnExpCaja && menuExpCaja) {
            function cerrarMenuExpCaja() {
              menuExpCaja.classList.remove('show');
              btnExpCaja.setAttribute('aria-expanded', 'false');
            }
            if (!btnExpCaja.dataset.cjExpBound) {
              btnExpCaja.dataset.cjExpBound = '1';
              btnExpCaja.addEventListener('click', function (e) {
                  e.preventDefault();
                  e.stopPropagation();
                  actualizarEnlacesExportCaja();
                  const abierto = menuExpCaja.classList.toggle('show');
                  btnExpCaja.setAttribute('aria-expanded', abierto ? 'true' : 'false');
              });
              menuExpCaja.querySelectorAll('a[data-base-url]').forEach(function (link) {
                  link.addEventListener('click', function () {
                      actualizarEnlacesExportCaja();
                      cerrarMenuExpCaja();
                  });
              });
            }
            if (window._cjExpOutsideClick) {
              document.removeEventListener('click', window._cjExpOutsideClick);
            }
            if (window._cjExpKeydown) {
              document.removeEventListener('keydown', window._cjExpKeydown);
            }
            window._cjExpOutsideClick = function (e) {
              if (!menuExpCaja.contains(e.target) && !btnExpCaja.contains(e.target)) {
                cerrarMenuExpCaja();
              }
            };
            window._cjExpKeydown = function (e) {
              if (e.key === 'Escape') cerrarMenuExpCaja();
            };
            document.addEventListener('click', window._cjExpOutsideClick);
            document.addEventListener('keydown', window._cjExpKeydown);
          }

          enlazarFechasCaja();
          aplicarFiltroTurnos(1);

          document.querySelectorAll('.denom-ct').forEach(i => {
              if (i.dataset.cjDenomBound) return;
              i.dataset.cjDenomBound = '1';
              i.addEventListener('keydown', preventInvalidDenomKeys);
              i.addEventListener('paste', handleDenomPaste);
              i.addEventListener('input', function () { sanitizeDenomInput(this); recalcApertura(); });
              ['change', 'keyup'].forEach(evt => i.addEventListener(evt, recalcApertura));
          });

          document.querySelectorAll('.denom-ci').forEach(i => {
              if (i.dataset.cjDenomBound) return;
              i.dataset.cjDenomBound = '1';
              i.addEventListener('keydown', preventInvalidDenomKeys);
              i.addEventListener('paste', handleDenomPaste);
              i.addEventListener('input', function () { sanitizeDenomInput(this); recalcCierre(); });
              ['change', 'keyup'].forEach(evt => i.addEventListener(evt, recalcCierre));
          });

          const baseInput = document.getElementById('baseSiguiente');
          if (baseInput && !baseInput.dataset.cjBaseBound) {
            baseInput.dataset.cjBaseBound = '1';
            const validarBaseSig = function () {
              const val = parseFloat(baseInput.value);
              if (!isNaN(val) && val > MAX_BASE_APERTURA) {
                baseInput.value = String(MAX_BASE_APERTURA);
                mostrarAvisoCaja('cierre', `La base para el siguiente turno no puede superar $${MAX_BASE_APERTURA.toLocaleString('es-CO')}.`);
              }
              recalcCierre();
            };
            ['input', 'change'].forEach(evt => baseInput.addEventListener(evt, validarBaseSig));
          }

          // Confirmar Apertura con Validación Estricta
          const btnConfirmarConteo = document.getElementById('btnConfirmarConteo');
          if (btnConfirmarConteo) {
            btnConfirmarConteo.addEventListener('click', function() {
                ocultarAvisoCaja('conteo');

                const denoms = {};
                let monto = 0;
                let hasError = false;
                let errorMsg = '';

                document.querySelectorAll('.denom-ct').forEach(d => {
                    const valStr = String(d.value || '').trim();
                    const cant = parseInt(valStr, 10) || 0;
                    const val = parseInt(d.dataset.valor, 10) || 0;

                    if (valStr.includes('-') || isNaN(cant) || cant < 0 || /[^0-9]/.test(valStr)) {
                      hasError = true;
                      d.classList.add('border-danger');
                      errorMsg = 'No se permiten números negativos ni datos erróneos en el conteo.';
                    } else {
                      d.classList.remove('border-danger');
                      if (cant > 0) denoms[d.dataset.valor] = cant;
                      monto += cant * val;
                    }
                });

                if (monto < 0 || isNaN(monto)) {
                  hasError = true;
                  errorMsg = 'El monto calculado no puede ser negativo o erróneo.';
                }

                const baseEsp = obtenerBaseEsperadaCaja();
                const limiteMax = baseEsp > 0 ? baseEsp : 5000000;
                if (!hasError && baseEsp > 0 && monto !== baseEsp) {
                  hasError = true;
                  errorMsg = `Solo puedes abrir la caja con exactamente la base del turno anterior ($${baseEsp.toLocaleString('es-CO')}).`;
                } else if (!hasError && monto > limiteMax) {
                  hasError = true;
                  errorMsg = `La base inicial no puede superar el máximo permitido ($${limiteMax.toLocaleString('es-CO')}).`;
                }

                if (hasError) {
                  mostrarAvisoCaja('conteo', errorMsg);
                  return;
                }

                const obsEl = document.getElementById('ctObservacion');
                const obs = obsEl ? obsEl.value : '';

                btnConfirmarConteo.disabled = true;
                btnConfirmarConteo.innerHTML = '<i class="bi bi-hourglass-split me-2"></i> Abriendo turno...';

                fetch(obtenerConfigCaja().urlApertura, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-CSRFToken': obtenerConfigCaja().csrfToken,
                      'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: JSON.stringify({ monto_base: monto, observacion: obs, denominaciones: denoms })
                })
                .then(async r => {
                    const text = await r.text();
                    try {
                      return JSON.parse(text);
                    } catch(e) {
                      throw new Error('Respuesta inválida del servidor (' + r.status + '): ' + text.slice(0, 100));
                    }
                })
                .then(data => {
                    if (data.ok) {
                      window.location.reload();
                    } else {
                      btnConfirmarConteo.disabled = false;
                      btnConfirmarConteo.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Confirmar e iniciar turno';
                      mostrarAvisoCaja('conteo', data.error || 'Error al registrar apertura.');
                    }
                })
                .catch(err => {
                    console.error('Error al guardar apertura:', err);
                    btnConfirmarConteo.disabled = false;
                    btnConfirmarConteo.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Confirmar e iniciar turno';
                    mostrarAvisoCaja('conteo', 'Error al procesar la apertura de caja: ' + err.message);
                });
            });
          }

          // Confirmar Cierre con Validación Estricta
          const btnConfirmarCierre = document.getElementById('btnConfirmarCierre');
          if (btnConfirmarCierre) {
            btnConfirmarCierre.addEventListener('click', function() {
                ocultarAvisoCaja('cierre');

                let hasError = false;
                let errorMsg = '';
                const denoms = {};
                let totalContado = 0;

                document.querySelectorAll('.denom-ci').forEach(d => {
                    const valStr = String(d.value || '').trim();
                    const cant = parseInt(valStr, 10) || 0;
                    const val  = parseInt(d.dataset.valor, 10) || 0;

                    if (valStr.includes('-') || isNaN(cant) || cant < 0 || /[^0-9]/.test(valStr)) {
                      hasError = true;
                      d.classList.add('border-danger');
                      errorMsg = 'No se permiten números negativos ni datos erróneos en el arqueo o cierre.';
                    } else {
                      d.classList.remove('border-danger');
                      if (cant > 0) denoms[d.dataset.valor] = cant;
                      totalContado += cant * val;
                    }
                });

                const baseInput = document.getElementById('baseSiguiente');
                const baseStr = baseInput ? String(baseInput.value || '').trim() : '';
                if (baseStr.includes('-') || (baseStr !== '' && /[^0-9]/.test(baseStr))) {
                  hasError = true;
                  if (baseInput) baseInput.classList.add('border-danger');
                  errorMsg = 'El monto base para el siguiente turno no puede ser negativo ni contener datos erróneos.';
                } else if (baseInput) {
                  baseInput.classList.remove('border-danger');
                }

                if (hasError) {
                  mostrarAvisoCaja('cierre', errorMsg);
                  return;
                }

                const baseVal = parseInt(baseStr || 0, 10) || 0;
                const totalRetirado = Math.max(0, totalContado - (baseVal || 0));

                btnConfirmarCierre.disabled = true;
                btnConfirmarCierre.innerHTML = '<i class="bi bi-hourglass-split me-2"></i> Cerrando turno...';

                fetch(obtenerConfigCaja().urlCierre, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-CSRFToken': obtenerConfigCaja().csrfToken,
                      'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: JSON.stringify({
                        total_contado: totalContado,
                        total_retirado: totalRetirado,
                        monto_base_siguiente: baseVal || 0,
                        denominaciones: denoms
                    })
                })
                .then(async r => {
                    const text = await r.text();
                    try {
                      return JSON.parse(text);
                    } catch(e) {
                      throw new Error('Respuesta del servidor (' + r.status + '): ' + text.slice(0, 100));
                    }
                })
                .then(data => {
                    if (data.ok) {
                      window.location.reload();
                    } else {
                      btnConfirmarCierre.disabled = false;
                      btnConfirmarCierre.innerHTML = '<i class="bi bi-lock-fill me-1"></i> Confirmar y cerrar turno';
                      mostrarAvisoCaja('cierre', data.error || 'Error al registrar el cierre.');
                    }
                })
                .catch(err => {
                    console.error('Error al guardar cierre:', err);
                    btnConfirmarCierre.disabled = false;
                    btnConfirmarCierre.innerHTML = '<i class="bi bi-lock-fill me-1"></i> Confirmar y cerrar turno';
                    mostrarAvisoCaja('cierre', 'Error al procesar el cierre de caja: ' + err.message);
                });
            });
          }

          // Limpieza inicial al abrir modales
          const modalConteo = document.getElementById('modalConteo');
          if (modalConteo) {
            modalConteo.addEventListener('shown.bs.modal', function() {
                ocultarAvisoCaja('conteo');
                document.querySelectorAll('.denom-ct').forEach(i => {
                    i.value = '';
                    i.classList.remove('border-danger');
                });
                const obs = document.getElementById('ctObservacion');
                if (obs) obs.value = '';
                recalcApertura();
            });
          }

          const modalCierre = document.getElementById('modalCierre');
          if (modalCierre) {
            modalCierre.addEventListener('shown.bs.modal', function() {
                ocultarAvisoCaja('cierre');
                document.querySelectorAll('.denom-ci').forEach(i => {
                    i.value = '';
                    i.classList.remove('border-danger');
                });
                const baseInput = document.getElementById('baseSiguiente');
                if (baseInput) {
                  baseInput.value = '';
                  baseInput.classList.remove('border-danger');
                }
                recalcCierre();
            });
          }

          // Forzar apertura de modales
          document.querySelectorAll('[data-bs-target="#modalConteo"]').forEach(btn => {
              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  const mEl = document.getElementById('modalConteo');
                  if (mEl && window.bootstrap) {
                    const m = bootstrap.Modal.getOrCreateInstance(mEl);
                    m.show();
                  }
              });
          });

          document.querySelectorAll('[data-bs-target="#modalCierre"]').forEach(btn => {
              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  const mEl = document.getElementById('modalCierre');
                  if (mEl && window.bootstrap) {
                    const m = bootstrap.Modal.getOrCreateInstance(mEl);
                    m.show();
                  }
              });
          });
        }

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initCaja);
        } else {
          initCaja();
        }
        if (window._cjHtmxHandler) {
          document.body.removeEventListener('htmx:afterSettle', window._cjHtmxHandler);
          document.body.removeEventListener('htmx:load', window._cjHtmxHandler);
        }
        window._cjHtmxHandler = function() {
          if (document.getElementById('seccionHistorialCaja')) initCaja();
        };
        document.body.addEventListener('htmx:afterSettle', window._cjHtmxHandler);
        document.body.addEventListener('htmx:load', window._cjHtmxHandler);
    })();
