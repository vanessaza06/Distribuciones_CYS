/**
 * GESTION_PRODUCTOS.JS — Gestión de Productos
 * Estadísticas, filtrado, dropdowns, tooltips
 */

function formatMiles(n) {
  var num = parseInt(String(n).replace(/\D/g, ''), 10);
  if (isNaN(num)) return n;
  return num.toLocaleString('es-CO');
}

document.addEventListener('DOMContentLoaded', function () {
    // Cálculo de estadísticas iniciales
    const rows  = document.querySelectorAll('.producto-row');
    const total = rows.length;
    let sinPres = 0;
    let totalPres = 0;
    let maxPres = 0;
    let minPres = total > 0 ? Infinity : 0;
    const conteoCats = {};

    rows.forEach(row => {
        const cantPres = row.querySelectorAll('.gp-badge-pres').length;
        if (cantPres === 0) {
          sinPres++;
        } else {
          totalPres += cantPres;
          if (cantPres > maxPres) maxPres = cantPres;
          if (cantPres < minPres) minPres = cantPres;
        }

        const cat = row.dataset.categoria || 'Sin categoría';
        conteoCats[cat] = (conteoCats[cat] || 0) + 1;
    });
    if (minPres === Infinity) minPres = 0;

    const catWrap = document.getElementById('grafico-categorias');
    Object.entries(conteoCats).forEach(([cat, n]) => {
        const pct = total > 0 ? Math.round((n / total) * 100) : 0;
        catWrap.innerHTML += `
      <div>
        <div class="cat-stat-row">
          <span class="cat-stat-name">${cat}</span>
          <span>${n} (${pct}%)</span>
        </div>
        <div class="bar-track cat-stat-track">
          <div class="bar-fill cat-stat-fill" style="width:${pct}%;"></div>
        </div>
      </div>`;
    });

    // Promedio de presentaciones por producto
    const conPres = total - sinPres;
    const promedio = conPres > 0 ? (totalPres / conPres) : 0;
    document.getElementById('txt-prom-pres').textContent = promedio.toFixed(1);
    document.getElementById('stat-pres-min').textContent = minPres;
    document.getElementById('stat-pres-max').textContent = maxPres;
    const pctBarra = maxPres > 0 ? Math.round((promedio / maxPres) * 100) : 0;
    document.getElementById('bar-prom-pres').style.width = pctBarra + '%';

    document.getElementById('stat-sin-pres').textContent = sinPres;
    if (total > 0)
    document.getElementById('bar-sin-pres').style.width = Math.round((sinPres / total) * 100) + '%';

    // Formato de precios con puntos de miles
    document.querySelectorAll('.precio-fmt').forEach(function (el) {
        var texto = el.textContent.trim();
        var num = texto.replace('$', '').replace(/\./g, '').trim();
        if (num && !isNaN(num) && parseInt(num) > 0) {
          el.textContent = '$' + formatMiles(num);
        }
    });

    // Dropdowns de categoría en modales editar
    document.querySelectorAll('.edit-prod-cat-item').forEach(function(item) {
        item.addEventListener('click', function(e) {
            e.preventDefault();
            const target = this.dataset.target;

            document.getElementById('editProd-cat-label-' + target).textContent = this.textContent.trim();
            document.getElementById('editProd-cat-hidden-' + target).value = this.dataset.value;

            this.closest('ul').querySelectorAll('.edit-prod-cat-item').forEach(el => el.classList.remove('active'));
            this.classList.add('active');
        });
    });

    // Tooltips de Bootstrap
    const tooltipTriggerList = document.querySelectorAll('.prod-table [title]');
    tooltipTriggerList.forEach(function (el) {
        new bootstrap.Tooltip(el, {
            placement: 'top',
            trigger: 'hover'
        });
    });

    // Cierre de dropdowns en acciones
    document.querySelectorAll('.prod-dropdown-menu .dropdown-item').forEach(function (item) {
        item.addEventListener('click', function () {
            const menu = item.closest('.dropdown-menu');
            const toggleBtn = menu ? menu.previousElementSibling : null;
            if (toggleBtn) {
              const dd = bootstrap.Dropdown.getOrCreateInstance(toggleBtn);
              dd.hide();
            }
        });
    });

    document.addEventListener('click', function (e) {
        document.querySelectorAll('.dropdown-menu.show').forEach(function (menu) {
            const dropdownWrap = menu.closest('.dropdown');
            if (dropdownWrap && !dropdownWrap.contains(e.target)) {
              const toggleBtn = menu.previousElementSibling;
              if (toggleBtn) {
                bootstrap.Dropdown.getOrCreateInstance(toggleBtn).hide();
              }
            }
        });
      }, true);
});

function filtrarProductos(q) {
  const term = q.toLowerCase().trim();
  let visibles = 0;

  document.querySelectorAll('.producto-row').forEach(row => {
      const match = !term || row.dataset.nombre.includes(term) || row.dataset.codigo.includes(term);
      row.style.display = match ? '' : 'none';
      if (match) visibles++;
  });

  document.getElementById('noResultados').classList.toggle('d-none', visibles > 0 || !term);
}
// ── Avisos con estilo de la página (reemplaza alert) ──
window.mostrarAviso = function (mensaje, tipo) {
  tipo = tipo || 'error';
  const tipos = {
    error:   { icono: 'bi-x-circle-fill',             titulo: 'Error' },
    warning: { icono: 'bi-exclamation-triangle-fill', titulo: 'Atención' },
    success: { icono: 'bi-check-circle-fill',         titulo: 'Listo' },
    info:    { icono: 'bi-info-circle-fill',          titulo: 'Información' }
  };
  const cfg  = tipos[tipo] || tipos.error;
  const cont = document.getElementById('gp-toast-container');
  if (!cont) { alert(mensaje); return; } // respaldo si falta el contenedor

  const el = document.createElement('div');
  el.className = 'toast gp-toast gp-toast-' + tipo;
  el.setAttribute('role', 'alert');
  el.innerHTML =
  '<div class="d-flex align-items-center gap-3 p-3">' +
  '<i class="bi ' + cfg.icono + ' gp-toast-icon"></i>' +
  '<div class="flex-grow-1">' +
  '<div class="gp-toast-titulo">' + cfg.titulo + '</div>' +
  '<div class="gp-toast-msg"></div>' +
  '</div>' +
  '<button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast"></button>' +
  '</div>';
  el.querySelector('.gp-toast-msg').textContent = mensaje;

  cont.appendChild(el);
  el.addEventListener('hidden.bs.toast', function () { el.remove(); });
  new bootstrap.Toast(el, { delay: 4000 }).show();
};

function mostrarModalConfirmacion(mensaje, onAceptar, opciones) {
  opciones = opciones || {};
  const modalEl   = document.getElementById('modalConfirmarAccion');
  const mensajeEl = document.getElementById('confirmar-mensaje');
  const tituloEl  = document.getElementById('confirmar-titulo');
  const btnAceptar = document.getElementById('confirmar-btn-aceptar');

  mensajeEl.textContent = mensaje;
  tituloEl.innerHTML = '<i class="bi bi-question-circle me-2 text-info"></i>' + (opciones.titulo || 'Confirmar acción');

  btnAceptar.className = 'btn ' + (opciones.claseBoton || 'prod-btn-primary');
  btnAceptar.textContent = opciones.textoBoton || 'Aceptar';

  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

  const nuevoBtn = btnAceptar.cloneNode(true);
  btnAceptar.parentNode.replaceChild(nuevoBtn, btnAceptar);
  nuevoBtn.addEventListener('click', function () {
      modal.hide();
      onAceptar();
  });

  modal.show();
}

function confirmarToggle(url, nombre, accion) {
  mostrarModalConfirmacion(
    '¿Deseas ' + accion + ' "' + nombre + '"?',
    function () {
      const form = document.getElementById('form-eliminar');
      form.action = url;
      form.submit();
    }
  );
}

function confirmarEliminar(url, nombre) {
  mostrarModalConfirmacion(
    '¿Eliminar definitivamente «' + nombre + '»?',
    function () {
      const form = document.getElementById('form-eliminar');
      form.action = url;
      form.submit();
    },
    { titulo: 'Eliminar', claseBoton: 'btn-danger', textoBoton: 'Eliminar' }
  );
}
// ── Toggle: colapsar/expandir la lista de productos ──
window.toggleListaProductos = function() {
  const lista = document.getElementById('listaProductos');
  const icon = document.getElementById('gpToggleIcon');
  if (!lista || !icon) return;
  const colapsada = lista.classList.toggle('gp-lista-colapsada');
  icon.classList.toggle('gp-toggle-icon-rotado', colapsada);
};
window.addEventListener('load', function () {
    document.querySelectorAll('[title]').forEach(function (el) {
        new bootstrap.Tooltip(el, {
            placement: 'top',
            trigger: 'hover'
        });
    });
});
// ── ÍCONO DE CATEGORÍA POR PRODUCTO ──
(function () {
    const REGLAS = [
      { match: /cerveza/,          clase: 'gp-cat-cerveza', icono: 'bi-cup-straw' },
      { match: /gaseosa|soda/,     clase: 'gp-cat-gaseosa', icono: 'bi-cup-fill' },
      { match: /whisky|whiskey/,   clase: 'gp-cat-whisky',  icono: 'bi-cup-hot-fill' },
      { match: /vino/,             clase: 'gp-cat-vino',    icono: 'bi-flower1' },
      { match: /licor|ron|aguardiente/, clase: 'gp-cat-licor', icono: 'bi-droplet-fill' },
    ];
    const DEFAULT = { clase: '', icono: 'bi-box-seam' };

    document.querySelectorAll('.producto-row').forEach(function (row) {
        const cat = row.dataset.categoria || '';
        const box = row.querySelector('[data-cat-icon]');
        if (!box) return;

        const regla = REGLAS.find(function (r) { return r.match.test(cat); }) || DEFAULT;
        if (regla.clase) box.classList.add(regla.clase);
        box.innerHTML = '<i class="bi ' + regla.icono + '"></i>';
    });
})();

// ── DATATABLE DE "REGISTRAR CÓDIGOS" (paginación + buscador + filtros) ──
$(document).ready(function () {
    const dt = $('#tabla-codigos').DataTable({
        paging: true,
        pageLength: 10,
        lengthMenu: [5, 10, 25, 50],
        searching: true,
        info: true,
        ordering: true,
        order: [[1, 'asc']],                       // por Producto (la columna 0 es solo el #)
        autoWidth: false,
        responsive: true,
        columnDefs: [{ orderable: false, searchable: false, targets: [0] }],
        language: {
          emptyTable:   'No hay productos registrados.',
          zeroRecords:  'No se encontraron productos.',
          info:         'Mostrando _START_ a _END_ de _TOTAL_ productos',
          infoEmpty:    'Mostrando 0 a 0 de 0 productos',
          infoFiltered: '(filtrado de _MAX_ productos)',
          lengthMenu:   'Mostrar _MENU_',
          paginate: { first: 'Primero', last: 'Último', next: 'Siguiente', previous: 'Anterior' }
        },
        // r=procesando, t=tabla, l=selector de cantidad, i=info, p=paginación (sin buscador nativo)
        dom: 'rt<"gp-dt-footer"lip>'
    });
    window.tablaCodigosDT = dt;

    const $buscador = $('#buscadorCodigos');

    // ── Renumerar la columna # según el orden y filtro actuales ──
    function renumerar() {
      dt.column(0, { search: 'applied', order: 'applied' })
      .nodes()
      .each(function (celda, i) { celda.textContent = i + 1; });
    }
    dt.on('draw.dt', renumerar);
    renumerar();

    // ── Filtros Categoría y Estado (comparan el texto real de la celda) ──
    const filtrosCod = { categoria: '', estado: '' };

    $.fn.dataTable.ext.search.push(function (settings, data, dataIndex) {
        if (settings.nTable.id !== 'tabla-codigos') return true;   // solo esta tabla
        const tr = settings.aoData[dataIndex].nTr;
        if (!tr) return true;

        if (filtrosCod.categoria &&
          tr.cells[2].textContent.trim() !== filtrosCod.categoria) return false;

        if (filtrosCod.estado &&
          tr.cells[3].textContent.indexOf(filtrosCod.estado) === -1) return false;

        return true;
    });

    // Llenar el select de categorías con las que existen en la tabla
    const selCat = document.getElementById('filtroCodCategoria');
    if (selCat) {
      const nombres = [];
      dt.rows().nodes().each(function (tr) {
          const nombre = tr.cells[2].textContent.trim();
          if (nombre && nombres.indexOf(nombre) === -1) nombres.push(nombre);
      });
      nombres.sort(function (a, b) { return a.localeCompare(b, 'es'); });
      nombres.forEach(function (nombre) {
          const opt = document.createElement('option');
          opt.value = nombre;
          opt.textContent = nombre;
          selCat.appendChild(opt);
      });
      selCat.addEventListener('change', function () {
          filtrosCod.categoria = selCat.value;
          dt.draw();
      });
    }

    const selEstado = document.getElementById('filtroCodEstado');
    if (selEstado) {
      selEstado.addEventListener('change', function () {
          filtrosCod.estado = selEstado.value;
          dt.draw();
      });
    }

    const btnLimpiar = document.getElementById('filtroCodLimpiar');
    if (btnLimpiar) {
      btnLimpiar.addEventListener('click', function () {
          filtrosCod.categoria = '';
          filtrosCod.estado = '';
          if (selCat) selCat.value = '';
          if (selEstado) selEstado.value = '';
          $buscador.val('');
          dt.search('').draw();
      });
    }

    // ── Buscador global ──
    $buscador.on('input', function () {
        dt.search(this.value).draw();
    });

    // Enter: si queda un solo resultado, lo selecciona y pasa al campo de código
    $buscador.on('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const nodos = dt.rows({ search: 'applied' }).nodes();
        if (nodos.length === 1) nodos[0].click();
    });

    $('#modalRegistrarCodigos').on('shown.bs.modal', function () {
        $buscador.trigger('focus');
    });
});
// ── REGISTRAR CÓDIGOS ──
(function () {
    let filaActiva   = null;
    const modal      = document.getElementById('modalRegistrarCodigos');
    const scanInput  = document.getElementById('scan-input');
    const scanBtn    = document.getElementById('scan-guardar');
    const scanNombre = document.getElementById('scan-producto-nombre');
    const camBtn     = document.getElementById('scan-camara-btn');
    const camPanel   = document.getElementById('scan-camara-panel');
    const camVideo   = document.getElementById('scan-video');
    const camEstado  = document.getElementById('scan-camara-estado');

    // Quita la marca "activa" de TODAS las filas, incluso las de otras páginas
    // (con paginación, esas filas ya no están en el DOM y querySelectorAll no las ve)
    function limpiarFilaActiva() {
      if (window.tablaCodigosDT) {
        window.tablaCodigosDT.rows().nodes().to$().removeClass('scan-row--active');
      } else {
        document.querySelectorAll('.scan-row').forEach(f => f.classList.remove('scan-row--active'));
      }
    }

    function resetUI() {
      filaActiva = null;
      limpiarFilaActiva();
      scanNombre.textContent = '— Haz clic en una fila para seleccionar —';
      scanInput.value        = '';
      scanInput.disabled     = true;
      scanBtn.disabled       = true;
      camBtn.disabled        = true;
      detenerCamara();
      const b = document.getElementById('buscadorCodigos');
      if (b && window.tablaCodigosDT) {
        b.value = '';
        window.tablaCodigosDT.search('').draw();
        b.focus();
      }
    }

    let html5Scanner = null;

    async function iniciarCamara() {
      camPanel.classList.remove('d-none');
      camEstado.textContent = 'Iniciando cámara…';

      if (typeof Html5Qrcode === 'undefined') {
        camEstado.textContent = 'Error: la librería no cargó. Revisa tu conexión.';
        return;
      }

      camVideo.style.display = 'none';
      let contenedor = document.getElementById('scan-video-html5');
      if (!contenedor) {
        contenedor = document.createElement('div');
        contenedor.id = 'scan-video-html5';
        camVideo.parentNode.insertBefore(contenedor, camVideo);
      }
      contenedor.style.width        = '100%';
      contenedor.style.maxWidth     = '480px';
      contenedor.style.margin       = '0 auto';
      contenedor.style.borderRadius = '12px';
      contenedor.style.overflow     = 'hidden';

      html5Scanner = new Html5Qrcode('scan-video-html5', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39
          ],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false
      });

      try {
        await html5Scanner.start(
          { facingMode: 'environment' },
          {
            fps: 20,
            qrbox: (w, h) => {
              const ancho = Math.floor(w * 0.85);
              return { width: ancho, height: Math.floor(ancho * 0.4) };
            },
            disableFlip: true,
            videoConstraints: {
              width:  { ideal: 1280 },
              height: { ideal: 720 },
              focusMode: 'continuous'
            }
          },
          (codigoDetectado) => {
            scanInput.value = codigoDetectado;
            camEstado.textContent = 'Código detectado: ' + codigoDetectado;
            detenerCamara();
            scanInput.focus();
          },
          () => {}
        );
        camEstado.textContent = 'Apunta la cámara al código de barras…';
      } catch (err) {
        console.error('Error al iniciar cámara:', err);
        camEstado.textContent = 'No se pudo acceder a la cámara: ' + (err.message || err);
      }
    }

    function detenerCamara() {
      if (html5Scanner) {
        html5Scanner.stop().then(() => html5Scanner.clear()).catch(() => {});
        html5Scanner = null;
      }
      camPanel.classList.add('d-none');
    }
    function guardarCodigo(fila, codigo) {
      if (!codigo) {
        mostrarAviso('Escribe o escanea un código antes de guardar.', 'warning');
        return;
      }

      const csrf = document.querySelector('[name=csrfmiddlewaretoken]').value;
      const esNuevo = fila.classList.contains('fila-sin-detalle');
      const fd = new FormData();
      fd.append(esNuevo ? 'codigo_barras' : 'codigo', codigo);
      fd.append('csrfmiddlewaretoken', csrf);

      if (esNuevo) {
        const marca = document.getElementById('scan-marca').value;
        const fecha = document.getElementById('scan-fecha-venc').value;
        if (!marca) { mostrarAviso('Selecciona una marca.', 'warning'); return; }
        if (!fecha) { mostrarAviso('Selecciona la fecha de vencimiento.', 'warning'); return; }
        fd.append('marca', marca);
        fd.append('fecha_vencimiento', fecha);
      }

      fetch(fila.dataset.url, { method: 'POST', body: fd })
      .then(r => r.json().catch(() => ({})).then(data => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
          if (!ok || (data && data.ok === false)) {
            mostrarAviso((data && data.error) || 'Error al guardar. Intenta de nuevo.', 'error');
            return;
          }

          fila.dataset.codigo = codigo;

          const tabla = $('#tabla-codigos').DataTable();
          const fila$ = $(fila);

          fila$.find('td').eq(3).html(
            '<span class="badge inv-badge-entrada"><i class="bi bi-check-circle me-1"></i>Registrado</span>'
          );
          fila$.find('td').eq(4).html(
            '<span class="codigo-display text-info scan-codigo-texto">' + codigo + '</span>'
          );

          if (esNuevo && data.detalle_pk) {
            fila.classList.remove('fila-sin-detalle');
            fila.dataset.pk = data.detalle_pk;
            fila.dataset.url = data.guardar_url;
          }

          tabla.row(fila).invalidate().draw(false);

          mostrarAviso('Código guardado correctamente.', 'success');

          fila.classList.add('scan-row--saved');
          setTimeout(() => { fila.classList.remove('scan-row--saved'); resetUI(); }, 1200);
      })
      .catch(() => mostrarAviso('No se pudo conectar con el servidor. Intenta de nuevo.', 'error'));
    }

    document.getElementById('tabla-codigos').addEventListener('click', function (e) {
        const fila = e.target.closest('.scan-row');
        if (!fila) return;
        limpiarFilaActiva();
        filaActiva = fila;
        fila.classList.add('scan-row--active');
        scanNombre.textContent = fila.dataset.nombre;
        scanInput.value        = fila.dataset.codigo;
        scanInput.disabled     = false;
        scanBtn.disabled       = false;
        camBtn.disabled        = false;
        scanInput.focus();

        const esNuevo = fila.classList.contains('fila-sin-detalle');
        const campoMarca = document.getElementById('scan-campo-marca');
        const campoFecha = document.getElementById('scan-campo-fecha');
        const marcaSel = document.getElementById('scan-marca');
        const fechaInput = document.getElementById('scan-fecha-venc');

        campoMarca.classList.toggle('d-none', !esNuevo);
        campoFecha.classList.toggle('d-none', !esNuevo);
        marcaSel.disabled = !esNuevo;
        fechaInput.disabled = !esNuevo;
        if (!esNuevo) { marcaSel.value = ''; fechaInput.value = ''; }
    });
    camBtn.addEventListener('click', () => {
        html5Scanner ? detenerCamara() : iniciarCamara();
    });

    scanBtn.addEventListener('click', () => {
        if (filaActiva) guardarCodigo(filaActiva, scanInput.value.trim());
    });

    scanInput.addEventListener('keydown', e => {
        if (e.key === 'Enter' && filaActiva) {
          e.preventDefault();
          guardarCodigo(filaActiva, scanInput.value.trim());
        }
    });

    modal.addEventListener('hidden.bs.modal', resetUI);

    // ── MASTER-DETALLE: selección, cierre y filtro (vista Detalle de Producto) ──
    window.gpSeleccionarProducto = function (pk) {
      document.querySelectorAll('.gp-md-row').forEach(function (row) {
          row.classList.toggle('active', row.dataset.pk === String(pk));
      });

      var detalleBox = document.querySelector('.gp-md-detail');
      if (detalleBox) detalleBox.classList.remove('d-none');

      document.querySelectorAll('.gp-md-panel').forEach(function (panel) {
          panel.classList.add('d-none');
      });

      var panelVacio = document.getElementById('gpDetalleVacio');
      if (panelVacio) panelVacio.classList.add('d-none');

      var panel = document.getElementById('gpPanel' + pk);
      if (panel) panel.classList.remove('d-none');
    };

    window.gpCerrarDetalle = function (event) {
      if (event) event.stopPropagation();

      document.querySelectorAll('.gp-md-row').forEach(function (row) {
          row.classList.remove('active');
      });

      var detalleBox = document.querySelector('.gp-md-detail');
      if (detalleBox) detalleBox.classList.add('d-none');
    };
})();
document.getElementById('modalRegistrarCodigos')
.addEventListener('shown.bs.modal', function () {
    if (window.tablaCodigosDT) {
      window.tablaCodigosDT.columns.adjust().responsive.recalc();
    }
});
(function () {
    const lista = document.getElementById('gpListaProductos');
    const pie = document.getElementById('gpPaginacion');
    if (!lista || !pie) return;

    let porPagina = 10;
    let pagina = 1;
    let firma = '';
    let pendiente = false;
    let abierto = false;

    const todas = () => Array.from(lista.querySelectorAll('.gp-md-row'));
    const visible = f => !f.classList.contains('d-none') && f.style.display !== 'none';

    function render() {
      const elegibles = todas().filter(visible);
      const total = elegibles.length;
      const paginas = Math.max(1, Math.ceil(total / porPagina));

      const nuevaFirma = elegibles.map(f => f.dataset.pk).join(',');
      if (nuevaFirma !== firma) { firma = nuevaFirma; pagina = 1; }
      if (pagina > paginas) pagina = paginas;

      const ini = (pagina - 1) * porPagina;
      const fin = Math.min(ini + porPagina, total);

      todas().forEach(f => {
          const i = elegibles.indexOf(f);
          if (i >= ini && i < fin) f.removeAttribute('data-pag-oculto');
          else f.setAttribute('data-pag-oculto', '');
      });

      if (total === 0) { pie.innerHTML = ''; return; }

      const primera = pagina === 1;
      const ultima = pagina === paginas;

      pie.innerHTML = `
      <div class="gp-pag-barra">
        <button type="button" class="gp-pag-btn" data-pag="${pagina - 1}" ${primera ? 'disabled' : ''} aria-label="Anterior" data-tip="Anterior">
          <i class="bi bi-chevron-left"></i>
        </button>
        <div class="gp-pag-resumen">
          <strong>${ini + 1}–${fin}</strong> de ${total} productos
          <small>Página ${pagina} de ${paginas}</small>
        </div>
        <button type="button" class="gp-pag-btn" data-pag="${pagina + 1}" ${ultima ? 'disabled' : ''} aria-label="Siguiente" data-tip="Siguiente">
          <i class="bi bi-chevron-right"></i>
        </button>
        <button type="button" class="gp-pag-btn${abierto ? ' actual' : ''}" data-accion="toggle" aria-label="Más opciones" data-tip="Más opciones">
          <i class="bi bi-three-dots"></i>
        </button>
      </div>
      <div class="gp-pag-panel${abierto ? ' abierto' : ''}">
        <div class="gp-pag-fila">
          <label for="gpPorPagina">Mostrar</label>
          <select id="gpPorPagina">
            ${[5, 10, 25, 50].map(n => `<option value="${n}"${n === porPagina ? ' selected' : ''}>${n}</option>`).join('')}
      </select>
      </div>
      <div class="gp-pag-fila">
      <label for="gpIrA">Ir a la página</label>
      <input type="number" id="gpIrA" min="1" max="${paginas}" value="${pagina}">
      <button type="button" class="gp-pag-btn" data-accion="ir" style="flex:0 0 auto">Ir</button>
      </div>
      <div class="gp-pag-fila">
      <button type="button" class="gp-pag-btn" data-pag="1" ${primera ? 'disabled' : ''}>Primero</button>
      <button type="button" class="gp-pag-btn" data-pag="${paginas}" ${ultima ? 'disabled' : ''}>Último</button>
      </div>
      </div>`;
  }

  function irA(n) {
    const paginas = Math.max(1, Math.ceil(todas().filter(visible).length / porPagina));
    pagina = Math.min(Math.max(1, n || 1), paginas);
    render();
  }

  function programar() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; render(); });
  }

  pie.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.accion === 'toggle') { abierto = !abierto; render(); return; }
    if (b.dataset.accion === 'ir') { irA(Number(document.getElementById('gpIrA').value)); return; }
    if (b.dataset.pag) irA(Number(b.dataset.pag));
  });

  pie.addEventListener('keydown', e => {
    if (e.target.id === 'gpIrA' && e.key === 'Enter') irA(Number(e.target.value));
  });

  pie.addEventListener('change', e => {
    if (e.target.id === 'gpPorPagina') {
      porPagina = Number(e.target.value);
      pagina = 1;
      render();
    }
  });

  new MutationObserver(programar).observe(lista, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style']
  });

  render();
  document.addEventListener('DOMContentLoaded', render);
})();
// ── FILTROS DE LA LISTA DE PRODUCTOS (categoría, estado, stock) ──
(function () {
  const lista    = document.getElementById('gpListaProductos');
  const buscador = document.getElementById('buscadorProductos');
  const selCat   = document.getElementById('filtroProdCategoria');
  const selEst   = document.getElementById('filtroProdEstado');
  const selStock = document.getElementById('filtroProdStock');
  const btnLimp  = document.getElementById('filtroProdLimpiar');
  const noRes    = document.getElementById('gpNoResultados');
  if (!lista) return;

  const filas = () => Array.from(lista.querySelectorAll('.gp-md-row'));

  // Llenar el select de categorías con las que existen en la lista
  if (selCat) {
    const cats = [...new Set(filas().map(f => f.dataset.categoria).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es'));
    cats.forEach(c => {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      selCat.appendChild(o);
    });
  }

  // Filtro combinado: texto + categoría + estado + stock
  function aplicarFiltros() {
    const term  = (buscador ? buscador.value : '').toLowerCase().trim();
    const cat   = selCat ? selCat.value : '';
    const est   = selEst ? selEst.value : '';
    const stock = selStock ? selStock.value : '';
    const hayFiltro = term || cat || est !== '' || stock !== '';

    let visibles = 0;
    filas().forEach(row => {
      const okTexto = !term ||
        (row.dataset.nombre || '').includes(term) ||
        (row.dataset.codigo || '').includes(term);
      const okCat   = !cat || row.dataset.categoria === cat;
      const okEst   = est === '' || row.dataset.activo === est;
      const okStock = stock === '' || row.dataset.critico === stock;

      const match = okTexto && okCat && okEst && okStock;
      row.style.display = match ? '' : 'none';
      if (match) visibles++;
    });

    if (noRes) noRes.classList.toggle('d-none', visibles > 0 || !hayFiltro);
  }

  // El buscador (oninput en el HTML) usa el filtro combinado
  window.gpFiltrarProductos = aplicarFiltros;

  [selCat, selEst, selStock].forEach(s => s && s.addEventListener('change', aplicarFiltros));

  if (btnLimp) {
    btnLimp.addEventListener('click', function () {
      if (buscador) buscador.value = '';
      if (selCat)   selCat.value = '';
      if (selEst)   selEst.value = '';
      if (selStock) selStock.value = '';
      aplicarFiltros();
    });
  }
})();
