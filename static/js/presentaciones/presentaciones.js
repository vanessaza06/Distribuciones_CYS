/**
 * PRESENTACIONES.JS — DataTable (paginación, buscador y filtros),
 * dropdown de acciones, modal de creación y exportación (Excel / PDF / Imprimir)
 */

let dtPres = null;

// Estado de los filtros desplegables (Categoría, Estado, Stock, Precio)
const filtrosPres = {
  categoria: '',
  estado: '',
  stock: '',
  precioMin: null,
  precioMax: null
};

const IDIOMA_PRES = {
  emptyTable:   'No hay presentaciones registradas.',
  zeroRecords:  'Sin resultados para tu búsqueda.',
  info:         'Mostrando _START_ a _END_ de _TOTAL_ presentaciones',
  infoEmpty:    'Mostrando 0 a 0 de 0 presentaciones',
  infoFiltered: '(filtrado de _MAX_ presentaciones)',
  lengthMenu:   'Mostrar _MENU_',
  paginate: { first: 'Primero', last: 'Último', next: 'Siguiente', previous: 'Anterior' }
};

document.addEventListener('DOMContentLoaded', function () {
    if (typeof bootstrap === 'undefined') {
      console.error('[Presentaciones] Bootstrap JS no está cargado: los modales no van a abrir. Revisa base.html.');
    }

    moverModalesAlBody();
    inicializarDataTablePresentaciones();
    inicializarModalCrearPresentacion();
    resaltarFilaNueva();

    document.addEventListener('click', function (e) {
        // Cierra cualquier dropdown abierto si se hace clic fuera
        if (!e.target.closest('.dd-wrap')) {
          cerrarDropdownsPres();
          return;
        }

        // Al elegir un enlace del menú (ej. Editar) se cierra el dropdown
        if (e.target.closest('a.dd-item')) {
          cerrarDropdownsPres();
        }
    });

    // El menú usa position: fixed, así que se cierra al hacer scroll
    window.addEventListener('scroll', cerrarDropdownsPres, true);
});

/**
 * Mueve los modales al <body> para que ningún contenedor con
 * transform / overflow / z-index los deje detrás del backdrop.
 */
function moverModalesAlBody() {
  document.querySelectorAll('.modal').forEach(function (modal) {
      if (modal.parentElement !== document.body) {
        document.body.appendChild(modal);
      }
  });
}

function cerrarDropdownsPres() {
  document.querySelectorAll('.dd-menu.open').forEach(m => m.classList.remove('open'));
}

// ═══════ DATATABLE: BUSCADOR + FILTROS + PAGINACIÓN ═══════
function inicializarDataTablePresentaciones() {
  const tabla = document.getElementById('tablaPresentaciones');
  if (!tabla) return;

  if (!window.jQuery || !$.fn.DataTable) {
    console.error('[Presentaciones] jQuery o DataTables no están cargados.');
    return;
  }

  dtPres = $(tabla).DataTable({
      paging: true,
      pageLength: 10,
      lengthMenu: [5, 10, 25, 50, 100],
      searching: true,
      info: true,
      ordering: true,
      order: [],                       // respeta el orden con el que llega desde Django
      autoWidth: false,
      responsive: true,
      columnDefs: [
        { targets: 6, orderable: false, searchable: false }   // columna Acciones
      ],
      language: IDIOMA_PRES,
      dom: '<"row align-items-center mb-2"<"col-sm-6"l><"col-sm-6 text-end">>rt<"row align-items-center mt-3"<"col-sm-6"i><"col-sm-6 text-end"p>>'
  });

  // Los menús "⋯" usan position: fixed: se cierran al cambiar de página u ordenar
  dtPres.on('draw.dt', cerrarDropdownsPres);

  // ── Filtros desplegables: leen los data-* de cada <tr> ──
  $.fn.dataTable.ext.search.push(function (settings, data, dataIndex) {
      if (settings.nTable.id !== 'tablaPresentaciones') return true;   // solo esta tabla

      const tr = dtPres.row(dataIndex).node();
      if (!tr) return true;
      const d = tr.dataset;

      if (filtrosPres.categoria && d.categoria !== filtrosPres.categoria) return false;
      if (filtrosPres.estado && d.activo !== filtrosPres.estado) return false;

      const stock = parseFloat(d.stock) || 0;
      if (filtrosPres.stock === 'con' && stock <= 0) return false;
      if (filtrosPres.stock === 'sin' && stock > 0) return false;

      const precio = parseFloat(d.precio) || 0;
      if (filtrosPres.precioMin !== null && precio < filtrosPres.precioMin) return false;
      if (filtrosPres.precioMax !== null && precio > filtrosPres.precioMax) return false;

      return true;
  });

  enlazarFiltrosPresentaciones();
}

function enlazarFiltrosPresentaciones() {
  const inputBuscar = document.getElementById('buscarPresentacion');
  const selCategoria = document.getElementById('filtroPresCategoria');
  const selEstado = document.getElementById('filtroPresEstado');
  const selStock = document.getElementById('filtroPresStock');
  const inputMin = document.getElementById('filtroPresPrecioMin');
  const inputMax = document.getElementById('filtroPresPrecioMax');
  const btnLimpiar = document.getElementById('filtroPresLimpiar');

  // Buscador de la barra → búsqueda global de DataTables
  if (inputBuscar) {
    inputBuscar.addEventListener('input', function () {
        dtPres.search(this.value.trim()).draw();
    });
  }

  // Llenar el select de categorías con las que existen en la tabla
  if (selCategoria) {
    const nombres = [];
    dtPres.rows().nodes().each(function (tr) {
        const nombre = tr.dataset.categoria;
        if (nombre && nombres.indexOf(nombre) === -1) nombres.push(nombre);
    });
    nombres.sort(function (a, b) { return a.localeCompare(b, 'es'); });
    nombres.forEach(function (nombre) {
        const opt = document.createElement('option');
        opt.value = nombre;
        opt.textContent = nombre;
        selCategoria.appendChild(opt);
    });

    selCategoria.addEventListener('change', function () {
        filtrosPres.categoria = this.value;
        dtPres.draw();
    });
  }

  if (selEstado) {
    selEstado.addEventListener('change', function () {
        filtrosPres.estado = this.value;
        dtPres.draw();
    });
  }

  if (selStock) {
    selStock.addEventListener('change', function () {
        filtrosPres.stock = this.value;
        dtPres.draw();
    });
  }

  // Un input vacío significa "sin límite" (null), no cero
  function leerNumero(input) {
    return input.value === '' ? null : parseFloat(input.value);
  }
  if (inputMin) {
    inputMin.addEventListener('input', function () {
        filtrosPres.precioMin = leerNumero(inputMin);
        dtPres.draw();
    });
  }
  if (inputMax) {
    inputMax.addEventListener('input', function () {
        filtrosPres.precioMax = leerNumero(inputMax);
        dtPres.draw();
    });
  }

  if (btnLimpiar) {
    btnLimpiar.addEventListener('click', function () {
        filtrosPres.categoria = '';
        filtrosPres.estado = '';
        filtrosPres.stock = '';
        filtrosPres.precioMin = null;
        filtrosPres.precioMax = null;

        if (selCategoria) selCategoria.value = '';
        if (selEstado) selEstado.value = '';
        if (selStock) selStock.value = '';
        if (inputMin) inputMin.value = '';
        if (inputMax) inputMax.value = '';
        if (inputBuscar) inputBuscar.value = '';

        dtPres.search('').draw();
    });
  }
}

/**
 * Arma el action del formulario "Nueva Presentación" según el producto elegido.
 * La URL base viene de {% url 'presentacion_crear' 0 %} (data-url-template).
 */
function inicializarModalCrearPresentacion() {
  const form = document.getElementById('form-crear-presentacion');
  const selectProducto = document.getElementById('crear-pres-producto');
  if (!form || !selectProducto) return;

  const plantilla = form.dataset.urlTemplate || '';

  function actualizarAction() {
    if (!selectProducto.value) {
      form.setAttribute('action', '');
      return;
    }
    // Reemplaza el segmento "/0" (con o sin barra final) por el id del producto
    form.setAttribute(
      'action',
      plantilla.replace(/\/0(?=\/|$)/, '/' + selectProducto.value)
    );
  }

  selectProducto.addEventListener('change', actualizarAction);

  form.addEventListener('submit', function (e) {
      if (!selectProducto.value) {
        e.preventDefault();
        selectProducto.focus();
        return;
      }
      actualizarAction();
  });
}

function toggleDropdownPres(btn) {
  const wrap = btn.closest('.dd-wrap');
  const menu = wrap.querySelector('.dd-menu');
  const yaAbierto = menu.classList.contains('open');

  // Cierra todos los demás dropdowns abiertos antes de abrir este
  cerrarDropdownsPres();

  if (!yaAbierto) {
    // Posiciona el menú justo debajo del botón (porque .dd-menu usa position: fixed)
    const rect = btn.getBoundingClientRect();
    menu.style.top = rect.bottom + 4 + 'px';
    menu.style.right = (window.innerWidth - rect.right) + 'px';
    menu.classList.add('open');
  }
}

/**
 * Si la URL trae ?resaltar=<pk>, salta a la página donde está esa fila,
 * la lleva a la vista y limpia el parámetro para que al recargar no se vuelva a marcar.
 * Con paginación la fila puede estar en otra página, por eso se usa la API de DataTables.
 */
function resaltarFilaNueva() {
  if (!dtPres) return;

  // 1. Busca la fila marcada entre TODAS las filas, incluso las de otras páginas
  const nodo = dtPres.rows().nodes().toArray()
  .find(function (n) { return n.classList.contains('fila-resaltada'); });
  if (!nodo) return;

  // 2. Calcula en qué página está y salta a ella
  const indiceFila = dtPres.row(nodo).index();
  const orden = dtPres.rows({ order: 'current', search: 'applied' }).indexes().toArray();
  const posicion = orden.indexOf(indiceFila);
  if (posicion >= 0) {
    dtPres.page(Math.floor(posicion / dtPres.page.len())).draw('page');
  }

  // 3. La lleva a la vista
  nodo.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // 4. Limpia ?resaltar de la URL para que al recargar no se vuelva a marcar
  const url = new URL(window.location.href);
  url.searchParams.delete('resaltar');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
}

// ═══════ EXPORTAR (Excel / PDF / Imprimir) SIN SALIR DE LA PÁGINA ═══════
function nombreArchivoDesdeRespuesta(res, respaldo) {
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
if (!m) return respaldo;
try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

async function descargarReporte(link) {
  const url = link.dataset.url;
  const formato = link.dataset.formato || 'archivo';
  const extension = formato === 'excel' ? 'xlsx' : formato;
  const respaldo = 'presentaciones.' + extension;

  if (link.dataset.ocupado === '1') return;  // evita doble clic mientras descarga
  link.dataset.ocupado = '1';

  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    const tipo = res.headers.get('Content-Type') || '';

    // Si hubo error en el servidor, Django redirige a la lista (HTML) en vez de enviar el archivo
    if (!res.ok || tipo.includes('text/html')) {
      throw new Error('El servidor no devolvió el archivo.');
    }

    const blob = await res.blob();
    const nombre = nombreArchivoDesdeRespuesta(res, respaldo);

    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = nombre;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 10000);
  } catch (err) {
    console.error('Error descargando reporte:', err);
    alert('No se pudo generar el reporte (' + formato + '). Intenta de nuevo.');
  } finally {
    delete link.dataset.ocupado;
  }
}

document.addEventListener('click', function (e) {
    const link = e.target.closest('.js-exportar');
    if (!link) return;

    e.preventDefault();
    e.stopPropagation();

    if (link.dataset.formato === 'imprimir') {
      window.open(link.dataset.url, '_blank', 'noopener');
      return;
    }
    descargarReporte(link);
  }, true);

(function () {
    'use strict';

    // Quita tildes y pasa a minúsculas para comparar
    function norm(s) {
      return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function construir(select) {
      if (select.dataset.psListo) return;
      select.dataset.psListo = '1';

      var placeholder = select.options[0] ? select.options[0].text : 'Selecciona…';
      var items = Array.prototype.slice.call(select.options)
      .filter(function (o) { return o.value !== ''; })
      .map(function (o) { return { value: o.value, text: o.text.trim(), key: norm(o.text) }; });

      // Envolver el select y esconderlo
      var wrap = document.createElement('div');
      wrap.className = 'ps-wrap';
      select.parentNode.insertBefore(wrap, select);
      wrap.appendChild(select);
      select.classList.add('ps-native');
      select.tabIndex = -1;

      // Botón que parece un select
      var trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'form-select prod-input ps-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.textContent = placeholder;

      // Panel con buscador y lista
      var panel = document.createElement('div');
      panel.className = 'ps-panel';
      panel.hidden = true;

      var search = document.createElement('input');
      search.type = 'text';
      search.className = 'form-control prod-input ps-search';
      search.placeholder = 'Buscar producto…';
      search.autocomplete = 'off';

      var list = document.createElement('ul');
      list.className = 'ps-list';
      list.setAttribute('role', 'listbox');

      panel.appendChild(search);
      panel.appendChild(list);
      wrap.appendChild(trigger);
      wrap.appendChild(panel);

      var visibles = [];
      var activo = -1;

      function marcar() {
        Array.prototype.forEach.call(list.children, function (li, i) {
            li.classList.toggle('is-active', i === activo);
            if (i === activo && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
        });
      }

      function pintar(filtro) {
        var palabras = norm(filtro).trim().split(/\s+/).filter(Boolean);
        visibles = items.filter(function (it) {
            return palabras.every(function (p) { return it.key.indexOf(p) !== -1; });
        });

        list.innerHTML = '';
        if (!visibles.length) {
          var vacio = document.createElement('li');
          vacio.className = 'ps-empty';
          vacio.textContent = 'Sin resultados';
          list.appendChild(vacio);
          activo = -1;
          return;
        }

        visibles.forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'ps-item' + (it.value === select.value ? ' is-selected' : '');
            li.setAttribute('role', 'option');
            li.textContent = it.text;
            li.addEventListener('click', function () { elegir(it); });
            list.appendChild(li);
        });

        activo = 0;
        marcar();
      }

      function abrir() {
        panel.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        search.value = '';
        pintar('');
        search.focus();
      }

      function cerrar() {
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
      }

      function elegir(it) {
        select.value = it.value;
        trigger.textContent = it.text;
        // Avisa a otros scripts (por ejemplo el que arma la URL del formulario)
        select.dispatchEvent(new Event('change', { bubbles: true }));
        cerrar();
      }

      function reiniciar() {
        select.value = '';
        trigger.textContent = placeholder;
        cerrar();
      }

      trigger.addEventListener('click', function () {
          if (panel.hidden) abrir(); else cerrar();
      });

      search.addEventListener('input', function () { pintar(search.value); });

      search.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (visibles.length) { activo = Math.min(activo + 1, visibles.length - 1); marcar(); }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (visibles.length) { activo = Math.max(activo - 1, 0); marcar(); }
          } else if (e.key === 'Enter') {
            e.preventDefault(); // evita enviar el formulario
            if (visibles[activo]) elegir(visibles[activo]);
          } else if (e.key === 'Escape') {
            e.stopPropagation(); // que no cierre también el modal
            cerrar();
            trigger.focus();
          }
      });

      document.addEventListener('click', function (e) {
          if (!wrap.contains(e.target)) cerrar();
      });

      // Al cerrar el modal o limpiar el formulario, vuelve a "Selecciona producto"
      var modal = select.closest('.modal');
      if (modal) modal.addEventListener('hidden.bs.modal', reiniciar);
      if (select.form) select.form.addEventListener('reset', function () { setTimeout(reiniciar, 0); });
    }

    function iniciar() {
      document.querySelectorAll('select[data-buscable]').forEach(construir);
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', iniciar);
    } else {
      iniciar();
    }

    // Tu sistema usa htmx: se vuelve a preparar al cambiar de página
    if (!window._psBuscableHtmx) {
      window._psBuscableHtmx = true;
      document.body.addEventListener('htmx:afterSettle', iniciar);
    }
})();
