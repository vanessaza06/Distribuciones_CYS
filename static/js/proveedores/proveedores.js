// Inicializar gráficas
function initializeCharts() {
  const colores = {
    principal: '#4DA8DA',
    secundario: '#00C9A7',
    terciario: '#CF9C48',
    cuartario: '#9B59B6',
    quinto: '#22D3EE'
  };

  const gastosLabels = window.gastosLabels || [];
  const gastosData = window.gastosData || [];
  const gastosPorcentajes = window.gastosPorcentajes || [];

  const coloresGraficos = [
    colores.principal,
    colores.secundario,
    colores.terciario,
    colores.cuartario,
    colores.quinto
  ];

  // Gráfico de pastel: Gastos por proveedor
  const ctxGastosProveedor = document.getElementById('chartGastosProveedor');
  if (ctxGastosProveedor && gastosLabels.length > 0) {
    const gastosLabelsConPorcentaje = gastosLabels.map((label, idx) =>
      `${label} - ${gastosPorcentajes[idx]}%`
    );

    new Chart(ctxGastosProveedor, {
        type: 'doughnut',
        data: {
          labels: gastosLabelsConPorcentaje,
          datasets: [{
              data: gastosData,
              backgroundColor: coloresGraficos.slice(0, gastosLabels.length),
              borderColor: '#011936',
              borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: '#FFFFFF',
                padding: 15,
                font: {
                  size: 12,
                  weight: 'bold'
                }
              }
            }
          }
        }
    });
  }
}

/* ── Exportación desde el servidor (Excel / PDF / Imprimir) ──────────────────
Llama a esta misma URL con ?export=excel|pdf|imprimir y la vista
lista_proveedores genera el archivo con el diseño de Marcas, aplicando los
mismos filtros que el usuario tiene en pantalla (q, nit, tipo, estado).

Se usa UN solo listener delegado en document (fase de captura):
· sobrevive a los reemplazos de DOM de htmx,
· se ejecuta antes que cualquier otro helper que quiera enlazar los botones. */
(function () {
    function valorFiltro(id) {
      var el = document.getElementById(id);
      return el ? (el.value || '').trim() : '';
    }

    function urlExportacion(tipo) {
      var params = new URLSearchParams(window.location.search);
      params.delete('page');

      var filtros = {
        q: valorFiltro('buscar-proveedores'),
        nit: valorFiltro('prov-f-nit'),
        tipo: valorFiltro('prov-f-tipo'),
        estado: valorFiltro('prov-f-estado')
      };
      Object.keys(filtros).forEach(function (clave) {
          var v = filtros[clave];
          if (v && v !== 'todos') {
            params.set(clave, v);
          } else {
            params.delete(clave);
          }
      });

      params.set('export', tipo);
      return window.location.pathname + '?' + params.toString();
    }

    function manejarClickExportar(e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-cys-export]') : null;
      if (!btn) return;
      var contenedor = btn.closest('#cys-dt-export-proveedores');
      if (!contenedor) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      var tipo = btn.getAttribute('data-cys-export');
      var url = urlExportacion(tipo);

      if (tipo === 'imprimir') {
        window.open(url, '_blank');          // se abre y lanza el diálogo de impresión
      } else {
        window.location.href = url;          // descarga del archivo (no cambia de página)
      }

      // Cierra el menú desplegable
      var toggle = contenedor.querySelector('[data-bs-toggle="dropdown"]');
      if (toggle && window.bootstrap && bootstrap.Dropdown) {
        var inst = bootstrap.Dropdown.getInstance(toggle);
        if (inst) inst.hide();
      }
    }

    if (!window._cysProveedoresExportDelegado) {
      window._cysProveedoresExportDelegado = true;
      document.addEventListener('click', manejarClickExportar, true);
    }
})();

// Helper de exportación unificado (otras páginas pueden usarlo).
// Proveedores ya NO lo usa: exporta desde el servidor (ver bloque de arriba).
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

// Función para mostrar notificaciones unificadas CYS
function showToast(message, type = 'success', options) {
  if (typeof window.cysNotificar === 'function') {
    return window.cysNotificar(message, type, options);
  }
  const mainContent = document.querySelector('main') || document.body;
  const alertClass = type === 'success' ? 'alert-success' : 'alert-danger';
  const icon = type === 'success' ? 'bi-check-circle' : 'bi-exclamation-circle';

  const wrapper = document.createElement('div');
  wrapper.className = `alert ${alertClass} alert-dismissible fade show d-flex align-items-center`;
  wrapper.setAttribute('role', 'alert');

  const iconEl = document.createElement('i');
  iconEl.className = `bi ${icon} me-2`;
  const textEl = document.createElement('div');
  textEl.textContent = String(message || '');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-close';
  closeBtn.setAttribute('data-bs-dismiss', 'alert');
  closeBtn.setAttribute('aria-label', 'Cerrar');

  wrapper.append(iconEl, textEl, closeBtn);
  mainContent.insertAdjacentElement('afterbegin', wrapper);
}

// ============================================
// VALIDACIÓN DE NUEVO PROVEEDOR (independiente de DataTables y compatible con HTMX)
// ============================================
function initFormularioNuevoProveedor() {
  const formNuevoProveedor = document.getElementById('formNuevoProveedor');
  const modalNuevoProveedor = document.getElementById('modalNuevoProveedor');
  if (!formNuevoProveedor || !modalNuevoProveedor) return;
  if (formNuevoProveedor.dataset.provFormBound === 'true') return;
  formNuevoProveedor.dataset.provFormBound = 'true';

  const alertBox = document.getElementById('proveedorFormAlert');
  const btnGuardar = document.getElementById('btnGuardarProveedor') ||
  modalNuevoProveedor.querySelector('button[type="submit"][form="formNuevoProveedor"]');

  const limpiarAlerta = () => {
    if (!alertBox) return;
    alertBox.textContent = '';
    alertBox.classList.add('d-none');
  };

  const mostrarAlerta = (mensajes) => {
    if (!alertBox || !mensajes.length) return;
    alertBox.textContent = '';
    if (mensajes.length === 1) {
      const icon = document.createElement('i');
      icon.className = 'bi bi-exclamation-triangle-fill me-2';
      alertBox.append(icon, document.createTextNode(mensajes[0]));
    } else {
      const title = document.createElement('div');
      title.className = 'fw-bold mb-1';
      const icon = document.createElement('i');
      icon.className = 'bi bi-exclamation-triangle-fill me-2';
      title.append(icon, document.createTextNode('No se pudo registrar el proveedor:'));
      const ul = document.createElement('ul');
      ul.className = 'mb-0 ps-3';
      mensajes.forEach(msg => {
          const li = document.createElement('li');
          li.textContent = msg;
          ul.appendChild(li);
      });
      alertBox.append(title, ul);
    }
    alertBox.classList.remove('d-none');
  };

  const limpiarErroresProveedor = () => {
    formNuevoProveedor.querySelectorAll('.invalid-feedback').forEach(el => {
        el.textContent = '';
        el.classList.remove('d-block');
    });
    formNuevoProveedor.querySelectorAll('.prod-input').forEach(el => {
        el.classList.remove('is-invalid');
    });
    limpiarAlerta();
  };

  // Limpiar errores cuando se cierre manualmente el modal
  modalNuevoProveedor.addEventListener('hidden.bs.modal', function() {
      limpiarErroresProveedor();
      formNuevoProveedor.reset();
      formNuevoProveedor.dataset.submitting = 'false';
      if (btnGuardar) btnGuardar.disabled = false;
  });

  // Limpiar error de un campo individual al escribir
  formNuevoProveedor.querySelectorAll('.prod-input').forEach(input => {
      input.addEventListener('input', function() {
          this.classList.remove('is-invalid');
          const errDiv = this.parentElement.querySelector('.invalid-feedback');
          if (errDiv) {
            errDiv.textContent = '';
            errDiv.classList.remove('d-block');
          }
          if (!formNuevoProveedor.querySelector('.is-invalid')) {
            limpiarAlerta();
          }
      });
  });

  // Manejar el envío del formulario por AJAX sin cerrar el modal si hay errores
  formNuevoProveedor.addEventListener('submit', async function(e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (formNuevoProveedor.dataset.submitting === 'true') return;
      limpiarErroresProveedor();
      formNuevoProveedor.dataset.submitting = 'true';
      if (btnGuardar) btnGuardar.disabled = true;

      let registrado = false;
      try {
        const formData = new FormData(this);
        const response = await fetch(this.action, {
            method: 'POST',
            body: formData,
            credentials: 'same-origin',
            headers: {
              'X-Requested-With': 'XMLHttpRequest',
              'Accept': 'application/json'
            }
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Respuesta inesperada del servidor.');
        }

        const data = await response.json();

        if (response.ok && data && data.success) {
          registrado = true;
          const msg = data.message || 'Proveedor registrado exitosamente.';
          const modal = bootstrap.Modal.getOrCreateInstance(modalNuevoProveedor);
          modal.hide();
          if (typeof window.cysNotificarAlRecargar === 'function') {
            window.cysNotificarAlRecargar(msg, 'success');
            setTimeout(() => location.reload(), 260);
          } else {
            showToast(msg, 'success');
            setTimeout(() => location.reload(), 1500);
          }
        } else {
          // Mantener el modal abierto y mostrar todos los errores
          const mensajesResumen = [];
          let primerCampoInvalido = null;

          if (data && data.errors) {
            for (const [field, messages] of Object.entries(data.errors)) {
              const errorMsg = String(Array.isArray(messages) ? messages[0] : messages);
              mensajesResumen.push(errorMsg);

              const errorDiv = document.getElementById(`error-${field}`);
              const input = document.getElementById(`id_${field}`);
              if (errorDiv && input) {
                errorDiv.textContent = '';
                const small = document.createElement('small');
                small.className = 'text-danger fw-bold';
                const icon = document.createElement('i');
                icon.className = 'bi bi-exclamation-circle me-1';
                small.append(icon, document.createTextNode(errorMsg));
                errorDiv.appendChild(small);
                errorDiv.classList.add('d-block');
                input.classList.add('is-invalid');
                if (!primerCampoInvalido) primerCampoInvalido = input;
              }
            }
          }

          if (!mensajesResumen.length) {
            mensajesResumen.push((data && data.error) || 'No se pudo registrar el proveedor. Verifica los datos.');
          }
          mostrarAlerta(mensajesResumen);
          if (primerCampoInvalido) primerCampoInvalido.focus();
        }
      } catch (error) {
        console.error('[Proveedores] Error al registrar proveedor:', error);
        mostrarAlerta(['No se pudo registrar el proveedor. Verifica los datos e intenta nuevamente.']);
      } finally {
        if (!registrado) {
          formNuevoProveedor.dataset.submitting = 'false';
          if (btnGuardar) btnGuardar.disabled = false;
        }
      }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFormularioNuevoProveedor);
} else {
  initFormularioNuevoProveedor();
}

if (!window._cysProvFormHtmxBound) {
  window._cysProvFormHtmxBound = true;
  document.addEventListener('htmx:afterSettle', initFormularioNuevoProveedor);
}

function normTextoProv(txt) {
  return String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function initProveedoresPage() {
  const contTabla = document.getElementById('tablaProveedores');
  const contBp = document.getElementById('prov-bp-container');
  const raiz = contTabla || contBp;
  if (!raiz) {
    return;
  }
  if (raiz.dataset.provInit === '1') {
    return;
  }
  raiz.dataset.provInit = '1';

  initFormularioNuevoProveedor();

  // Inicializar gráficas (aislado: si falla, la tabla y los botones siguen funcionando)
  try {
    const ctxGastos = document.getElementById('chartGastosProveedor');
    if (ctxGastos && window.Chart && Chart.getChart(ctxGastos)) {
      Chart.getChart(ctxGastos).destroy();
    }
    initializeCharts();
  } catch (err) {
    console.error('[Proveedores] Error en initializeCharts:', err);
  }

  var table = null;
  var tieneFilas = window.jQuery && $('#tablaProveedores tbody tr.fila-proveedor').length > 0;
  if (tieneFilas && $.fn.DataTable) {
    try {
      if ($.fn.DataTable.isDataTable('#tablaProveedores')) {
        $('#tablaProveedores').DataTable().destroy();
      }
      var wrapperPrev = contTabla && contTabla.closest('.dt-container');
      if (wrapperPrev && wrapperPrev.parentNode) {
        wrapperPrev.parentNode.insertBefore(contTabla, wrapperPrev);
        wrapperPrev.remove();
      }

      // Sin `buttons`: la exportación la hace el servidor. Declarar excelHtml5/pdfHtml5
      // sin JSZip/pdfmake cargados hacía fallar la tabla completa.
      table = $('#tablaProveedores').DataTable({
          responsive: true,
          paging: true,
          searching: true,
          info: true,
          lengthChange: false,
          pageLength: 10,
          ordering: true,
          columnDefs: [
            { orderable: false, targets: 8, searchable: false }
          ],
          language: {
            info: "Mostrando _START_ a _END_ de _TOTAL_ proveedores",
            infoEmpty: "Mostrando 0 a 0 de 0 proveedores",
            infoFiltered: "(filtrado de _MAX_ totales)",
            emptyTable: "No hay proveedores registrados.",
            zeroRecords: "Sin resultados para tu búsqueda.",
            paginate: { first:'«', previous:'‹', next:'›', last:'»' }
          },
          layout: {
            topStart: null,
            topEnd: null,
            bottomStart: 'info',
            bottomEnd: 'paging'
          }
      });
    } catch (err) {
      console.error('[Proveedores] Error al inicializar DataTable:', err);
      table = null;
    }
  }

  // Filtro unificado (texto, NIT, estado y tipo) sin sensibilidad a tildes
  if (window.jQuery && $.fn.dataTable && !window._cysProvExtSearchBound) {
    window._cysProvExtSearchBound = true;
    $.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
        if (settings.sTableId !== 'tablaProveedores') return true;
        var rowNode = settings.aoData[dataIndex] && settings.aoData[dataIndex].nTr;
        if (!rowNode) return true;

        var q = normTextoProv($('#buscar-proveedores').val());
        var nitSel = normTextoProv($('#prov-f-nit').val());
        var estadoSel = ($('#prov-f-estado').val() || 'todos').trim().toLowerCase();
        var tipoSel = ($('#prov-f-tipo').val() || 'todos').trim().toLowerCase();

        var estadoRow = ($(rowNode).attr('data-estado') || '').trim().toLowerCase();
        var tipoRow = ($(rowNode).attr('data-tipo') || '').trim().toLowerCase();
        var nitRow = normTextoProv($(rowNode).attr('data-nit') || data[2] || '');

        if (q) {
          var textoFila = normTextoProv(rowNode.textContent) + ' ' + nitRow;
          if (textoFila.indexOf(q) === -1) return false;
        }
        if (nitSel && nitRow.indexOf(nitSel) === -1) return false;
        if (estadoSel !== 'todos' && estadoRow !== estadoSel) return false;
        if (tipoSel !== 'todos' && tipoRow !== tipoSel) return false;
        return true;
    });
  }

  var aplicarFiltrosProv = function() {
    if (table) table.draw();
  };

  // Conectar input principal de búsqueda y botón lupa
  $('#buscar-proveedores').off('.provFiltros')
  .on('input.provFiltros', aplicarFiltrosProv)
  .on('keydown.provFiltros', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        aplicarFiltrosProv();
      }
  });

  $('#prov-btn-buscar').off('.provFiltros').on('click.provFiltros', aplicarFiltrosProv);

  // Filtro por NIT
  $('#prov-f-nit').off('.provFiltros')
  .on('input.provFiltros', aplicarFiltrosProv)
  .on('keydown.provFiltros', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        aplicarFiltrosProv();
      }
  });

  $('#prov-f-estado, #prov-f-tipo').off('.provFiltros').on('change.provFiltros', aplicarFiltrosProv);

  // Botón Limpiar filtros
  $('#prov-btn-limpiar').off('.provFiltros').on('click.provFiltros', function() {
      $('#buscar-proveedores').val('');
      $('#prov-f-nit').val('');
      $('#prov-f-tipo').val('todos');
      $('#prov-f-estado').val('todos');
      if (table) table.search('').columns().search('').draw();
  });

  if (table && (normTextoProv($('#buscar-proveedores').val()) || normTextoProv($('#prov-f-nit').val()) ||
      ($('#prov-f-estado').val() || 'todos') !== 'todos' || ($('#prov-f-tipo').val() || 'todos') !== 'todos')) {
    table.draw();
  }

  // Aplicar ancho dinámico a las barras desde data-width
  document.querySelectorAll('.bar-visual').forEach(bar => {
      const width = bar.getAttribute('data-width');
      if (width) {
        bar.style.width = width + '%';
      }
  });

  // ============================================
  // MENÚ DE ACCIONES (⋯) CON POSICIONAMIENTO FIJO
  // ============================================
  function cerrarDropdownsProv() {
    document.querySelectorAll('#tablaProveedores .dd-menu.open').forEach(m => m.classList.remove('open'));
    document.querySelectorAll('#tablaProveedores .dd-btn[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  }

  if (table) table.on('draw.dt', cerrarDropdownsProv);

  if (!window._cysProvDdBound) {
    window._cysProvDdBound = true;

    document.addEventListener('click', function(e) {
        const btn = e.target.closest('#tablaProveedores .dd-btn');
        if (btn) {
          e.stopPropagation();
          const wrap = btn.closest('.dd-wrap');
          const menu = wrap && wrap.querySelector('.dd-menu');
          if (!menu) return;
          const yaAbierto = menu.classList.contains('open');
          cerrarDropdownsProv();
          if (!yaAbierto) {
            menu.classList.add('open');
            btn.setAttribute('aria-expanded', 'true');
            const rect = btn.getBoundingClientRect();
            const menuH = menu.offsetHeight || 160;
            let top = rect.bottom + 4;
            if (top + menuH > window.innerHeight - 8 && rect.top - menuH - 4 > 8) {
              top = rect.top - menuH - 4;
            }
            menu.style.top = top + 'px';
            menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
          }
          return;
        }

        if (e.target.closest('#tablaProveedores .dd-item')) {
          setTimeout(cerrarDropdownsProv, 0);
          return;
        }

        if (!e.target.closest('#tablaProveedores .dd-wrap')) {
          cerrarDropdownsProv();
        }
    });

    window.addEventListener('scroll', cerrarDropdownsProv, true);
    window.addEventListener('resize', cerrarDropdownsProv);
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') cerrarDropdownsProv();
    });
  }

  // ============================================
  // MANEJO DE ACCIONES CON MODALES (delegado para paginación DataTables)
  // ============================================

  if (!window._cysProvActionsBound) {
    window._cysProvActionsBound = true;

    document.addEventListener('click', function(e) {
        // Desactivar proveedor
        const btnDesactivar = e.target.closest('.btn-desactivar');
        if (btnDesactivar) {
          const providerId = btnDesactivar.dataset.providerId;
          const providerName = btnDesactivar.dataset.providerName;

          document.getElementById('proveedorDesactivarNombre').textContent = providerName;
          const modalElement = document.getElementById('modalDesactivarGeneral');
          const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
          modal.show();

          const form = document.getElementById('formDesactivarProveedor');
          form.onsubmit = function(ev) {
            ev.preventDefault();
            const csrfToken = document.querySelector('[name=csrfmiddlewaretoken]').value;
            fetch(`/proveedores/modal/desactivar/${providerId}/`, {
                method: 'POST',
                headers: {
                  'X-CSRFToken': csrfToken,
                  'X-Requested-With': 'XMLHttpRequest'
                }
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                  modal.hide();
                  if (typeof window.cysNotificarAlRecargar === 'function') {
                    window.cysNotificarAlRecargar(data.message, 'success');
                    setTimeout(() => location.reload(), 260);
                  } else {
                    showToast(data.message, 'success');
                    setTimeout(() => location.reload(), 1500);
                  }
                } else {
                  showToast(data.error || 'Error al desactivar', 'error');
                }
            })
            .catch(error => {
                console.error('Error:', error);
                showToast('Error en la solicitud', 'error');
            });
          };
          return;
        }

        // Reactivar proveedor
        const btnReactivar = e.target.closest('.btn-reactivar');
        if (btnReactivar) {
          const providerId = btnReactivar.dataset.providerId;
          const providerName = btnReactivar.dataset.providerName;

          if (confirm(`¿Deseas reactivar a ${providerName}?`)) {
            const csrfToken = document.querySelector('[name=csrfmiddlewaretoken]').value;
            fetch(`/proveedores/modal/reactivar/${providerId}/`, {
                method: 'POST',
                headers: {
                  'X-CSRFToken': csrfToken,
                  'X-Requested-With': 'XMLHttpRequest'
                }
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                  if (typeof window.cysNotificarAlRecargar === 'function') {
                    window.cysNotificarAlRecargar(data.message, 'success');
                    location.reload();
                  } else {
                    showToast(data.message, 'success');
                    setTimeout(() => location.reload(), 1500);
                  }
                } else {
                  showToast(data.error || 'Error al reactivar', 'error');
                }
            })
            .catch(error => console.error('Error:', error));
          }
          return;
        }

        // Sancionar proveedor
        const btnSancionar = e.target.closest('.btn-sancionar');
        if (btnSancionar) {
          const providerId = btnSancionar.dataset.providerId;
          const providerName = btnSancionar.dataset.providerName;

          document.getElementById('proveedorSancionarNombre').textContent = providerName;
          document.getElementById('motivoSancion').value = '';

          const modalElement = document.getElementById('modalSancionarGeneral');
          const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
          modal.show();

          const form = document.getElementById('formSancionar');
          form.onsubmit = function(ev) {
            ev.preventDefault();
            const observacion = document.getElementById('motivoSancion').value;
            if (!observacion.trim()) {
              showToast('Debes indicar el motivo de la sanción', 'error');
              return;
            }

            const csrfToken = document.querySelector('[name=csrfmiddlewaretoken]').value;
            const formData = new FormData();
            formData.append('observacion', observacion);
            formData.append('csrfmiddlewaretoken', csrfToken);

            fetch(`/proveedores/modal/sancionar/${providerId}/`, {
                method: 'POST',
                body: formData,
                headers: {
                  'X-Requested-With': 'XMLHttpRequest'
                }
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                  modal.hide();
                  if (typeof window.cysNotificarAlRecargar === 'function') {
                    window.cysNotificarAlRecargar(data.message, 'success');
                    setTimeout(() => location.reload(), 260);
                  } else {
                    showToast(data.message, 'success');
                    setTimeout(() => location.reload(), 1500);
                  }
                } else {
                  showToast(data.error || 'Error al sancionar', 'error');
                }
            })
            .catch(error => {
                console.error('Error:', error);
                showToast('Error en la solicitud', 'error');
            });
          };
          return;
        }

        // Levantar sanción
        const btnLevantar = e.target.closest('.btn-levantar-sancion');
        if (btnLevantar) {
          const providerId = btnLevantar.dataset.providerId;
          const providerName = btnLevantar.dataset.providerName;

          if (confirm(`¿Deseas levantar la sanción a ${providerName}?`)) {
            const csrfToken = document.querySelector('[name=csrfmiddlewaretoken]').value;
            fetch(`/proveedores/modal/levantar-sancion/${providerId}/`, {
                method: 'POST',
                headers: {
                  'X-CSRFToken': csrfToken,
                  'X-Requested-With': 'XMLHttpRequest'
                }
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                  if (typeof window.cysNotificarAlRecargar === 'function') {
                    window.cysNotificarAlRecargar(data.message, 'success');
                    location.reload();
                  } else {
                    showToast(data.message, 'success');
                    setTimeout(() => location.reload(), 1500);
                  }
                } else {
                  showToast(data.error || 'Error al levantar sanción', 'error');
                }
            })
            .catch(error => console.error('Error:', error));
          }
        }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initProveedoresPage);
} else {
  initProveedoresPage();
}

if (!window._cysProvPageHtmxBound) {
  window._cysProvPageHtmxBound = true;
  document.addEventListener('htmx:afterSettle', initProveedoresPage);
}
