/**
 * GESTION_LOTES.JS — Gestión de Lotes de Inventario
 * Funcionalidades: gráfico de stock, dropdown de presentación, validación,
 * menú Exportar (todo en segundo plano: no navega, no abre pestañas)
 */

document.addEventListener('DOMContentLoaded', function () {
    try {
      inicializarGraficoProveedores();
    } catch (e) {
      console.error('No se pudo inicializar el gráfico de proveedores:', e);
    }
    inicializarDropdownPresentacion();
    inicializarBuscadorPresentaciones();
    inicializarValidacionFormulario();
    aplicarPreseleccionPresentacion();
    inicializarMenuExportar();
});

/**
 * Menú Exportar (Excel / PDF / Imprimir).
 *
 *  - Excel y PDF: se piden con fetch y se guardan desde un blob.
 *    La pestaña NO navega (no hay círculo de carga ni parpadeo).
 *  - Imprimir: se pide el HTML con fetch y se imprime desde un iframe
 *    invisible. Ya NO se abre una pestaña nueva (era lo que "pestañeaba").
 *  - El clic se atiende en fase de captura sobre window, antes que
 *    cualquier otro manejador global (base.js, transiciones de página, etc.).
 *  - Si algo falla NO se navega: se muestra un aviso discreto.
 */
function inicializarMenuExportar() {
  const contenedor = document.querySelector('.exp-wrap');
  if (!contenedor) return;
  const boton = contenedor.querySelector('.exp-btn');
  if (!boton) return;

  let ocupado = false;

  const cerrarMenu = () => {
    if (window.bootstrap && bootstrap.Dropdown) {
      const instancia = bootstrap.Dropdown.getInstance(boton);
      if (instancia) instancia.hide();
    }
    contenedor.classList.remove('show');
    boton.classList.remove('show');
    boton.setAttribute('aria-expanded', 'false');
    boton.blur();
    if (document.activeElement && contenedor.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  };

  const nombreDesdeCabecera = (resp, respaldo) => {
    const cd = resp.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return m ? decodeURIComponent(m[1]) : respaldo;
};

// ---------- Aviso discreto (abajo a la derecha) ----------
let avisoEl = null;
let avisoTimer = null;
const mostrarAviso = (texto, tipo) => {
  if (!avisoEl) {
    avisoEl = document.createElement('div');
    avisoEl.className = 'exp-toast';
    avisoEl.setAttribute('role', 'status');
    document.body.appendChild(avisoEl);
  }
  clearTimeout(avisoTimer);
  avisoEl.textContent = texto;
  avisoEl.classList.toggle('exp-toast--error', tipo === 'error');
  avisoEl.classList.add('exp-toast--visible');
  if (tipo !== 'cargando') {
    avisoTimer = setTimeout(() => avisoEl.classList.remove('exp-toast--visible'), 2500);
  }
};

// ---------- Excel / PDF ----------
const descargarArchivo = async href => {
  const resp = await fetch(href, { credentials: 'same-origin' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);

  // Si la sesión expiró el servidor devuelve la página de login (HTML)
  const tipo = resp.headers.get('Content-Type') || '';
  if (tipo.includes('text/html')) throw new Error('Respuesta inesperada (¿sesión expirada?)');

  const blob = await resp.blob();
  const nombre = nombreDesdeCabecera(resp, 'lotes');
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// ---------- Imprimir (iframe invisible, sin pestaña nueva) ----------
const imprimirEnSegundoPlano = async href => {
  const resp = await fetch(href, { credentials: 'same-origin' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);

  let html = await resp.text();
  // La página de impresión se auto-imprime con un <script>; se quita
  // porque aquí se llama a print() una sola vez, desde este código.
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');

  await new Promise((resolver, rechazar) => {
      const iframe = document.createElement('iframe');
      iframe.className = 'exp-print-frame';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.tabIndex = -1;

      const limpiar = () => setTimeout(() => iframe.remove(), 500);

      iframe.onload = () => {
        try {
          const w = iframe.contentWindow;
          w.onafterprint = limpiar;
          w.focus();
          w.print();
          resolver();
          // Respaldo por si el navegador no dispara afterprint
          setTimeout(() => iframe.remove(), 120000);
        } catch (err) {
          iframe.remove();
          rechazar(err);
        }
      };
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
  });
};

// En fase de captura sobre window: corre antes que cualquier otro clic global
window.addEventListener('click', async e => {
    const enlace = e.target.closest && e.target.closest('.exp-menu a.dropdown-item');
    if (!enlace || !contenedor.contains(enlace)) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    cerrarMenu();

    if (ocupado) return; // evita descargas duplicadas por doble clic
    ocupado = true;

    const esImprimir = enlace.target === '_blank';
    mostrarAviso(esImprimir ? 'Preparando impresión…' : 'Preparando descarga…', 'cargando');

    try {
      if (esImprimir) {
        await imprimirEnSegundoPlano(enlace.href);
        mostrarAviso('Listo');
      } else {
        await descargarArchivo(enlace.href);
        mostrarAviso('Descarga lista');
      }
    } catch (err) {
      console.error('Exportación falló:', err);
      mostrarAviso('No se pudo completar la exportación. Intenta de nuevo.', 'error');
    } finally {
      ocupado = false;
    }
  }, true);

// Clic central / Ctrl+clic abrirían una pestaña: se bloquea
window.addEventListener('auxclick', e => {
    const enlace = e.target.closest && e.target.closest('.exp-menu a.dropdown-item');
    if (enlace && contenedor.contains(enlace)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

window.addEventListener('pageshow', cerrarMenu);
}

/**
 * Colores del gráfico según el tema actual.
 * Lee las variables --lt-* del CSS de Lotes; si no existen, usa
 * estos mismos tonos como respaldo.
 */
function coloresGraficoSegunTema() {
  const tema = document.documentElement.getAttribute('data-theme');
  const estilos = getComputedStyle(document.documentElement);

  const respaldo = {
    claro: { titulo: '#56708F', label: '#6F819A', grid: 'rgba(77,168,218,0.18)' },
    sepia: { titulo: '#4A3826', label: '#7A6448', grid: 'rgba(138,90,43,0.20)' }
  }[tema] || { titulo: '#dce8f2', label: '#dce8f2', grid: 'rgba(255,255,255,0.06)' };

  const leer = (nombre, valorRespaldo) =>
  (estilos.getPropertyValue(nombre) || '').trim() || valorRespaldo;

  return {
    titulo: leer('--lt-titulo', respaldo.titulo),
    label: leer('--lt-label', respaldo.label),
    grid: respaldo.grid
  };
}

/**
 * Crea el gráfico de barras de stock por producto
 */
function inicializarGraficoProveedores() {
  const canvas = document.getElementById('chartProveedores');
  if (!canvas) return;

  if (typeof Chart === 'undefined') {
    console.warn('Chart.js no está disponible; se omite el gráfico de proveedores.');
    return;
  }

  const configElement = document.getElementById('lotes-config');
  let labels = [];
  let data = [];

  if (configElement) {
    const labelsData = configElement.getAttribute('data-labels');
    const chartData = configElement.getAttribute('data-data');

    if (labelsData && chartData) {
      try {
        labels = JSON.parse(labelsData);
        data = JSON.parse(chartData);
      } catch (e) {
        console.error('Error al parsear datos del gráfico:', e);
      }
    }
  }

  const colores = coloresGraficoSegunTema();

  const grafico = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
            label: 'Unidades en stock',
            data: data,
            backgroundColor: [
              'rgba(62, 181, 229, 0.85)',
              'rgb(190, 87, 231)',
              'rgb(10, 74, 169)',
              'rgba(108, 92, 231, 0.85)',
              'rgba(155, 254, 218, 0.85)'
            ],
            borderColor: ['#4195c9', '#d059ff', '#014ab0', '#6c5ce7', '#9bfebc'],
            borderWidth: 1,
            borderRadius: 5
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            grid: { color: colores.grid },
            ticks: { color: colores.label, font: { size: 10 } }
          },
          y: {
            grid: { display: false },
            ticks: { color: colores.titulo, font: { size: 11, weight: '600' } }
          }
        }
      }
  });

  // Si cambia el tema (data-theme en <html>), se recolorea el gráfico al instante
  const observador = new MutationObserver(() => {
      const c = coloresGraficoSegunTema();
      grafico.options.scales.x.grid.color = c.grid;
      grafico.options.scales.x.ticks.color = c.label;
      grafico.options.scales.y.ticks.color = c.titulo;
      grafico.update('none');
  });
  observador.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
  });
}

/**
 * Sincroniza el dropdown visual con el select oculto
 */
function inicializarDropdownPresentacion() {
  const selLote = document.getElementById('select-presentacion-lote');
  const inputProducto = document.getElementById('input-producto-lote');
  if (!selLote || !inputProducto) return;

  document.querySelectorAll('.presentacion-lote-item').forEach(item => {
      item.addEventListener('click', e => {
          e.preventDefault();
          selLote.value = item.dataset.value;
          inputProducto.value = item.dataset.productoPk;
          document.getElementById('presentacion-lote-label').textContent = item.textContent.trim();
      });
  });
}

/**
 * Si llegamos desde Bodega con ?presentacion=<pk>, selecciona esa
 * presentación automáticamente y lleva al usuario directo al formulario.
 */
function aplicarPreseleccionPresentacion() {
  const contenedor = document.getElementById('lotes-preseleccion');
  if (!contenedor) return;

  const pk = contenedor.dataset.presentacion;
  if (!pk) return;

  const item = document.querySelector(`.presentacion-lote-item[data-value="${pk}"]`);
  if (!item) return;

  item.click();

  const formulario = document.getElementById('form-lote');
  if (formulario) {
    formulario.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/**
 * Validación del formulario antes de enviar
 */
function inicializarValidacionFormulario() {
  const formLote = document.getElementById('form-lote');
  const selLote = document.getElementById('select-presentacion-lote');

  if (!formLote || !selLote) return;

  formLote.addEventListener('submit', e => {
      if (!selLote.value) {
        e.preventDefault();
        const btn = document.getElementById('presentacion-lote-btn');
        if (btn) {
          btn.style.borderColor = '#e74c3c';
          btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
  });

  document.querySelectorAll('.lote-spin-btn').forEach(btn => {
      btn.addEventListener('click', () => {
          const input = document.getElementById(btn.dataset.target);
          if (!input) return;
          const step = parseFloat(input.dataset.salto) || parseFloat(input.step) || 1;
          const min = input.min !== '' ? parseFloat(input.min) : -Infinity;
          let valor = parseFloat(input.value) || 0;
          valor = btn.classList.contains('lote-spin-up') ? valor + step : valor - step;
          if (valor < min) valor = min;
          input.value = valor;
          input.dispatchEvent(new Event('input', { bubbles: true }));
      });
  });
}

/**
 * Buscador dentro del desplegable de presentaciones.
 * Filtra por nombre de producto o de presentación (sin tildes ni mayúsculas).
 */
function inicializarBuscadorPresentaciones() {
  const buscador = document.getElementById('buscador-presentacion-lote');
  const menu = document.querySelector('.lote-presentacion-menu');
  const btn = document.getElementById('presentacion-lote-btn');
  const sinResultados = document.getElementById('presentacion-sin-resultados');
  if (!buscador || !menu || !btn) return;

  const limpiar = t => (t || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().trim();

  // Agrupa cada producto (encabezado) con sus presentaciones
  const grupos = [];
  let actual = null;
  menu.querySelectorAll(':scope > li').forEach(li => {
      const encabezado = li.querySelector('.dropdown-header');
      const item = li.querySelector('.presentacion-lote-item');
      if (encabezado) {
        actual = { li, producto: limpiar(encabezado.textContent), items: [] };
        grupos.push(actual);
      } else if (item && actual) {
        actual.items.push({ li, texto: limpiar(item.textContent) });
      }
  });

  function filtrar() {
    const terminos = limpiar(buscador.value).split(/\s+/).filter(Boolean);
    let visibles = 0;

    grupos.forEach(g => {
        let hayVisible = false;
        g.items.forEach(it => {
            const texto = g.producto + ' ' + it.texto;
            const coincide = terminos.every(t => texto.includes(t));
            it.li.classList.toggle('d-none', !coincide);
            if (coincide) { hayVisible = true; visibles++; }
        });
        g.li.classList.toggle('d-none', !hayVisible);
    });

    if (sinResultados) {
      sinResultados.classList.toggle('d-none', visibles > 0 || terminos.length === 0);
    }
  }

  buscador.addEventListener('input', filtrar);

  // Hacer clic en el buscador no debe cerrar el desplegable
  buscador.closest('.lote-buscador-item').addEventListener('click', e => e.stopPropagation());

  buscador.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();      // evita enviar el formulario
        e.stopPropagation();
        const primero = menu.querySelector('li:not(.d-none) > .presentacion-lote-item');
        if (primero) primero.click();
        return;
      }
      // Escape y flechas siguen funcionando con Bootstrap; el resto se queda en el campo
      if (!['Escape', 'ArrowDown', 'ArrowUp'].includes(e.key)) e.stopPropagation();
  });

  // Al abrir: foco en el buscador. Al cerrar: se limpia el filtro.
  const dropdown = btn.closest('.dropdown');
  dropdown.addEventListener('shown.bs.dropdown', () => buscador.focus());
  dropdown.addEventListener('hidden.bs.dropdown', () => {
      buscador.value = '';
      filtrar();
  });
}
