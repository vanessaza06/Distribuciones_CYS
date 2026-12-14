/* Interacciones y DataTables para Devoluciones (Clientes y Proveedores) */
(function() {
    if (window.jQuery && jQuery.fn.dataTable) {
      jQuery.fn.dataTable.ext.errMode = 'none';
    }

    // Asegurar disponibilidad del helper de exportación unificado
    if (typeof window.cysCrearDropdownExportar !== 'function') {
      window.cysCrearDropdownExportar = function(dt, containerOrId) {
        if (!dt) return;
        var container = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
        if (!container) return;

        var api = (typeof dt.button === 'function') ? dt : (window.jQuery && jQuery.fn && jQuery.fn.dataTable ? jQuery(dt).DataTable() : null);
        if (!api || typeof api.button !== 'function') return;

        if (!api._buttons || (typeof api.buttons === 'function' && api.buttons().count() === 0)) {
          var initOptions = (typeof api.init === 'function') ? api.init() : null;
          if (initOptions && initOptions.buttons && window.DataTable && window.DataTable.Buttons) {
            try { new window.DataTable.Buttons(api, initOptions.buttons); } catch (e) {}
          }
        }

        try {
          if (typeof api.buttons === 'function') {
            var dtBtns = api.buttons().container();
            if (dtBtns && dtBtns.length) {
              dtBtns.remove();
            }
          }
          var extraBtns = container.querySelectorAll('.dt-buttons, .cys-dt-btn-excel, .cys-dt-btn-pdf');
          extraBtns.forEach(function(el) { el.remove(); });
        } catch (eBtns) {}

        var btnPdf = container.querySelector('[data-cys-export="pdf"]');
        var btnExcel = container.querySelector('[data-cys-export="excel"]');

        function dispararExport(tipo) {
          var isPdf = (tipo === 'pdf');
          var primaryClass = isPdf ? '.cys-dt-btn-pdf' : '.cys-dt-btn-excel';
          var fallbackClass = isPdf ? '.buttons-pdf' : '.buttons-excel';

          try {
            var b = api.button(primaryClass);
            if (b && b.length) { b.trigger(); return; }
          } catch (e1) {}

          try {
            var b2 = api.button(fallbackClass);
            if (b2 && b2.length) { b2.trigger(); return; }
          } catch (e2) {}

          try {
            if (typeof api.buttons === 'function') {
              var btns = api.buttons();
              var count = (typeof btns.count === 'function') ? btns.count() : (btns.length || 0);
              for (var i = 0; i < count; i++) {
                var singleBtn = api.button(i);
                var node = singleBtn.node();
                if (node) {
                  var cls = (node.className || '').toLowerCase();
                  var txt = (node.textContent || '').toLowerCase();
                  if (isPdf && (cls.indexOf('pdf') !== -1 || txt.indexOf('pdf') !== -1)) {
                    singleBtn.trigger(); return;
                  }
                  if (!isPdf && (cls.indexOf('excel') !== -1 || txt.indexOf('excel') !== -1)) {
                    singleBtn.trigger(); return;
                  }
                }
              }
              if (count >= 2) {
                api.button(isPdf ? 1 : 0).trigger();
                return;
              }
            }
          } catch (e3) {
            console.error('Error al exportar ' + tipo, e3);
          }
        }

        if (btnPdf && !btnPdf.dataset.cysExportBound) {
          btnPdf.dataset.cysExportBound = 'true';
          btnPdf.addEventListener('click', function(e) {
              e.preventDefault();
              dispararExport('pdf');
          });
        }

        if (btnExcel && !btnExcel.dataset.cysExportBound) {
          btnExcel.dataset.cysExportBound = 'true';
          btnExcel.addEventListener('click', function(e) {
              e.preventDefault();
              dispararExport('excel');
          });
        }
      };
    }

    // Helper seguro para dropdown unificado de exportar
    var renderExportDropdown = function(dt, containerOrId) {
      if (typeof window.cysCrearDropdownExportar === 'function') {
        window.cysCrearDropdownExportar(dt, containerOrId);
      }
    };

    // Select con buscador (clase .dev-searchable)
    function initSearchableSelects() {
      document.querySelectorAll('select.dev-searchable').forEach(function(sel) {
          if (sel.dataset.ssReady) return;
          sel.dataset.ssReady = '1';
          sel.tabIndex = -1;

          const wrap = document.createElement('div');
          wrap.className = 'dev-ss';
          sel.parentNode.insertBefore(wrap, sel);
          wrap.appendChild(sel);

          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'dev-ss__input';
          input.autocomplete = 'off';
          input.placeholder = sel.dataset.placeholder || 'Buscar...';
          const list = document.createElement('ul');
          list.className = 'dev-ss__list';
          wrap.append(input, list);

          const options = [...sel.options].filter(function(o) { return o.value; });
          let active = -1;

          function norm(t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
          function close() { wrap.classList.remove('is-open'); active = -1; }
          function choose(opt) {
            sel.value = opt.value;
            input.value = opt.textContent.trim();
            input.classList.remove('is-invalid');
            sel.classList.remove('is-invalid');
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            close();
          }
          function render() {
            const q = norm(input.value.trim());
            list.innerHTML = '';
            const found = options.filter(function(o) { return norm(o.textContent).indexOf(q) !== -1; });
            found.forEach(function(o) {
                const li = document.createElement('li');
                li.className = 'dev-ss__item';
                li.textContent = o.textContent.trim();
                li.addEventListener('mousedown', function(e) { e.preventDefault(); choose(o); });
                list.appendChild(li);
            });
            if (!found.length) {
              const li = document.createElement('li');
              li.className = 'dev-ss__empty';
              li.textContent = 'Sin resultados';
              list.appendChild(li);
            }
            active = -1;
            wrap.classList.add('is-open');
          }
          function move(dir) {
            const items = [...list.querySelectorAll('.dev-ss__item')];
            if (!items.length) return;
            active = (active + dir + items.length) % items.length;
            items.forEach(function(it, i) { it.classList.toggle('is-active', i === active); });
            items[active].scrollIntoView({ block: 'nearest' });
          }

          input.addEventListener('focus', function() { input.select(); render(); });
          input.addEventListener('input', function() { sel.value = ''; render(); });
          input.addEventListener('keydown', function(e) {
              if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
              else if (e.key === 'Enter') {
                const items = list.querySelectorAll('.dev-ss__item');
                if (wrap.classList.contains('is-open') && items.length) {
                  e.preventDefault();
                  items[active >= 0 ? active : 0].dispatchEvent(new MouseEvent('mousedown'));
                }
              } else if (e.key === 'Escape') { close(); }
          });
          input.addEventListener('blur', function() {
              close();
              const cur = options.find(function(o) { return o.value === sel.value; });
              input.value = cur ? cur.textContent.trim() : '';
          });

      });
    }

    // Paginación centrada para la lista de ventas del Paso 1 (mismo diseño que Ventas)
    function initPaginacionVentasDevolucion() {
      const lista = document.getElementById('devSalesList') || document.querySelector('.dev-sales-list');
      const pagBox = document.getElementById('devSalesPagination');
      if (!lista || !pagBox) return;

      const items = [...lista.querySelectorAll('.dev-sale-option')];
      const buscador = document.getElementById('devSalesBuscar');
      const sinResultados = document.getElementById('devSalesEmpty');
      let visibles = items.slice();
      let total = items.length;
      if (!total) {
        if (buscador) buscador.closest('.dev-sales-search')?.classList.add('d-none');
        pagBox.textContent = '';
        pagBox.classList.add('d-none');
        return;
      }

      if (lista.dataset.pagReady === '1' && pagBox.children.length > 0) return;
      lista.dataset.pagReady = '1';

      const POR_PAGINA = 5;
      let totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
      const idxChecked = items.findIndex(function(item) {
          const radio = item.querySelector('input[type="radio"]');
          return radio && radio.checked;
      });
      let paginaActual = idxChecked >= 0 ? Math.floor(idxChecked / POR_PAGINA) + 1 : 1;

      function crearBoton(texto, titulo, deshabilitado, activo, onClick) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cys-list-pagination__btn' + (activo ? ' active' : '');
        btn.textContent = texto;
        if (titulo) btn.title = titulo;
        btn.disabled = Boolean(deshabilitado);
        if (activo) btn.setAttribute('aria-current', 'page');
        if (!deshabilitado && !activo && typeof onClick === 'function') {
          btn.addEventListener('click', onClick);
        }
        return btn;
      }

      // Texto normalizado (sin tildes, minúsculas) para buscar
      function normalizar(txt) {
        return String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      }

      function filtrar() {
        const q = normalizar(buscador ? buscador.value.trim() : '');
        visibles = items.filter(function(item) {
            if (!q) return true;
            return normalizar(item.textContent).indexOf(q) !== -1;
        });
        total = visibles.length;
        totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
        paginaActual = 1;
        renderizar();
      }

      if (buscador) {
        buscador.addEventListener('input', filtrar);
        buscador.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); filtrar(); }
        });
        // Al pulsar "Cancelar" (reset del formulario) se limpia también la búsqueda
        if (buscador.form) {
          buscador.form.addEventListener('reset', function() { setTimeout(filtrar, 0); });
        }
      }

      function renderizar() {
        const inicio = (paginaActual - 1) * POR_PAGINA;
        const fin = Math.min(inicio + POR_PAGINA, total);

        items.forEach(function(item) { item.classList.add('d-none'); });
        visibles.forEach(function(item, idx) {
            item.classList.toggle('d-none', idx < inicio || idx >= fin);
        });

        if (sinResultados) sinResultados.classList.toggle('d-none', total > 0);

        if (typeof window.cysCleanTooltips === 'function') {
          window.cysCleanTooltips();
        }

        pagBox.textContent = '';
        if (!total) {
          pagBox.classList.add('d-none');
          return;
        }
        pagBox.classList.remove('d-none');

        const bar = document.createElement('div');
        bar.className = 'cys-list-pagination__bar';

        bar.appendChild(crearBoton('«', 'Primera página', paginaActual === 1, false, function() {
              paginaActual = 1; renderizar();
        }));
        bar.appendChild(crearBoton('‹', 'Página anterior', paginaActual === 1, false, function() {
              paginaActual = Math.max(1, paginaActual - 1); renderizar();
        }));

        // Ventana compacta de hasta 5 números de página
        const maxBotones = 5;
        let pIni = Math.max(1, paginaActual - Math.floor(maxBotones / 2));
        let pFin = Math.min(totalPaginas, pIni + maxBotones - 1);
        if (pFin - pIni + 1 < maxBotones) {
          pIni = Math.max(1, pFin - maxBotones + 1);
        }
        for (let p = pIni; p <= pFin; p++) {
          (function(num) {
              bar.appendChild(crearBoton(String(num), 'Página ' + num, false, num === paginaActual, function() {
                    paginaActual = num; renderizar();
              }));
          })(p);
        }

        bar.appendChild(crearBoton('›', 'Página siguiente', paginaActual === totalPaginas, false, function() {
              paginaActual = Math.min(totalPaginas, paginaActual + 1); renderizar();
        }));
        bar.appendChild(crearBoton('»', 'Última página', paginaActual === totalPaginas, false, function() {
              paginaActual = totalPaginas; renderizar();
        }));

        const info = document.createElement('p');
        info.className = 'cys-list-pagination__info';
        info.textContent = 'Mostrando ' + (inicio + 1) + ' a ' + fin + ' de ' + total + ' ventas';

        pagBox.append(info, bar);
      }

      renderizar();
    }

    function initDevolucionesPage() {
      const devPage = document.querySelector('.dev-page');
      if (!devPage) return;
      if (devPage.dataset.devInit === '1') return;
      devPage.dataset.devInit = '1';

      initSearchableSelects();
      initPaginacionVentasDevolucion();
      // 1. Lógica del formulario de pasos (si existe)
      const form = document.getElementById('formDevoluciones');
      if (form) {
        const productChecks = [...form.querySelectorAll('.dev-product-check')];
        productChecks.forEach((check) => {
            const quantity = form.querySelector(`[name="cantidad_devolucion_${check.value}"]`);
            if (!quantity) return;

            quantity.disabled = !check.checked;
            check.addEventListener('change', () => {
                quantity.disabled = !check.checked;
                if (check.checked && Number(quantity.value) < 1) quantity.value = 1;
            });
        });

        form.addEventListener('submit', (event) => {
            const nextAction = event.submitter?.value !== 'atras';
            if (!nextAction) return;

            if (productChecks.length && !productChecks.some((check) => check.checked)) {
              event.preventDefault();
              if (typeof window.cysNotificar === 'function') {
                window.cysNotificar('Selecciona al menos un producto para continuar.', 'warning');
              } else {
                window.alert('Selecciona al menos un producto para continuar.');
              }
            }
        });
      }

      // 1b. Devoluciones a proveedores: proveedor → compra → producto → cantidad
      const formProv = document.getElementById('formDevolucionProveedor');
      if (formProv && !formProv.dataset.ready) {
        formProv.dataset.ready = '1';
        const provSelect = document.getElementById('id_devprov_proveedor');
        const compraSelect = document.getElementById('id_devprov_compra');
        const compraHint = document.getElementById('devprovCompraHint');
        const itemsBox = document.getElementById('devprovItems');
        const detalleInput = document.getElementById('id_devprov_detalle');
        const cantInput = document.getElementById('id_devprov_cantidad');
        const stockHint = document.getElementById('devprovStockHint');
        const totalEl = document.getElementById('devprovTotal');
        const fmt = new Intl.NumberFormat('es-CO');
        const urlBase = '/devoluciones/proveedor/';
        let compras = [];
        let itemSel = null;

        function esc(t) {
          const d = document.createElement('div');
          d.textContent = t == null ? '' : t;
          return d.innerHTML;
        }

        function actualizarTotal() {
          const c = parseInt(cantInput.value, 10) || 0;
          const p = itemSel ? itemSel.precio : 0;
          totalEl.textContent = '$' + fmt.format(Math.round(c * p));
        }

        function limpiarItem(msg) {
          itemSel = null;
          detalleInput.value = '';
          cantInput.disabled = true;
          cantInput.removeAttribute('max');
          stockHint.textContent = 'Selecciona un producto de la compra.';
          stockHint.classList.remove('is-warn');
          itemsBox.innerHTML = '<div class="dev-items__empty">' + esc(msg) + '</div>';
          actualizarTotal();
        }

        function pintarItems(compra) {
          itemSel = null;
          detalleInput.value = '';
          cantInput.disabled = true;
          actualizarTotal();
          if (!compra.items.length) { limpiarItem('Esta compra no tiene productos.'); return; }
          let html = '<table class="table dev-table align-middle mb-0"><thead><tr>' +
          '<th></th><th>Producto</th><th class="text-center">Comprada</th>' +
          '<th class="text-center">Ya devuelta</th><th class="text-center">Disponible</th>' +
          '<th class="text-end">Precio</th></tr></thead><tbody>';
          compra.items.forEach(function(it) {
              const ok = compra.devolvible && it.disponible > 0;
              html += '<tr class="' + (ok ? 'dev-item-row' : 'is-unavailable') + '" data-id="' + it.detalle_id + '">' +
              '<td><input type="radio" name="_item" class="form-check-input" ' + (ok ? '' : 'disabled') + '></td>' +
              '<td><strong>' + esc(it.producto) + '</strong>' + (it.lote ? '<small class="d-block text-muted">Lote ' + esc(it.lote) + '</small>' : '') + '</td>' +
              '<td class="text-center">' + it.comprada + '</td>' +
              '<td class="text-center">' + it.devuelta + '</td>' +
              '<td class="text-center"><strong>' + it.disponible + '</strong></td>' +
              '<td class="text-end dev-money">$' + fmt.format(Math.round(it.precio)) + '</td></tr>';
          });
          html += '</tbody></table>';
          itemsBox.innerHTML = html;

          itemsBox.querySelectorAll('.dev-item-row').forEach(function(row) {
              row.addEventListener('click', function() {
                  const it = compra.items.find(function(x) { return String(x.detalle_id) === row.dataset.id; });
                  if (!it) return;
                  itemSel = it;
                  detalleInput.value = it.detalle_id;
                  itemsBox.querySelectorAll('tr').forEach(function(r) { r.classList.remove('is-selected'); });
                  row.classList.add('is-selected');
                  row.querySelector('input').checked = true;
                  itemsBox.classList.remove('is-invalid');
                  cantInput.disabled = false;
                  cantInput.max = it.disponible;
                  cantInput.value = Math.min(parseInt(cantInput.value, 10) || 1, it.disponible) || 1;
                  stockHint.textContent = 'Puedes devolver hasta ' + it.disponible + ' unidades (de ' + it.comprada + ' compradas).';
                  stockHint.classList.remove('is-warn');
                  actualizarTotal();
              });
          });
        }

        async function cargarCompras() {
          compras = [];
          compraSelect.innerHTML = '<option value="">Cargando compras...</option>';
          compraSelect.disabled = true;
          compraHint.textContent = '';
          limpiarItem('Elige una compra para ver sus productos.');
          if (!provSelect.value) {
            compraSelect.innerHTML = '<option value="">Primero elige un proveedor</option>';
            return;
          }
          try {
            const r = await fetch(urlBase + encodeURIComponent(provSelect.value) + '/compras/', { credentials: 'same-origin' });
            compras = (await r.json()).compras || [];
          } catch (err) {
            compraSelect.innerHTML = '<option value="">No se pudieron cargar las compras</option>';
            return;
          }
          if (!compras.length) {
            compraSelect.innerHTML = '<option value="">Este proveedor no tiene compras</option>';
            compraHint.textContent = 'No hay compras registradas a este proveedor.';
            compraHint.classList.add('is-warn');
            return;
          }
          compraHint.classList.remove('is-warn');
          compraSelect.innerHTML = '<option value="">-- Selecciona una compra --</option>' + compras.map(function(c) {
              return '<option value="' + c.id + '">Compra #' + c.id + ' · ' + c.fecha + ' · $' + fmt.format(Math.round(c.valor)) +
              ' · ' + esc(c.estado_label) + (c.devolvible ? '' : ' (no recibida)') + '</option>';
          }).join('');
          compraSelect.disabled = false;
        }

        provSelect.addEventListener('change', cargarCompras);
        compraSelect.addEventListener('change', function() {
            const c = compras.find(function(x) { return String(x.id) === compraSelect.value; });
            compraHint.classList.remove('is-warn');
            compraHint.textContent = '';
            if (!c) { limpiarItem('Elige una compra para ver sus productos.'); return; }
            if (!c.devolvible) {
              compraHint.textContent = 'Esta compra aún no fue recibida; solo se devuelve mercancía recibida.';
              compraHint.classList.add('is-warn');
            }
            pintarItems(c);
        });
        cantInput.addEventListener('input', actualizarTotal);

        actualizarTotal();
      }

      // 2. Acordeón de Historial de Clientes
      const historyToggle = document.getElementById('devHistoryToggle');
      const historyBody = document.getElementById('devHistoryBody');

      if (historyToggle && historyBody) {
        // Remover listener previo clonando o limpiando
        historyToggle.onclick = function() {
          const isOpen = !historyBody.classList.contains('d-none');
          historyBody.classList.toggle('d-none', isOpen);
          historyToggle.setAttribute('aria-expanded', String(!isOpen));
          if (!isOpen) {
            const $tbl = window.jQuery && jQuery('#tablaDevoluciones');
            if ($tbl && $tbl.length && jQuery.fn.DataTable && jQuery.fn.DataTable.isDataTable($tbl)) {
              ajustarAnchoTabla($tbl.DataTable());
            } else {
              initTablaDevolucionesClientes();
            }
          }
        };
      }

      // Botones de impresión (para comprobantes y detalles)
      document.querySelectorAll('.btn-print, .btn-print-action, #btnImprimirComprobante').forEach(function(btn) {
          btn.onclick = function(e) {
            e.preventDefault();
            window.print();
          };
      });

      // Inicializar menú de acciones (⋯), exportaciones y ambas tablas
      initAccionesDropdownDev();
      initExportarDevoluciones();
      initTablaDevolucionesClientes();
      initTablaDevolucionesProveedor();
    }

    function initExportarDevoluciones() {
      document.querySelectorAll('[data-dev-export-scope]').forEach(function(container) {
          const scope = container.dataset.devExportScope || 'cliente';
          container.querySelectorAll('[data-dev-export]').forEach(function(btn) {
              if (btn.dataset.devExportBound) return;
              btn.dataset.devExportBound = 'true';
              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  const tipo = btn.dataset.devExport;
                  const params = new URLSearchParams();
                  params.set('tab', scope);
                  params.set('export', tipo);

                  if (scope === 'proveedor') {
                    const q = (document.getElementById('filtroProvTexto') || {}).value || '';
                    const desde = (document.getElementById('filtroProvDesde') || {}).value || '';
                    const hasta = (document.getElementById('filtroProvHasta') || {}).value || '';
                    const estado = (document.getElementById('filtroProvEstado') || {}).value || 'todos';
                    const solucion = (document.getElementById('filtroProvSolucion') || {}).value || 'todos';
                    if (q.trim()) params.set('q', q.trim());
                    if (desde) params.set('desde', desde);
                    if (hasta) params.set('hasta', hasta);
                    if (estado && estado !== 'todos') params.set('estado', estado);
                    if (solucion && solucion !== 'todos') params.set('solucion', solucion);
                  } else {
                    const q = (document.getElementById('filtroCliTexto') || {}).value || '';
                    const desde = (document.getElementById('filtroCliDesde') || {}).value || '';
                    const hasta = (document.getElementById('filtroCliHasta') || {}).value || '';
                    const solucion = (document.getElementById('filtroCliSolucion') || {}).value || 'todos';
                    if (q.trim()) params.set('q', q.trim());
                    if (desde) params.set('desde', desde);
                    if (hasta) params.set('hasta', hasta);
                    if (solucion && solucion !== 'todos') params.set('solucion', solucion);
                  }

                  const url = window.location.pathname + '?' + params.toString();
                  if (tipo === 'imprimir') {
                    window.open(url, '_blank');
                  } else {
                    window.location.href = url;
                  }
              });
          });
      });
    }

    function cerrarMenusDev() {
      document.querySelectorAll('.dev-page .dd-menu.open').forEach(function(m) { m.classList.remove('open'); });
      document.querySelectorAll('.dev-page .dd-btn[aria-expanded="true"]').forEach(function(b) { b.setAttribute('aria-expanded', 'false'); });
    }

    function initAccionesDropdownDev() {
      if (window._cysDevDdBound) return;
      window._cysDevDdBound = true;

      document.addEventListener('click', function(e) {
          const btn = e.target.closest('.dev-page .dd-btn');
          if (btn) {
            e.stopPropagation();
            const wrap = btn.closest('.dd-wrap');
            const menu = wrap && wrap.querySelector('.dd-menu');
            if (!menu) return;
            const yaAbierto = menu.classList.contains('open');
            cerrarMenusDev();
            if (!yaAbierto) {
              menu.classList.add('open');
              btn.setAttribute('aria-expanded', 'true');
              const rect = btn.getBoundingClientRect();
              const menuH = menu.offsetHeight || 150;
              let top = rect.bottom + 4;
              if (top + menuH > window.innerHeight - 8 && rect.top - menuH - 4 > 8) {
                top = rect.top - menuH - 4;
              }
              menu.style.top = top + 'px';
              menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
            }
            return;
          }

          if (e.target.closest('.dev-page .dd-item')) {
            setTimeout(cerrarMenusDev, 0);
            return;
          }

          if (!e.target.closest('.dd-wrap')) {
            cerrarMenusDev();
          }
      });

      window.addEventListener('scroll', cerrarMenusDev, true);
      window.addEventListener('resize', cerrarMenusDev);
      document.addEventListener('keydown', function(e) {
          if (e.key === 'Escape') cerrarMenusDev();
      });
    }

    // Recalcula columnas para que la tabla ocupe todo el ancho disponible
    function ajustarAnchoTabla(api) {
      const ajustar = function() {
        try {
          api.columns.adjust();
          if (api.responsive) api.responsive.recalc();
        } catch (e) {}
      };
      setTimeout(ajustar, 0);
      jQuery(window).off('resize.devAncho' + api.table().node().id)
      .on('resize.devAncho' + api.table().node().id, ajustar);
    }

    // Normaliza texto para búsqueda sin sensibilidad a tildes ni mayúsculas
    function normTextoDev(txt) {
      return String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    }

    // Limpia cualquier wrapper residual de DataTables (evita paginación duplicada en HTMX/bfcache)
    function limpiarWrapperDataTable($table) {
      if (!$table || !$table.length) return;
      if (jQuery.fn.DataTable && jQuery.fn.DataTable.isDataTable($table)) {
        $table.DataTable().destroy();
      }
      const wrapper = $table[0].closest('.dt-container');
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.insertBefore($table[0], wrapper);
        wrapper.remove();
      }
    }

    // 3. Tabla Devoluciones Clientes (#tablaDevoluciones) — igual a Compras
    function initTablaDevolucionesClientes() {
      if (!window.jQuery || !jQuery.fn.DataTable) return;
      const $table = jQuery('#tablaDevoluciones');
      if (!$table.length) return;

      limpiarWrapperDataTable($table);

      const dt = $table.DataTable({
          responsive: true,
          autoWidth: false,
          paging: true,
          pageLength: 10,
          searching: true,
          lengthChange: false,
          info: true,
          ordering: true,
          order: [[5, 'desc']],
          columnDefs: [{ targets: [6], orderable: false, searchable: false }],
          language: {
            info: 'Mostrando _START_ a _END_ de _TOTAL_ devoluciones',
            infoEmpty: 'Mostrando 0 a 0 de 0 devoluciones',
            infoFiltered: '(filtrado de _MAX_ totales)',
            search: 'Buscar devolución:',
            emptyTable: 'No hay devoluciones registradas.',
            zeroRecords: 'Sin resultados para tu búsqueda.',
            paginate: { first: '«', previous: '‹', next: '›', last: '»' }
          },
          layout: {
            topStart: null,
            topEnd: null,
            bottomStart: 'info',
            bottomEnd: 'paging'
          }
      });

      dt.on('draw.dt', cerrarMenusDev);
      ajustarAnchoTabla(dt);

      if (!window._cysDevCliExtSearchBound) {
        window._cysDevCliExtSearchBound = true;
        jQuery.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
            if (settings.sTableId !== 'tablaDevoluciones') return true;
            const rowNode = settings.aoData[dataIndex] && settings.aoData[dataIndex].nTr;
            if (!rowNode) return true;

            const txtEl = document.getElementById('filtroCliTexto');
            const desdeEl = document.getElementById('filtroCliDesde');
            const hastaEl = document.getElementById('filtroCliHasta');
            const solEl = document.getElementById('filtroCliSolucion');

            const q = normTextoDev(txtEl ? txtEl.value : '');
            const desde = (desdeEl ? desdeEl.value : '').trim();
            const hasta = (hastaEl ? hastaEl.value : '').trim();
            const sol = (solEl ? solEl.value : 'todos').trim().toLowerCase();

            const fechaRow = (rowNode.getAttribute('data-fecha') || '').trim();
            const solRow = (rowNode.getAttribute('data-solucion') || '').trim().toLowerCase();

            if (q) {
              const textoFila = normTextoDev(rowNode.textContent);
              if (textoFila.indexOf(q) === -1) return false;
            }
            if (desde && (!fechaRow || fechaRow < desde)) return false;
            if (hasta && (!fechaRow || fechaRow > hasta)) return false;
            if (sol && sol !== 'todos' && solRow !== sol) return false;
            return true;
        });
      }

      const txt = document.getElementById('filtroCliTexto');
      const btnBuscar = document.getElementById('dev-cli-btn-buscar');
      const desdeEl = document.getElementById('filtroCliDesde');
      const hastaEl = document.getElementById('filtroCliHasta');
      const solEl = document.getElementById('filtroCliSolucion');
      const btnLimpiar = document.getElementById('dev-cli-btn-limpiar');

      const aplicarFiltrosCli = function() { dt.draw(); };

      if (txt) {
        txt.oninput = aplicarFiltrosCli;
        txt.onkeydown = function(e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            aplicarFiltrosCli();
          }
        };
      }
      if (btnBuscar) {
        btnBuscar.onclick = aplicarFiltrosCli;
      }
      [desdeEl, hastaEl].forEach(function(el) {
          if (el) {
            el.onchange = aplicarFiltrosCli;
            el.oninput = aplicarFiltrosCli;
          }
      });
      if (solEl) {
        solEl.onchange = aplicarFiltrosCli;
      }
      if (btnLimpiar) {
        btnLimpiar.onclick = function() {
          if (txt) txt.value = '';
          if (desdeEl) desdeEl.value = '';
          if (hastaEl) hastaEl.value = '';
          if (solEl) solEl.value = 'todos';
          dt.search('').draw();
        };
      }

      if ((txt && txt.value.trim()) || (desdeEl && desdeEl.value) || (hastaEl && hastaEl.value) || (solEl && solEl.value !== 'todos')) {
        dt.draw();
      }

      const exportContainer = document.getElementById('cys-dt-export-devoluciones');
      if (exportContainer) {
        renderExportDropdown(dt, exportContainer);
      }
    }

    // 4. Tabla Devoluciones Proveedor (#tablaDevolucionesProveedor) — igual a Compras
    function initTablaDevolucionesProveedor() {
      if (!window.jQuery || !jQuery.fn.DataTable) return;
      const $tableProv = jQuery('#tablaDevolucionesProveedor');
      if (!$tableProv.length) return;

      limpiarWrapperDataTable($tableProv);

      const dtProv = $tableProv.DataTable({
          responsive: true,
          autoWidth: false,
          paging: true,
          pageLength: 10,
          searching: true,
          lengthChange: false,
          info: true,
          ordering: true,
          order: [[0, 'desc']],
          columnDefs: [{ targets: [8], orderable: false, searchable: false }],
          language: {
            info: 'Mostrando _START_ a _END_ de _TOTAL_ devoluciones',
            infoEmpty: 'Mostrando 0 a 0 de 0 devoluciones',
            infoFiltered: '(filtrado de _MAX_ totales)',
            search: 'Buscar devolución proveedor:',
            emptyTable: 'No hay devoluciones a proveedores registradas.',
            zeroRecords: 'Sin resultados para tu búsqueda.',
            paginate: { first: '«', previous: '‹', next: '›', last: '»' }
          },
          layout: {
            topStart: null,
            topEnd: null,
            bottomStart: 'info',
            bottomEnd: 'paging'
          }
      });

      dtProv.on('draw.dt', cerrarMenusDev);
      ajustarAnchoTabla(dtProv);

      if (!window._cysDevProvExtSearchBound) {
        window._cysDevProvExtSearchBound = true;
        jQuery.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
            if (settings.sTableId !== 'tablaDevolucionesProveedor') return true;
            const rowNode = settings.aoData[dataIndex] && settings.aoData[dataIndex].nTr;
            if (!rowNode) return true;

            const txtEl = document.getElementById('filtroProvTexto');
            const desdeEl = document.getElementById('filtroProvDesde');
            const hastaEl = document.getElementById('filtroProvHasta');
            const estadoEl = document.getElementById('filtroProvEstado');
            const solEl = document.getElementById('filtroProvSolucion');

            const q = normTextoDev(txtEl ? txtEl.value : '');
            const desde = (desdeEl ? desdeEl.value : '').trim();
            const hasta = (hastaEl ? hastaEl.value : '').trim();
            const estado = (estadoEl ? estadoEl.value : 'todos').trim().toLowerCase();
            const sol = (solEl ? solEl.value : 'todos').trim().toLowerCase();

            const fechaRow = (rowNode.getAttribute('data-fecha') || '').trim();
            const estadoRow = (rowNode.getAttribute('data-estado') || '').trim().toLowerCase();
            const solRow = (rowNode.getAttribute('data-solucion') || '').trim().toLowerCase();

            if (q) {
              const textoFila = normTextoDev(rowNode.textContent);
              if (textoFila.indexOf(q) === -1) return false;
            }
            if (desde && (!fechaRow || fechaRow < desde)) return false;
            if (hasta && (!fechaRow || fechaRow > hasta)) return false;
            if (estado && estado !== 'todos' && estadoRow !== estado) return false;
            if (sol && sol !== 'todos' && solRow !== sol) return false;
            return true;
        });
      }

      const txt = document.getElementById('filtroProvTexto');
      const btnBuscar = document.getElementById('dev-prov-btn-buscar');
      const desdeEl = document.getElementById('filtroProvDesde');
      const hastaEl = document.getElementById('filtroProvHasta');
      const estEl = document.getElementById('filtroProvEstado');
      const solEl = document.getElementById('filtroProvSolucion');
      const btnLimpiar = document.getElementById('dev-prov-btn-limpiar');

      const aplicarFiltrosProv = function() { dtProv.draw(); };

      if (txt) {
        txt.oninput = aplicarFiltrosProv;
        txt.onkeydown = function(e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            aplicarFiltrosProv();
          }
        };
      }
      if (btnBuscar) {
        btnBuscar.onclick = aplicarFiltrosProv;
      }
      [desdeEl, hastaEl].forEach(function(el) {
          if (el) {
            el.onchange = aplicarFiltrosProv;
            el.oninput = aplicarFiltrosProv;
          }
      });
      [estEl, solEl].forEach(function(el) {
          if (el) el.onchange = aplicarFiltrosProv;
      });
      if (btnLimpiar) {
        btnLimpiar.onclick = function() {
          if (txt) txt.value = '';
          if (desdeEl) desdeEl.value = '';
          if (hastaEl) hastaEl.value = '';
          if (estEl) estEl.value = 'todos';
          if (solEl) solEl.value = 'todos';
          dtProv.search('').draw();
        };
      }

      if ((txt && txt.value.trim()) || (desdeEl && desdeEl.value) || (hastaEl && hastaEl.value) || (estEl && estEl.value !== 'todos') || (solEl && solEl.value !== 'todos')) {
        dtProv.draw();
      }

      const contProv = document.getElementById('cys-dt-export-dev-proveedor');
      if (contProv) {
        renderExportDropdown(dtProv, contProv);
      }
    }

    // Exponer globalmente
    window.initDevolucionesTables = initDevolucionesPage;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDevolucionesPage);
    } else {
      initDevolucionesPage();
    }

    if (document.body && !window._cysDevHtmxBound) {
      window._cysDevHtmxBound = true;
      document.body.addEventListener('htmx:afterSettle', function() {
          if (typeof window.initDevolucionesTables === 'function') {
            window.initDevolucionesTables();
          }
      });
    }
})();
