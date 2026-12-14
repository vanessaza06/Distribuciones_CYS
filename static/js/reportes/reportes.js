/**
 * REPORTES.JS — Reportes y Análisis
 * DataTables (historial + modales), filtros del historial y gráficas en tarjetas
 */

/* ══════════════════════════════════════════════════════════
   Mantener la posición al filtrar (sin saltos ni movimiento)
══════════════════════════════════════════════════════════ */
var CYS_POS_KEY = 'cys-reportes-pos';
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

/* Busca el contenedor que realmente hace scroll (o null si es la ventana) */
function cysScroller(el) {
    while (el && el !== document.body) {
        var oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
        el = el.parentElement;
    }
    return null;
}

function cysGuardarPosicion() {
    var sec = document.getElementById('historial-ventas');
    if (!sec) return;
    try {
        sessionStorage.setItem(CYS_POS_KEY, String(sec.getBoundingClientRect().top));
    } catch (err) { /* sessionStorage no disponible */ }
}

function cysRestaurarPosicion() {
    var guardado = null;
    try { guardado = sessionStorage.getItem(CYS_POS_KEY); } catch (err) {}
    var sec = document.getElementById('historial-ventas');
    if (guardado === null || !sec) return;

    var delta = sec.getBoundingClientRect().top - parseFloat(guardado);
    var sc = cysScroller(sec);
    if (sc) sc.scrollTop += delta;
    else window.scrollBy(0, delta);
}

(function () {
    // Sin animaciones ni "snap" mientras se restaura
    var st = document.createElement('style');
    st.textContent = 'html,body,.cys-snap-section{scroll-behavior:auto !important;}';
    document.head.appendChild(st);

    function restaurar() { cysRestaurarPosicion(); }
    document.addEventListener('DOMContentLoaded', restaurar);
    window.addEventListener('load', function () {
        restaurar();
        // DataTables cambia alturas después; reajusta y limpia
        setTimeout(function () {
            restaurar();
            try { sessionStorage.removeItem(CYS_POS_KEY); } catch (err) {}
        }, 150);
    });

    // Botones Filtrar / Limpiar
    document.addEventListener('submit', function (e) {
        if (e.target.closest && e.target.closest('#historial-ventas')) cysGuardarPosicion();
    });
    document.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.js-limpiar-historial')) cysGuardarPosicion();
    });
})();

/* Placeholders de las tablas que no tienen buscador en el HTML */
var CYS_DT_BUSCADORES = {
    'tabla-modal-entradas':       'Buscar producto, orden...',
    'tabla-modal-compras':        'Buscar proveedor, producto...',
    'tabla-modal-rd-top':         'Buscar producto...',
    'tabla-modal-av-recientes':   'Buscar producto, cliente...',
    'tabla-modal-av-top-resumen': 'Buscar producto...'
};

(function inyectarEstilosBuscador() {
    if (document.getElementById('cys-dt-toolbar-css')) return;
    var st = document.createElement('style');
    st.id = 'cys-dt-toolbar-css';
    st.textContent = '.cys-dt-toolbar{padding:12px 20px;}';
    document.head.appendChild(st);
})();

/* Buscador con el estilo del Historial de Ventas */
function cysBuildSearch($, $tabla, table, placeholder) {
    var $bar = $(
        '<div class="cys-hv-filters cys-dt-toolbar">' +
        '<div class="cys-hv-date-group">' +
        '<div class="cys-hv-search-wrap">' +
        '<i class="bi bi-search cys-hv-search-icon"></i>' +
        '<input type="text" class="cys-hv-search-input">' +
        '</div></div></div>'
    );

    var $input = $bar.find('input');
    $input.attr('placeholder', placeholder || 'Buscar...');
    $input.on('input', function () {
        table.search(this.value).draw();
    });

    var $wrap = $tabla.closest('.table-responsive');
    if (!$wrap.length) $wrap = $tabla;
    $wrap.before($bar);
}

/* Elimina filas "vacías" o incompletas (p. ej. una fila con colspan) que
   rompen DataTables con: "Requested unknown parameter '1' for row 0".
   El mensaje de "sin datos" lo muestra DataTables con language.emptyTable. */
function cysLimpiarFilasInvalidas($tabla) {
    var columnas = $tabla.find('thead tr:first').children('th, td').length;

    $tabla.find('tbody tr').each(function () {
        var $celdas = $(this).children('td, th');
        var tieneColspan = $celdas.filter('[colspan]').length > 0;
        if (tieneColspan || (columnas && $celdas.length < columnas)) {
            $(this).remove();
        }
    });
}

/* DataTable con pie propio (info + paginación) */
function cysInitDataTable($, $tabla, cfg) {
    cfg = cfg || {};

    var label = cfg.label || 'registros';
    var icon = cfg.icon || 'bi-inbox';
    var msgVacio = cfg.emptyMsg || 'No hay datos registrados.';
    var pageLength = parseInt(cfg.pageLength, 10) || 10;

    cysLimpiarFilasInvalidas($tabla);

    var table = $tabla.DataTable({
        paging: true,
        searching: true,
        info: true,
        lengthChange: false,
        pageLength: pageLength,
        ordering: true,
        order: [],
        autoWidth: false,
        dom: 'rt',
        language: {
            emptyTable: '<div class="cys-empty-box"><i class="bi ' + icon + '"></i>' + msgVacio + '</div>',
            zeroRecords: '<div class="cys-empty-box"><i class="bi bi-search"></i>No se encontraron resultados.</div>'
        }
    });

    var $info = cfg.$info;
    var $pag = cfg.$pag;

    if (!$info || !$info.length || !$pag || !$pag.length) {
        var $wrap = $tabla.closest('.table-responsive');
        if (!$wrap.length) $wrap = $tabla;

        var $footer = $(
            '<div class="cys-hv-table-footer">' +
            '<span class="cys-hv-showing-info"></span>' +
            '<div class="cys-hv-pagination-wrap"></div>' +
            '</div>'
        );
        $wrap.after($footer);
        $info = $footer.find('.cys-hv-showing-info');
        $pag = $footer.find('.cys-hv-pagination-wrap');
    }

    function btn(texto, page, disabled, active) {
        return '<button type="button" class="cys-pag-btn' + (active ? ' active' : '') + '"' +
            ' data-page="' + page + '"' + (disabled ? ' disabled' : '') + '>' + texto + '</button>';
    }

    function renderFooter() {
        var i = table.page.info();

        if (i.recordsDisplay === 0) {
            $info.text('Mostrando 0 a 0 de 0 ' + label);
            $pag.empty();
            return;
        }

        var txt = 'Mostrando ' + (i.start + 1) + ' a ' + i.end +
            ' de ' + i.recordsDisplay + ' ' + label;
        if (i.recordsDisplay !== i.recordsTotal) {
            txt += ' (filtrado de ' + i.recordsTotal + ')';
        }
        $info.text(txt);

        if (i.pages <= 1) {
            $pag.empty();
            return;
        }

        var actual = i.page;
        var html = '';

        html += btn('Primero', 'first', actual === 0);
        html += btn('Anterior', 'prev', actual === 0);

        var ini = Math.max(0, Math.min(actual - 2, i.pages - 5));
        var fin = Math.min(i.pages - 1, ini + 4);

        if (ini > 0) {
            html += btn('1', 0, false, false);
            if (ini > 1) html += '<span class="cys-pag-dots">...</span>';
        }
        for (var p = ini; p <= fin; p++) {
            html += btn(p + 1, p, false, p === actual);
        }
        if (fin < i.pages - 1) {
            if (fin < i.pages - 2) html += '<span class="cys-pag-dots">...</span>';
            html += btn(i.pages, i.pages - 1, false, false);
        }

        html += btn('Siguiente', 'next', actual === i.pages - 1);
        html += btn('Último', 'last', actual === i.pages - 1);

        $pag.html(html);
    }

    $pag.on('click', 'button[data-page]', function () {
        var d = $(this).data('page');
        if (d === 'first') table.page('first');
        else if (d === 'last') table.page('last');
        else if (d === 'prev') table.page('previous');
        else if (d === 'next') table.page('next');
        else table.page(parseInt(d, 10));
        table.draw('page');
    });

    table.on('draw', renderFooter);
    renderFooter();

    var tieneBuscadorExterno = false;
    if (cfg.searchId) {
        var $input = $('#' + cfg.searchId);
        if ($input.length) {
            tieneBuscadorExterno = true;
            $input.on('input', function () {
                // Si se indica una columna, busca solo en ella
                var destino = cfg.searchColumn !== undefined
                    ? table.column(cfg.searchColumn)
                    : table;
                destino.search(this.value);
                table.draw();
            });
        }
    }

    var idTabla = $tabla.attr('id');
    var placeholder = cfg.buscador || CYS_DT_BUSCADORES[idTabla];
    if (placeholder && !tieneBuscadorExterno) {
        cysBuildSearch($, $tabla, table, placeholder);
    }

    return table;
}

/* DataTables: Historial de Ventas + modales */
(function initDataTables() {
    if (!window.jQuery) {
        console.warn('[reportes.js] jQuery no está cargado; se omiten los DataTables.');
        return;
    }

    var $ = window.jQuery;

    $(document).ready(function () {

        var tablaHistorial = null;

        if (!$.fn.DataTable) {
            console.warn('[reportes.js] DataTables no está cargado.');
        } else {

            /* Los errores de DataTables van a la consola, no a una alerta del navegador */
            $.fn.dataTable.ext.errMode = 'none';

            var $tabla = $('#reportes-table');
            if ($tabla.length) {
                var msgVacio = $tabla.data('empty-msg') || 'No hay ventas registradas aún.';
                tablaHistorial = cysInitDataTable($, $tabla, {
                    label: 'ventas',
                    icon: 'bi-bar-chart',
                    emptyMsg: msgVacio,
                    pageLength: 10,
                    searchId: 'buscar-historial',
                    searchColumn: 2, // columna "Producto"
                    $info: $('#cys-dt-info'),
                    $pag: $('#cys-dt-pagination')
                });
            }

            $('table.cys-dt').each(function () {
                var $t = $(this);
                if ($.fn.DataTable.isDataTable(this)) return;

                $t.css('width', '100%');

                cysInitDataTable($, $t, {
                    label: $t.data('dt-label') || 'registros',
                    icon: $t.data('dt-icon') || 'bi-inbox',
                    emptyMsg: $t.data('dt-empty') || 'No hay datos registrados.',
                    pageLength: $t.data('dt-page') || 10,
                    searchId: $t.data('dt-search') || null
                });
            });

            /* Filtros del panel: categoría, estado, stock, precio */
            $.fn.dataTable.ext.search.push(function (settings, data, dataIndex) {
                if (settings.nTable.id !== 'reportes-table') return true;

                var tr = settings.aoData[dataIndex] && settings.aoData[dataIndex].nTr;
                if (!tr) return true;

                var cat    = $('#filtro-categoria').val();
                var estado = $('#filtro-estado').val();
                var stockF = $('#filtro-stock').val();
                var pMin   = parseFloat($('#filtro-precio-min').val());
                var pMax   = parseFloat($('#filtro-precio-max').val());

                if (cat && (tr.dataset.cat || '') !== cat) return false;
                if (estado && (tr.dataset.estado || '') !== estado) return false;

                if (stockF) {
                    var s = parseFloat(tr.dataset.stock) || 0;
                    var nivel = s === 0 ? 'agotado' : (s <= 10 ? 'bajo' : 'ok');
                    if (nivel !== stockF) return false;
                }

                var precio = parseFloat(tr.dataset.precio) || 0;
                if (!isNaN(pMin) && precio < pMin) return false;
                if (!isNaN(pMax) && precio > pMax) return false;

                return true;
            });

            var redibujarHistorial = function () {
                if (tablaHistorial) tablaHistorial.draw();
            };

            $('#filtro-categoria, #filtro-estado, #filtro-stock').on('change', redibujarHistorial);
            $('#filtro-precio-min, #filtro-precio-max').on('input', redibujarHistorial);

            $('#btn-limpiar-filtros').on('click', function () {
                var hayFechas = $('#filtro-fecha-inicio').val() || $('#filtro-fecha-fin').val();

                $('#filtro-categoria, #filtro-estado, #filtro-stock, #filtro-precio-min, #filtro-precio-max').val('');
                $('#buscar-historial').val('');

                if (hayFechas) {
                    // Las fechas se filtran en el servidor: recargar sin parámetros
                    cysGuardarPosicion();
                    window.location.href = window.location.pathname;
                    return;
                }
                if (tablaHistorial) {
                    tablaHistorial.columns().search('');
                    tablaHistorial.search('').draw();
                }
            });

            $('#panelFiltrosHistorial')
                .on('show.bs.collapse', function () { $('#btn-toggle-filtros').addClass('is-open'); })
                .on('hide.bs.collapse', function () { $('#btn-toggle-filtros').removeClass('is-open'); });

            if ($('#panelFiltrosHistorial').hasClass('show')) {
                $('#btn-toggle-filtros').addClass('is-open');
            }
        }

        /* Filtros de fecha (recargan desde el servidor) */
        function enlazarFechasReportes() {
            var $fi = $('#filtro-fecha-inicio');
            var $ff = $('#filtro-fecha-fin');
            var vi = $fi.val();
            var vf = $ff.val();

            // Solo limita el calendario; NUNCA cambia la fecha que escribiste
            if (vi) $ff.attr('min', vi);
            else $ff.removeAttr('min');

            if (vf) $fi.attr('max', vf);
            else $fi.removeAttr('max');
        }

        function syncExportLinks() {
            var fi = $('#filtro-fecha-inicio').val() || '';
            var ff = $('#filtro-fecha-fin').val() || '';
            var p = '&fecha_inicio=' + fi + '&fecha_fin=' + ff;
            $('#btn-export-excel').attr('href', '?export=excel&seccion=ventas' + p);
            $('#btn-export-pdf').attr('href', '?export=pdf&seccion=ventas' + p);
            $('#btn-export-print').attr('href', '?export=imprimir&seccion=ventas' + p);
        }

        /* Espera a que termines de escribir/elegir y solo filtra con fechas completas */
        var cysTimerFechas = null;
        function fechaCompleta(v) {
            return !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && parseInt(v.slice(0, 4), 10) >= 1900);
        }

        function alCambiarFecha(origen) {
            clearTimeout(cysTimerFechas);
            cysTimerFechas = setTimeout(function () {
                var vi = $('#filtro-fecha-inicio').val();
                var vf = $('#filtro-fecha-fin').val();
                if (!fechaCompleta(vi) || !fechaCompleta(vf)) return;
                enlazarFechasReportes();
                syncExportLinks();
                aplicarFiltro(origen);
            }, 450);
        }

        $('#filtro-fecha-inicio').on('change', function () { alCambiarFecha('ini'); });
        $('#filtro-fecha-fin').on('change', function () { alCambiarFecha('fin'); });

        enlazarFechasReportes();
        syncExportLinks();
    });
})();

/* ══════════════════════════════════════════════════════════
   FILTRO POR FECHAS SIN RECARGAR LA PÁGINA
   Pide los datos al servidor por detrás (fetch) y reemplaza solo
   las filas de las tablas. La pantalla no se mueve.
══════════════════════════════════════════════════════════ */
var CYS_TABLAS_FILTRADAS = [
    'reportes-table',
    'tabla-modal-av-recientes',
    'tabla-modal-av-ventas',
    'tabla-modal-av-top-resumen',
    'tabla-modal-av-top'
];
var cysFiltroReq = 0;

function aplicarFiltro(origen) {
    var elFi = document.getElementById('filtro-fecha-inicio');
    var elFf = document.getElementById('filtro-fecha-fin');
    var fi = elFi ? elFi.value : '';
    var ff = elFf ? elFf.value : '';

    // Rango invertido: no se modifica ninguna fecha, simplemente no se filtra
    if (fi && ff && fi > ff) return;

    var params = new URLSearchParams();
    if (fi) params.set('fecha_inicio', fi);
    if (ff) params.set('fecha_fin', ff);
    var qs = params.toString();
    var url = window.location.pathname + (qs ? '?' + qs : '');

    // Enlaces de exportación del historial al día
    var p = '&fecha_inicio=' + fi + '&fecha_fin=' + ff;
    var bx = document.getElementById('btn-export-excel');
    var bp = document.getElementById('btn-export-pdf');
    var bi = document.getElementById('btn-export-print');
    if (bx) bx.setAttribute('href', '?export=excel&seccion=ventas' + p);
    if (bp) bp.setAttribute('href', '?export=pdf&seccion=ventas' + p);
    if (bi) bi.setAttribute('href', '?export=imprimir&seccion=ventas' + p);

    cysCargarVentas(url);
}

function cysCargarVentas(url) {
    var $ = window.jQuery;
    if (!$ || !$.fn.DataTable || !window.fetch || !window.DOMParser) {
        cysGuardarPosicion();
        window.location.href = url;
        return;
    }

    var miReq = ++cysFiltroReq;
    var sec = document.getElementById('historial-ventas');
    var sc = cysScroller(sec);
    var yWin = window.pageYOffset;
    var yBox = sc ? sc.scrollTop : 0;

    fetch(url, {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
    })
    .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
    })
    .then(function (html) {
        if (miReq !== cysFiltroReq) return; // llegó una respuesta más nueva
        var doc = new DOMParser().parseFromString(html, 'text/html');

        // 1) Filas de las tablas (historial + modal Análisis de ventas)
        CYS_TABLAS_FILTRADAS.forEach(function (id) {
            var nuevo = doc.getElementById(id);
            var actual = document.getElementById(id);
            if (!nuevo || !actual || !$.fn.DataTable.isDataTable(actual)) return;

            var dt = $(actual).DataTable();

            if (id === 'reportes-table') {
                var msg = nuevo.getAttribute('data-empty-msg') || 'No hay ventas registradas aún.';
                dt.settings()[0].oLanguage.sEmptyTable =
                    '<div class="cys-empty-box"><i class="bi bi-bar-chart"></i>' + msg + '</div>';
            }

            var filas = $(nuevo).find('tbody tr').toArray().map(function (tr) {
                return document.importNode(tr, true);
            });
            dt.clear();
            if (filas.length) dt.rows.add($(filas));
            dt.draw();
        });

        // 2) Aviso de "Filtros activos"
        $('#historial-ventas .cys-busqueda-activa').remove();
        var avisoNuevo = doc.querySelector('#historial-ventas .cys-busqueda-activa');
        if (avisoNuevo) {
            $('#historial-ventas form.mp-filters').after(document.importNode(avisoNuevo, true));
        }

        // 3) Botones Filtrar / Limpiar
        var accNuevo = doc.querySelector('#historial-ventas .mp-adv__actions');
        var accActual = document.querySelector('#historial-ventas .mp-adv__actions');
        if (accNuevo && accActual) accActual.innerHTML = accNuevo.innerHTML;

        // 4) Números del modal y de la tarjeta Análisis de ventas
        var kN = doc.querySelectorAll('.cys-av-kpi-card__val');
        var kA = document.querySelectorAll('.cys-av-kpi-card__val');
        kA.forEach(function (el, i) { if (kN[i]) el.textContent = kN[i].textContent; });

        var sN = doc.querySelectorAll('.cys-card--analisis .cys-report-card__stat-num');
        var sA = document.querySelectorAll('.cys-card--analisis .cys-report-card__stat-num');
        sA.forEach(function (el, i) { if (sN[i]) el.textContent = sN[i].textContent; });

        // 5) Enlaces Excel/PDF del modal Análisis de ventas
        var eN = doc.querySelectorAll('#modalAnalisisVentas .cys-export-btn');
        var eA = document.querySelectorAll('#modalAnalisisVentas .cys-export-btn');
        eA.forEach(function (el, i) {
            if (eN[i]) el.setAttribute('href', eN[i].getAttribute('href'));
        });

        // 6) Actualizar la URL sin recargar
        if (window.history && history.replaceState) history.replaceState(null, '', url);

        // 7) Dejar el scroll exactamente donde estaba
        window.scrollTo(0, yWin);
        if (sc) sc.scrollTop = yBox;
    })
    .catch(function (err) {
        console.error('[reportes.js] Falló el filtro sin recarga, recargando:', err);
        cysGuardarPosicion();
        window.location.href = url;
    });
}

/* Interceptar "Filtrar" y "Limpiar" ANTES que htmx/el navegador */
document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.closest || !f.closest('#historial-ventas')) return;
    e.preventDefault();
    e.stopPropagation();
    aplicarFiltro();
}, true);

document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('.js-limpiar-historial') : null;
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();

    var fi = document.getElementById('filtro-fecha-inicio');
    var ff = document.getElementById('filtro-fecha-fin');
    if (fi) { fi.value = ''; fi.removeAttribute('max'); }
    if (ff) { ff.value = ''; ff.removeAttribute('min'); }
    aplicarFiltro();
}, true);

/* ══════════════════════════════════════════════════════════
   Mantener las fechas seleccionadas en los campos "Desde" / "Hasta"
══════════════════════════════════════════════════════════ */
function cysFijarFecha(el, valor) {
    if (!el) return;
    el.value = valor || '';
    // También como atributo: así sobrevive al historial de htmx / copias del DOM
    if (valor) el.setAttribute('value', valor);
    else el.removeAttribute('value');
}

function cysSyncFechasDesdeURL() {
    var params = new URLSearchParams(window.location.search);
    cysFijarFecha(document.getElementById('filtro-fecha-inicio'), params.get('fecha_inicio'));
    cysFijarFecha(document.getElementById('filtro-fecha-fin'), params.get('fecha_fin'));
}

// Cada vez que eliges una fecha, queda guardada en el campo
document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || (el.id !== 'filtro-fecha-inicio' && el.id !== 'filtro-fecha-fin')) return;
    cysFijarFecha(el, el.value);
}, true);

// Al volver a la página (atrás/adelante, htmx, caché) se restauran desde la URL
window.addEventListener('pageshow', function (e) { if (e.persisted) cysSyncFechasDesdeURL(); });
document.addEventListener('htmx:historyRestore', cysSyncFechasDesdeURL);
document.addEventListener('DOMContentLoaded', cysSyncFechasDesdeURL);

/* Reajustar columnas en modales y pestañas */
function ajustarDataTablesVisibles(contexto) {
    if (!window.jQuery || !window.jQuery.fn.DataTable) return;
    var $ = window.jQuery;
    var $root = contexto ? $(contexto) : $(document);
    $root.find('table.cys-dt').each(function () {
        if ($.fn.DataTable.isDataTable(this)) {
            $(this).DataTable().columns.adjust();
        }
    });
}

document.addEventListener('shown.bs.modal', function (e) {
    ajustarDataTablesVisibles(e.target);
});

document.addEventListener('shown.bs.tab', function (e) {
    var modal = e.target.closest ? e.target.closest('.modal') : null;
    ajustarDataTablesVisibles(modal || document);
});

/* Análisis de ventas: navegación lateral */
function avSetTab(tab) {
    ['resumen', 'fecha', 'top'].forEach(function (t) {
        var panel = document.getElementById('avPanel-' + t);
        var btn = document.getElementById('avNav-' + t);
        if (!panel || !btn) return;
        if (t === tab) {
            panel.classList.remove('cys-av-panel--hidden');
            btn.classList.add('active');
        } else {
            panel.classList.add('cys-av-panel--hidden');
            btn.classList.remove('active');
        }
    });

    var panelActivo = document.getElementById('avPanel-' + tab);
    if (panelActivo) ajustarDataTablesVisibles(panelActivo);
}

/* Gráficas en tarjetas */
var CYS_CHART_PALETTE = ['#A78BFA', '#3ECF8E'];

function cysColorAcento() {
    var c = getComputedStyle(document.documentElement)
        .getPropertyValue('--azul-claro').trim();
    return c || '#B3271C';
}

function parseNumeroStat(raw) {
    var t = String(raw).trim();
    var esPorcentaje = t.indexOf('%') !== -1;

    t = t.replace(/[^0-9.,\-]/g, '');

    if (esPorcentaje) {
        return parseFloat(t.replace(',', '.')) || 0;
    }
    return parseFloat(t.replace(/[.,]/g, '')) || 0;
}

function toggleCardChart(btn) {
    var card = btn.closest('.cys-card');
    if (!card) return;
    var wrap = card.querySelector('.cys-report-card__chart-wrap');
    var layout = card.querySelector('.cys-report-card-layout');
    if (!wrap || !layout) return;

    var yaEnModoGrafica = card.classList.contains('cys-card--chart-mode');

    if (!yaEnModoGrafica && typeof Chart === 'undefined') {
        console.error('[reportes.js] Chart.js no está cargado (revisa vendor/chartjs/chart.umd.min.js).');
        return;
    }

    var mostrandoGrafica = card.classList.toggle('cys-card--chart-mode');
    btn.classList.toggle('is-active', mostrandoGrafica);

    swapChartToggleIcon(btn, card, mostrandoGrafica);

    if (mostrandoGrafica) {
        layout.classList.add('d-none');
        wrap.classList.remove('d-none');

        if (!wrap.dataset.rendered) {
            renderReportCardChart(wrap, card);
            wrap.dataset.rendered = '1';
        }
    } else {
        layout.classList.remove('d-none');
        wrap.classList.add('d-none');
    }
}

function swapChartToggleIcon(btn, card, mostrandoGrafica) {
    var icon = btn.querySelector('i');
    if (!icon) return;

    if (mostrandoGrafica) {
        if (!icon.dataset.originalClass) {
            icon.dataset.originalClass = icon.className;
        }
        var cardIcon = card.querySelector('.cys-report-card-icon--large i');
        if (cardIcon) {
            icon.className = cardIcon.className;
        }
    } else if (icon.dataset.originalClass) {
        icon.className = icon.dataset.originalClass;
    }
}

function renderReportCardChart(wrap, card) {
    var statItems = card.querySelectorAll('.cys-report-card__stat-item');

    var labels = [];
    var data = [];
    var colors = [];

    var colorIndex = 0;
    CYS_CHART_PALETTE = [cysColorAcento(), cysColorAcento()];
    statItems.forEach(function (item) {
        var numEl = item.querySelector('.cys-report-card__stat-num');
        var labelEl = item.querySelector('.cys-report-card__stat-label');
        if (!numEl || !labelEl) return;

        var rawText = numEl.textContent.trim();
        if (!/\d/.test(rawText)) return;

        var valorNumerico = parseNumeroStat(rawText);
        var color = CYS_CHART_PALETTE[colorIndex % CYS_CHART_PALETTE.length];
        colorIndex++;

        labels.push(labelEl.textContent.trim());
        data.push(valorNumerico);
        colors.push(color);
    });

    if (data.length === 0) {
        wrap.innerHTML = '<div class="cys-empty-box cys-empty-box--mini">Sin datos suficientes para graficar.</div>';
        return;
    }

    var canvas = wrap.querySelector('canvas');
    if (!canvas || typeof Chart === 'undefined') return;

    new Chart(canvas, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors,
                borderRadius: 6,
                maxBarThickness: 42
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 500 },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#1a1a1a',
                    borderColor: cysColorAcento(),
                    borderWidth: 1,
                    titleColor: '#fff',
                    bodyColor: '#EAF3FA'
                }
            },
            scales: {
                x: {
                    ticks: { color: '#8FA3B1', font: { size: 10 } },
                    grid: { display: false }
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: '#8FA3B1', font: { size: 10 }, precision: 0 },
                    grid: { color: 'rgba(255,255,255,0.05)' }
                }
            }
        }
    });
}

/* Mover modales a <body> para que no queden bajo el backdrop */
function moverModalesABody() {
    document.querySelectorAll('.modal').forEach(function (el) {
        if (el.parentElement !== document.body) {
            document.body.appendChild(el);
        }
    });
}

function abrirModalDeTarjeta(card) {
    var targetSel = card.getAttribute('data-cys-modal-target');
    var modalEl = targetSel ? document.querySelector(targetSel) : null;

    if (!modalEl) {
        console.error('[reportes.js] No se encontró el modal:', targetSel);
        return;
    }
    if (!window.bootstrap || !bootstrap.Modal) {
        console.error('[reportes.js] Bootstrap JS no está cargado; no se puede abrir el modal.');
        return;
    }
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function initReportesUI() {
    moverModalesABody();

    document.querySelectorAll('.cys-report-card__chart-toggle').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            toggleCardChart(this);
        });
    });

    document.querySelectorAll('.cys-card--interactive[data-cys-modal-target]').forEach(function (card) {

        function intentarAbrirModal(e) {
            if (e.target.closest('.cys-report-card__chart-toggle')) return;
            if (card.classList.contains('cys-card--chart-mode')) return;
            abrirModalDeTarjeta(card);
        }

        card.addEventListener('click', intentarAbrirModal);

        card.setAttribute('tabindex', card.getAttribute('tabindex') || '0');
        card.setAttribute('role', card.getAttribute('role') || 'button');
        card.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            if (e.target.closest('.cys-report-card__chart-toggle')) return;
            e.preventDefault();
            intentarAbrirModal(e);
        });
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReportesUI);
} else {
    initReportesUI();
}
