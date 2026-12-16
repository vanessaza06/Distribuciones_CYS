/**
 * VENTAS.JS — static/js/ventas/ventas.js
 * Punto de venta, historial, filtros, exportación y modales de caja.
 */
(function () {
    'use strict';

    function obtenerConfigVentas() {
      const root = document.getElementById('ventasPageRoot');
      return {
        cajaAbierta: root?.dataset.cajaAbierta === 'true',
        urlExportWord: root?.dataset.urlExportWord || '/ventas/exportar/word/',
        urlExportExcel: root?.dataset.urlExportExcel || '/ventas/exportar/excel/',
        urlExportPdf: root?.dataset.urlExportPdf || '/ventas/exportar/pdf/',
        urlApertura: root?.dataset.urlAperturaCaja || '/ventas/caja/apertura/',
        urlCierre: root?.dataset.urlCierreCaja || '/ventas/caja/cierre/',
        csrfToken: root?.dataset.csrf || '',
      };
    }

    const CAJA_ABIERTA = obtenerConfigVentas().cajaAbierta;

    // ══ DROPDOWN DE ACCIONES EN HISTORIAL DE VENTAS (3 PUNTOS) ══
    function toggleDropdownVentas(btn) {
      const wrap = btn.closest('.dd-wrap');
      if (!wrap) return;
      const menu = wrap.querySelector('.dd-menu');
      if (!menu) return;
      const yaAbierto = menu.classList.contains('open');

      cerrarDropdownsVentas();

      if (!yaAbierto) {
        menu.classList.add('open');
      }
    }
    window.toggleDropdownVentas = toggleDropdownVentas;

    function cerrarDropdownsVentas() {
      document.querySelectorAll('.dd-menu.open').forEach(m => m.classList.remove('open'));
    }

    if (window._cysVentasDocClickDD) {
      document.removeEventListener('click', window._cysVentasDocClickDD);
    }
    window._cysVentasDocClickDD = function (e) {
      const ddBtn = e.target.closest('.dd-btn');
      if (ddBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleDropdownVentas(ddBtn);
        return;
      }
      if (!e.target.closest('.dd-wrap')) {
        cerrarDropdownsVentas();
        return;
      }
      if (e.target.closest('.dd-item')) {
        cerrarDropdownsVentas();
      }
    };
    document.addEventListener('click', window._cysVentasDocClickDD);

    if (window._cysVentasScrollDD) {
      window.removeEventListener('scroll', window._cysVentasScrollDD, true);
    }
    window._cysVentasScrollDD = cerrarDropdownsVentas;
    window.addEventListener('scroll', window._cysVentasScrollDD, true);

    // ══ NAVEGACIÓN CATEGORÍAS → PRODUCTOS → PRESENTACIONES ══
    const vistaCats  = document.getElementById('vistaCategorias');
    const vistaProds = document.getElementById('vistaProductos');
    const vistaPresS = document.getElementById('vistaPresentaciones');
    let categoriaActualNombre = '';

    function mostrar(vista) {
      vistaCats.style.display  = 'none';
      vistaProds.style.display = 'none';
      vistaPresS.style.display = 'none';
      vista.style.display = 'block';
    }

    // ══ CONSTRUCTOR DE TARJETA DE PRODUCTO ══
    function crearTarjetaProducto(p) {
      const div = document.createElement('div');
      div.className = 'col-12 col-sm-6 col-md-6 col-xl-6';

      const stockVal = parseInt(p.dataset.stock, 10) || 0;
      const precioVal = parseFloat(p.dataset.precio) || 0;
      const presCount = parseInt(p.dataset.presentacionesCount, 10) || 0;

      let stockBadgeHtml = '';
      if (stockVal <= 0) {
        stockBadgeHtml = `<span class="cys-stock-badge cys-stock-badge--empty"><i class="bi bi-x-circle"></i>Sin stock</span>`;
      } else if (stockVal <= 5) {
        stockBadgeHtml = `<span class="cys-stock-badge cys-stock-badge--low"><i class="bi bi-exclamation-triangle-fill"></i>Stock: ${stockVal}</span>`;
      } else {
        stockBadgeHtml = `<span class="cys-stock-badge cys-stock-badge--ok"><i class="bi bi-check-circle-fill"></i>${stockVal.toLocaleString('es-CO')} en stock</span>`;
      }

      let presentaciones = [];
      if (p.dataset.presentaciones) {
        try {
          presentaciones = JSON.parse(p.dataset.presentaciones);
        } catch(e) {}
      }

      let precioMostrar = precioVal;
      if (precioMostrar <= 0 && presentaciones.length > 0) {
        precioMostrar = parseFloat(presentaciones[0].precio) || 0;
      }

      const precioStr = precioMostrar > 0
      ? '$' + Math.round(precioMostrar).toLocaleString('es-CO')
      : '<span style="font-size:0.75rem; color:var(--texto-muted);">Sin precio</span>';

      const bloqueado = (stockVal <= 0 || !CAJA_ABIERTA);
      const btnTitle = !CAJA_ABIERTA
      ? 'Caja bloqueada — Abre caja para vender'
      : (stockVal <= 0 ? 'Sin stock en bodega' : (presentaciones.length > 1 ? 'Ver presentaciones' : 'Agregar a la venta'));

      div.innerHTML = `
    <div class="cys-prod-card-item ${bloqueado ? 'cys-prod-card-item--nostock' : ''}"
         style="${bloqueado ? 'cursor:not-allowed;' : ''}"
         data-prod-id="${p.dataset.id}"
         data-prod-nombre="${p.dataset.nombre}"
         data-prod-precio="${precioMostrar}"
         data-prod-stock="${p.dataset.stock}"
         data-prod-pres-count="${presCount}">
      <div class="d-flex justify-content-between align-items-center w-100 gap-2 mb-2">
        <div class="cys-prod-icon-circle">
          <i class="bi bi-box-seam"></i>
        </div>
        ${stockBadgeHtml}
      </div>
      <div class="text-start w-100 mb-2 flex-grow-1">
        <div class="cys-prod-name" title="${p.dataset.nombre}">${p.dataset.nombre}</div>
        <div class="cys-prod-sub">${presentaciones.length > 1 ? `${presentaciones.length} presentaciones` : (presentaciones.length === 1 ? presentaciones[0].nombre : 'Presentación única')}</div>
      </div>
      <div class="cys-prod-card-footer d-flex justify-content-between align-items-center w-100">
      <div>
      <div class="cys-prod-price-label">${presentaciones.length > 1 ? 'Precio desde' : 'Precio'}</div>
      <div class="cys-prod-price">${precioStr}</div>
      </div>
      <button type="button" class="btn btn-sm cys-prod-action-btn ${bloqueado ? 'disabled' : ''}" ${bloqueado ? 'disabled' : ''} title="${btnTitle}">
      <i class="bi ${bloqueado ? 'bi-lock-fill' : 'bi-plus-lg'}"></i>
      </button>
      </div>
      </div>`;

  div.querySelector('.cys-prod-card-item').addEventListener('click', function(e) {
    if (!CAJA_ABIERTA) {
      mostrarToast('La caja está bloqueada. Debes abrir caja primero para vender.', 'warning');
      return;
    }
    if (stockVal <= 0) {
      mostrarToast('Este producto no tiene stock disponible en bodega.', 'warning');
      return;
    }

    // Si tiene más de una presentación, abrir la vista de presentaciones
    if (presentaciones.length > 1) {
      cargarPresentaciones(
        p.dataset.id,
        p.dataset.nombre,
        precioMostrar,
        stockVal,
        p.dataset.unidad,
        p.dataset.presentaciones
      );
      return;
    }

    // Si tiene exactamente 1 presentación, agregar directamente esa presentación al carrito
    if (presentaciones.length === 1) {
      const pres = presentaciones[0];
      const presStock = parseInt(pres.stock, 10) || stockVal;
      const presPrecio = parseFloat(pres.precio) || precioMostrar;
      if (presStock <= 0) {
        mostrarToast('Esta presentación no tiene stock disponible en bodega.', 'warning');
        return;
      }
      agregarAlCarrito(p.dataset.id, pres.id, p.dataset.nombre, pres.nombre, presPrecio, presStock);
      return;
    }

    // Si no tiene presentaciones registradas, agregar directamente como unidad
    agregarAlCarrito(p.dataset.id, '', p.dataset.nombre, 'Unidad', precioMostrar, stockVal);
  });
  return div;
}

// ══ CLICK EN CATEGORÍA ══
document.querySelectorAll('[data-cat-id]').forEach(card => {
  card.addEventListener('click', function() {
    const id     = this.dataset.catId;
    const nombre = this.dataset.catNombre;
    categoriaActualNombre = nombre;

    const catTit = document.getElementById('catTitulo');
    if (catTit) catTit.textContent = nombre;
    const presCatTit = document.getElementById('presCatTitulo');
    if (presCatTit) presCatTit.textContent = nombre;

    const lista     = document.getElementById('productoLista');
    const catData   = document.getElementById('cat-data-' + id);
    const productos = catData ? catData.querySelectorAll('.prod-item') : [];

    const countBadge = document.getElementById('catProdCount');
    if (countBadge) countBadge.textContent = `${productos.length} producto${productos.length !== 1 ? 's' : ''}`;

      lista.innerHTML = '';
      if (productos.length === 0) {
        lista.innerHTML = `
        <div class="col-12">
          <div class="mp-empty">
            <span class="mp-empty__icon"><i class="bi bi-inbox"></i></span>
            <span class="mp-empty__title">Sin productos en esta categoría</span>
            <span class="mp-empty__text mb-3">Registra productos o asígnalos a "${nombre}".</span>
            <a href="/productos/" class="mp-btn mp-btn--accent mp-btn--sm">
              <i class="bi bi-plus-circle"></i> Ir a productos
            </a>
          </div>
        </div>`;
      } else {
        productos.forEach(p => {
            lista.appendChild(crearTarjetaProducto(p));
        });
      }

      mostrar(vistaProds);
  });
});

document.getElementById('btnVolverCats').addEventListener('click', () => {
    mostrar(vistaCats);
    const busq = document.getElementById('buscadorProducto');
    if (busq) busq.value = '';
    const btnL = document.getElementById('btnLimpiarBusqueda');
    if (btnL) btnL.style.display = 'none';
});
document.getElementById('btnVolverProds').addEventListener('click', () => mostrar(vistaProds));

// ══ CARGAR PRESENTACIONES ══
function cargarPresentaciones(prodId, nombre, precio, stock, unidad, presJsonStr) {
  if (!CAJA_ABIERTA) {
    mostrarToast('La caja está bloqueada. Debes abrir caja primero para vender.', 'warning');
    return;
  }
  const presTit = document.getElementById('presTitulo');
  if (presTit) presTit.textContent = nombre;
  const presCatTit = document.getElementById('presCatTitulo');
  if (presCatTit) presCatTit.textContent = categoriaActualNombre || 'Catálogo';

  const lista = document.getElementById('presentacionLista');
  lista.innerHTML = '<div class="text-center py-4 text-muted"><i class="bi bi-hourglass-split fs-3 d-block mb-2" style="color:var(--azul-claro,#4DA8DA);"></i>Consultando inventario y lotes...</div>';
  mostrar(vistaPresS);

  let presentacionesLocales = null;
  if (presJsonStr) {
    try {
      presentacionesLocales = JSON.parse(presJsonStr);
    } catch(e) {}
  }

  const renderPresList = (presList) => {
    lista.innerHTML = '';

    // Si no hay presentaciones registradas pero hay stock del producto, permitir venta por Unidad
    if (!presList || presList.length === 0) {
      const stockNum = parseInt(stock, 10) || 0;
      const precioNum = parseFloat(precio) || 0;
      if (stockNum > 0) {
        presList = [{
            id: '',
            nombre: 'Unidad',
            unidades: 1,
            stock: stockNum,
            precio: precioNum
        }];
      }
    }

    if (!presList || presList.length === 0) {
      lista.innerHTML = `
        <div class="mp-empty">
          <span class="mp-empty__icon"><i class="bi bi-box-seam"></i></span>
          <span class="mp-empty__title">Sin presentaciones registradas</span>
          <span class="mp-empty__text mb-3">Este producto no cuenta con presentaciones o lotes disponibles en bodega.</span>
          <div class="d-flex justify-content-center gap-2 flex-wrap">
            <a href="/presentaciones/" class="mp-btn mp-btn--accent mp-btn--sm">
              <i class="bi bi-plus-circle"></i> Crear presentación
            </a>
            <a href="/lotes/lista/" class="mp-btn mp-btn--ghost mp-btn--sm">
              <i class="bi bi-boxes"></i> Ingresar lote
            </a>
          </div>
        </div>`;
      return;
    }

    presList.forEach(p => {
        const pStock = parseInt(p.stock, 10) || 0;
        const pPrecio = parseFloat(p.precio) || 0;
        const pUnidades = p.unidades ? ` (${p.unidades} uds)` : '';
        const tieneStock = pStock > 0;

        const card = document.createElement('div');
        card.className = `cys-pres-card-item ${!tieneStock ? 'cys-pres-card-item--disabled' : ''}`;
        card.innerHTML = `
        <div class="d-flex align-items-center gap-3">
          <div class="cys-pres-icon-box">
            <i class="bi bi-box2"></i>
          </div>
          <div>
            <div class="cys-pres-name">${p.nombre}<span style="color:var(--texto-muted); font-size:.8rem; font-weight:600; margin-left:4px;">${pUnidades}</span></div>
            <div class="mt-1 d-flex align-items-center gap-2">
              <span class="cys-stock-badge ${tieneStock ? (pStock <= 5 ? 'cys-stock-badge--low' : 'cys-stock-badge--ok') : 'cys-stock-badge--empty'}">
                <i class="bi ${tieneStock ? 'bi-check-circle-fill' : 'bi-x-circle'} me-1"></i>
                ${tieneStock ? `${pStock} disponibles` : 'Sin stock en bodega'}
        </span>
        </div>
        </div>
        </div>
        <div class="d-flex align-items-center gap-3">
        <div class="text-end">
        <div class="cys-pres-price-label">Precio</div>
        <div class="cys-pres-price">$${Math.round(pPrecio).toLocaleString('es-CO')}</div>
        </div>
        <button type="button" class="btn btn-sm cys-pres-add-btn ${(!tieneStock || !CAJA_ABIERTA) ? 'disabled' : ''}" ${!tieneStock ? 'disabled' : ''}>
        <i class="bi ${!CAJA_ABIERTA ? 'bi-lock-fill' : 'bi-cart-plus'} me-1"></i> ${!CAJA_ABIERTA ? 'Caja bloqueada' : 'Agregar'}
        </button>
        </div>`;

      if (tieneStock && CAJA_ABIERTA) {
        card.addEventListener('click', () => {
          agregarAlCarrito(prodId, p.id || '', nombre, p.nombre, pPrecio, pStock);
        });
      }
      lista.appendChild(card);
    });
  };

  // Render rápido desde JSON embebido
  if (presentacionesLocales && presentacionesLocales.length > 0) {
    renderPresList(presentacionesLocales);
  }

  // Refrescar en vivo desde endpoint
  fetch(`/ventas/producto-stock/${prodId}/`)
        .then(r => {
            if (!r.ok) throw new Error('Error al consultar stock');
            return r.json();
        })
        .then(data => {
            if (data && data.presentaciones && data.presentaciones.length > 0) {
              renderPresList(data.presentaciones);
            } else if (data && data.stock > 0) {
              renderPresList([{
                    id: '',
                    nombre: 'Unidad',
                    unidades: 1,
                    stock: data.stock,
                    precio: data.precio || precio
              }]);
            }
        })
        .catch(() => {
            if (!presentacionesLocales || presentacionesLocales.length === 0) {
              renderPresList([]);
            }
        });
      }

      // ══ TOAST NOTIFICACIÓN ══
      function mostrarToast(mensaje, tipo = 'success') {
        let toast = document.getElementById('cysPosToast');
        if (!toast) {
          toast = document.createElement('div');
          toast.id = 'cysPosToast';
          toast.className = 'cys-pos-toast';
          document.body.appendChild(toast);
        }
        const icon = tipo === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill text-warning';
        toast.innerHTML = `<i class="bi ${icon} fs-5"></i> <span>${mensaje}</span>`;
        toast.style.display = 'flex';
        clearTimeout(toast._timeout);
        toast._timeout = setTimeout(() => {
            toast.style.display = 'none';
          }, 2500);
      }

      // ══ CARRITO ══
      const carrito = [];

      function agregarAlCarrito(prodId, presId, nombreProd, nombrePres, precio, stockMax) {
        if (!CAJA_ABIERTA) {
          mostrarToast('La caja está bloqueada. Debes abrir caja antes de realizar una venta.', 'warning');
          return;
        }
        if (stockMax <= 0) {
          mostrarToast('Este ítem no tiene stock disponible en bodega.', 'warning');
          return;
        }
        const presKey = (presId !== undefined && presId !== null && presId !== '') ? presId : 'base';
        const key  = `${prodId}-${presKey}`;
        const exist = carrito.find(i => i.key === key);
        if (exist) {
          if (exist.cantidad < stockMax) {
            exist.cantidad++;
            mostrarToast(`Agregado: ${nombreProd} (${nombrePres}) [x${exist.cantidad}]`, 'success');
          } else {
            mostrarToast(`Stock máximo alcanzado para este ítem (${stockMax} disponibles).`, 'warning');
          }
        } else {
          carrito.push({
              key,
              prodId,
              presId: (presId !== undefined && presId !== null) ? presId : '',
              nombreProd,
              nombrePres,
              precio: parseFloat(precio) || 0,
              stockMax: parseInt(stockMax, 10),
              cantidad: 1
          });
          mostrarToast(`Agregado a la orden: ${nombreProd} (${nombrePres})`, 'success');
        }
        renderCarrito();
      }

      function renderCarrito() {
        const lista   = document.getElementById('listaCarrito');
        const vacio   = document.getElementById('carritoVacio');
        const items   = document.getElementById('carritoItems');
        const desc    = document.getElementById('seccionDescuento');
        const total   = document.getElementById('totalGeneral');
        const pagos   = document.getElementById('seccionPagos');
        const btnReg  = document.getElementById('btnRegistrar');
        const ocultos = document.getElementById('camposOcultos');
        const badgeCount = document.getElementById('badgeCountItems');

        let totalCant = 0;
        carrito.forEach(i => totalCant += i.cantidad);
        if (badgeCount) badgeCount.textContent = `${totalCant} ítem${totalCant !== 1 ? 's' : ''}`;

        if (carrito.length === 0) {
          modoPagoPendiente = false;
          sincronizarBtnPagoPendiente();
          vacio.style.display = 'block';
          items.style.display = desc.style.display = total.style.display = pagos.style.display = 'none';
          btnReg.disabled = true;
          ocultos.innerHTML = '';
          return;
        }

        vacio.style.display = 'none';
        items.style.display = desc.style.display = total.style.display = pagos.style.display = 'block';
        btnReg.disabled = !CAJA_ABIERTA;

        lista.innerHTML = '';
        ocultos.innerHTML = '';

        let subtotal = 0;
        carrito.forEach((item, idx) => {
            subtotal += item.precio * item.cantidad;
            const div = document.createElement('div');
            div.className = 'cys-cart-item';
            div.innerHTML = `
      <div class="d-flex justify-content-between align-items-start mb-2">
        <span class="cys-cart-item-name" style="font-weight:700; font-size:.88rem;">${item.nombreProd} <span style="color:var(--mp-muted); font-weight:500; font-size:.78rem;">(${item.nombrePres})</span></span>
        <button type="button" class="btn-close cys-cart-close-btn" style="font-size:.65rem; opacity:.7;" onclick="quitarDelCarrito(${idx})" title="Eliminar ítem"></button>
      </div>
      <div class="d-flex align-items-center justify-content-between">
        <div class="d-flex align-items-center gap-2">
          <button type="button" class="cys-qty-btn" onclick="cambiarCantidad(${idx}, -1)">−</button>
          <span class="cys-cart-item-qty" style="font-weight:800; font-size:1.05rem; min-width:24px; text-align:center;">${item.cantidad}</span>
          <button type="button" class="cys-qty-btn" onclick="cambiarCantidad(${idx}, 1)">+</button>
          <span style="font-size:.75rem; color:var(--mp-muted); margin-left:4px;">× $${parseInt(item.precio).toLocaleString('es-CO')}</span>
        </div>
        <span class="cys-cart-item-total">$${(item.precio * item.cantidad).toLocaleString('es-CO')}</span>
      </div>`;
            lista.appendChild(div);

            ocultos.innerHTML += `
      <input type="hidden" name="producto_id[]"     value="${item.prodId}">
      <input type="hidden" name="presentacion_id[]" value="${item.presId || ''}">
      <input type="hidden" name="cantidad[]"        value="${item.cantidad}">
      <input type="hidden" name="precio[]"          value="${item.precio}">`;
        });

        const descInp    = document.getElementById('inputDescuento');
        let descPct      = descInp ? (parseFloat(descInp.value) || 0) : 0;
        if (descPct > 5) {
          mostrarToast('El descuento máximo permitido es del 5%.', 'warning');
          descPct = 5;
          if (descInp) descInp.value = 5;
        } else if (descPct < 0) {
          descPct = 0;
          if (descInp) descInp.value = 0;
        }

        const totalFinal = Math.max(0, subtotal - (subtotal * descPct / 100));
        document.getElementById('totalMonto').textContent = '$' + Math.round(totalFinal).toLocaleString('es-CO');
        actualizarPagado();
      }

      function quitarDelCarrito(idx) { carrito.splice(idx, 1); renderCarrito(); }
      function cambiarCantidad(idx, delta) {
        const item  = carrito[idx];
        const nueva = item.cantidad + delta;
        if (nueva < 1) { quitarDelCarrito(idx); return; }
        if (nueva > item.stockMax) return;
        item.cantidad = nueva;
        renderCarrito();
      }
      window.quitarDelCarrito = quitarDelCarrito;
      window.cambiarCantidad = cambiarCantidad;

      const inpDesc = document.getElementById('inputDescuento');
      if (inpDesc) {
        inpDesc.addEventListener('input', function() {
            let v = parseFloat(this.value) || 0;
            if (v > 5) {
              mostrarToast('El descuento no puede superar el 5%.', 'warning');
              this.value = 5;
            } else if (v < 0) {
              this.value = 0;
            }
            renderCarrito();
        });
      }

      // ══ FUNCIONES DE CONTROL DE BLOQUEO DE PAGOS ══
      function bloquearOtrasCasillasPago(bloquear) {
        const inpEfec = document.getElementById('inputPagoEfectivo');
        document.querySelectorAll('.pago-input').forEach(i => {
            if (i !== inpEfec) {
              if (bloquear) {
                i.value = 0;
                i.readOnly = true;
                i.style.opacity = '0.35';
                i.style.pointerEvents = 'none';
                i.style.background = 'rgba(255,255,255,0.03)';
                i.setAttribute('tabindex', '-1');
              } else {
                i.readOnly = false;
                i.style.opacity = '';
                i.style.pointerEvents = '';
                i.style.background = '';
                i.removeAttribute('tabindex');
              }
            }
        });
      }

      // ══ BOTONES DE ACCIÓN RÁPIDA DE PAGO ══
      let modoPagoPendiente = false;

      function sincronizarBtnPagoPendiente() {
        const btnP = document.getElementById('btnPagoPendiente');
        if (btnP) {
          btnP.classList.toggle('is-active', modoPagoPendiente);
          btnP.setAttribute('aria-pressed', modoPagoPendiente ? 'true' : 'false');
        }
      }

      const btnExacto = document.getElementById('btnPagoExacto');
      if (btnExacto) {
        btnExacto.addEventListener('click', function() {
            modoPagoPendiente = false;
            sincronizarBtnPagoPendiente();
            let subtotal = 0;
            carrito.forEach(item => subtotal += item.precio * item.cantidad);
            const descInp = document.getElementById('inputDescuento');
            let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
            if (descPct > 5) descPct = 5;
            const totalFinal = Math.max(0, subtotal - (subtotal * descPct / 100));

            const inpEfec = document.getElementById('inputPagoEfectivo');
            if (inpEfec) {
              // Si ya estaba activo, permitir desactivarlo con otro clic
              if (inpEfec.getAttribute('data-exacto') === 'true') {
                inpEfec.value = 0;
                inpEfec.removeAttribute('data-exacto');
                bloquearOtrasCasillasPago(false);
                actualizarPagado();
                mostrarToast('Pago exacto cancelado. Casillas desbloqueadas.', 'info');
                return;
              }

              inpEfec.value = Math.round(totalFinal);
              inpEfec.setAttribute('data-exacto', 'true');
              bloquearOtrasCasillasPago(true);
              actualizarPagado();
              mostrarToast('Pago exacto establecido. Las demás casillas han sido bloqueadas.', 'success');
            }
        });
      }

      const inpEfec = document.getElementById('inputPagoEfectivo');
      if (inpEfec) {
        inpEfec.addEventListener('input', function() {
            // Si el cajero borra o modifica el valor del efectivo, desbloquear las demás casillas
            if (this.getAttribute('data-exacto') === 'true') {
              let subtotal = 0;
              carrito.forEach(item => subtotal += item.precio * item.cantidad);
              const descInp = document.getElementById('inputDescuento');
              let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
              const totalFinal = Math.max(0, subtotal - (subtotal * descPct / 100));
              if (parseFloat(this.value || 0) !== Math.round(totalFinal)) {
                this.removeAttribute('data-exacto');
                bloquearOtrasCasillasPago(false);
              }
            }
        });
      }

      const btnPendiente = document.getElementById('btnPagoPendiente');
      if (btnPendiente) {
        btnPendiente.addEventListener('click', function() {
            const inpEfec = document.getElementById('inputPagoEfectivo');
            if (inpEfec) inpEfec.removeAttribute('data-exacto');
            bloquearOtrasCasillasPago(false);

            modoPagoPendiente = !modoPagoPendiente;
            sincronizarBtnPagoPendiente();

            if (modoPagoPendiente) {
              // Si el monto ingresado cubría todo el total, reiniciamos a 0 para dejar saldo pendiente
              let subtotal = 0;
              carrito.forEach(item => subtotal += item.precio * item.cantidad);
              const descInp = document.getElementById('inputDescuento');
              let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
              const totalFinal = Math.max(0, subtotal - (subtotal * descPct / 100));
              let pagadoActual = 0;
              document.querySelectorAll('.pago-input').forEach(i => pagadoActual += parseFloat(i.value) || 0);
              if (pagadoActual >= totalFinal) {
                document.querySelectorAll('.pago-input').forEach(i => i.value = 0);
              }
              actualizarPagado();
              const obsInp = document.getElementById('inputObservacionPago');
              if (obsInp) {
                obsInp.focus();
                obsInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
              mostrarToast('Opción Pago pendiente: ingresa el motivo para poder guardar la venta.', 'info');
            } else {
              const obsInp = document.getElementById('inputObservacionPago');
              if (obsInp) obsInp.value = '';
              actualizarPagado();
            }
        });
      }

      // ══ LÍMITES DINÁMICOS DE PAGO SEGÚN EL TOTAL DE LA VENTA ══
      function calcularTotalVentaActual() {
        let subtotal = 0;
        carrito.forEach(item => subtotal += item.precio * item.cantidad);
        const descInp = document.getElementById('inputDescuento');
        let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
        if (descPct > 5) descPct = 5;
        if (descPct < 0) descPct = 0;
        return Math.max(0, Math.round(subtotal - (subtotal * descPct / 100)));
      }

      function calcularMaxEfectivo(saldoCubrir) {
        if (saldoCubrir <= 0) return 0;
        // Billete máximo en Colombia: $100.000 COP (ej. venta de $10.000 -> máx. $100.000; $150.000 -> máx. $200.000)
        return Math.max(100000, Math.ceil(saldoCubrir / 100000) * 100000);
      }

      function obtenerLimiteCampoPago(inputEl) {
        const totalFinal = calcularTotalVentaActual();
        if (totalFinal <= 0) return 0;
        const esEfectivo = inputEl && inputEl.name === 'pago_efectivo';
        let otrosElectronicos = 0;
        document.querySelectorAll('.pago-input').forEach(el => {
            if (el !== inputEl && el.name !== 'pago_efectivo') {
              otrosElectronicos += parseInt(el.value, 10) || 0;
            }
        });
        if (esEfectivo) {
          return calcularMaxEfectivo(Math.max(0, totalFinal - otrosElectronicos));
        }
        return Math.max(0, totalFinal - otrosElectronicos);
      }

      // ══ PAGOS Y CALCULADORA DE CAMBIO/VUELTOS ══
      function actualizarPagado() {
        let pagado = 0;
        document.querySelectorAll('.pago-input').forEach(i => pagado += parseFloat(i.value) || 0);

        const descInp = document.getElementById('inputDescuento');
        let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
        if (descPct > 5) { descPct = 5; if (descInp) descInp.value = 5; }
        if (descPct < 0) { descPct = 0; if (descInp) descInp.value = 0; }

        const totalFinal = calcularTotalVentaActual();

        // Actualizar atributos max dinámicamente según el total actual
        document.querySelectorAll('.pago-input').forEach(el => {
            el.max = obtenerLimiteCampoPago(el);
        });

        const totalPagEl = document.getElementById('totalPagado');
        if (totalPagEl) {
          totalPagEl.textContent = '$' + Math.round(pagado).toLocaleString('es-CO');
          if (carrito.length > 0 && pagado >= totalFinal && totalFinal > 0) {
            totalPagEl.classList.add('cys-monto-ok');
            totalPagEl.classList.remove('cys-monto-pendiente');
          } else {
            totalPagEl.classList.add('cys-monto-pendiente');
            totalPagEl.classList.remove('cys-monto-ok');
          }
        }

        const btnRegistrar = document.getElementById('btnRegistrar');
        const inpEfec = document.getElementById('inputPagoEfectivo');
        const pefec = inpEfec ? (parseFloat(inpEfec.value) || 0) : 0;
        const pelec = (parseFloat(document.querySelector('[name="pago_tarjeta"]')?.value) || 0) +
        (parseFloat(document.querySelector('[name="pago_transferencia"]')?.value) || 0) +
        (parseFloat(document.querySelector('[name="pago_nequi"]')?.value) || 0) +
        (parseFloat(document.querySelector('[name="pago_daviplata"]')?.value) || 0);

        const indCambio = document.getElementById('indicadorCambio');
        const lblCambio = document.getElementById('labelCambio');
        const mtoCambio = document.getElementById('montoCambio');
        const secObs = document.getElementById('seccionObservacionPago');
        const txtDeuda = document.getElementById('textoSaldoPendiente');

        if (carrito.length > 0) {
          const diff = pagado - totalFinal;
          const vueltos = Math.max(0, diff);
          const saldoCubrirEfectivo = Math.max(0, totalFinal - pelec);
          const maxEfecPermitido = calcularMaxEfectivo(saldoCubrirEfectivo);

          // 1. Validar si pagos electrónicos superan el total (los métodos electrónicos no dan vueltos)
          if (pelec > totalFinal && totalFinal > 0) {
            if (indCambio) {
              indCambio.style.display = 'flex';
              indCambio.className = 'cys-change-indicator cys-change-indicator--pending mt-2';
              lblCambio.textContent = 'Pago electrónico excesivo (No genera vueltos)';
              mtoCambio.textContent = '$' + Math.round(pelec).toLocaleString('es-CO');
            }
            if (secObs) secObs.style.display = 'none';
            if (btnRegistrar) btnRegistrar.disabled = true;
            return;
          }

          // 2. Validar si el efectivo supera el máximo permitido para esta venta
          if (pefec > maxEfecPermitido && totalFinal > 0) {
            if (indCambio) {
              indCambio.style.display = 'flex';
              indCambio.className = 'cys-change-indicator cys-change-indicator--pending mt-2';
              lblCambio.textContent = `Monto excesivo (Máx. $${maxEfecPermitido.toLocaleString('es-CO')})`;
              mtoCambio.textContent = '$' + Math.round(vueltos).toLocaleString('es-CO');
            }
            if (secObs) secObs.style.display = 'none';
            if (inpEfec) inpEfec.classList.add('border-danger');
            if (btnRegistrar) btnRegistrar.disabled = true;
            return;
          } else {
            if (inpEfec) inpEfec.classList.remove('border-danger');
          }

          if (pagado > 0 && diff >= 0) {
            // Pagado por completo o con vueltos válidos
            modoPagoPendiente = false;
            sincronizarBtnPagoPendiente();
            if (indCambio) {
              indCambio.style.display = 'flex';
              indCambio.className = 'cys-change-indicator cys-change-indicator--ok mt-2';
              lblCambio.textContent = 'Cambio / vueltos';
              mtoCambio.textContent = '$' + Math.round(diff).toLocaleString('es-CO');
            }
            if (secObs) secObs.style.display = 'none';
            if (btnRegistrar) btnRegistrar.disabled = false;
          } else if (diff < 0 && modoPagoPendiente) {
            // Solo se muestra deuda y motivo si el usuario activó "Pago pendiente"
            const faltante = Math.abs(diff);
            if (indCambio) {
              indCambio.style.display = 'flex';
              indCambio.className = 'cys-change-indicator cys-change-indicator--pending mt-2';
              lblCambio.textContent = pagado === 0 ? 'Sin pago ingresado (deuda total)' : 'Pendiente por cobrar (deuda)';
              mtoCambio.textContent = '$' + Math.round(faltante).toLocaleString('es-CO');
            }
            if (secObs) {
              secObs.style.display = 'block';
              if (txtDeuda) txtDeuda.textContent = '$' + Math.round(faltante).toLocaleString('es-CO');
            }
            const obsInp = document.getElementById('inputObservacionPago');
            if (btnRegistrar) btnRegistrar.disabled = !(obsInp && obsInp.value.trim().length > 0);
          } else {
            // Aún no se ha completado el pago ni activado "Pago pendiente"
            if (indCambio) indCambio.style.display = 'none';
            if (secObs) secObs.style.display = 'none';
            if (btnRegistrar) btnRegistrar.disabled = true;
          }
        } else {
          modoPagoPendiente = false;
          sincronizarBtnPagoPendiente();
          if (indCambio) indCambio.style.display = 'none';
          if (secObs) secObs.style.display = 'none';
          if (btnRegistrar) btnRegistrar.disabled = true;
        }
      }
      document.querySelectorAll('.pago-input').forEach(i => {
          i.dataset.lastValid = i.value || '0';

          // Bloquear signos negativos, decimales y notación científica
          i.addEventListener('keydown', function(e) {
              if (['-', '+', 'e', 'E', '.', ','].includes(e.key)) {
                e.preventDefault();
              }
          });

          // Si hace foco y el valor es 0, vaciar el campo para que escriba directamente sin ceros sobrantes
          i.addEventListener('focus', function() {
              if (this.value === '0' || this.value === '0.00') {
                this.value = '';
                this.dataset.lastValid = '';
              } else {
                this.dataset.lastValid = this.value;
                this.select();
              }
          });

          // Impedir escribir o pegar montos excesivos respecto al total de la venta
          i.addEventListener('input', function() {
              let limpio = String(this.value || '').replace(/[^0-9]/g, '');
              if (limpio.length > 1) {
                limpio = limpio.replace(/^0+/, '') || '0';
              }

              const maxCampo = obtenerLimiteCampoPago(this);
              const valNum = parseInt(limpio, 10) || 0;

              if (limpio !== '' && valNum > maxCampo) {
                const previo = parseInt(this.dataset.lastValid, 10);
                if (this.dataset.lastValid !== undefined && this.dataset.lastValid !== '' && !isNaN(previo) && previo <= maxCampo) {
                  this.value = this.dataset.lastValid;
                } else {
                  this.value = maxCampo > 0 ? String(maxCampo) : '0';
                  this.dataset.lastValid = this.value;
                }
                this.classList.add('border-danger');
                setTimeout(() => this.classList.remove('border-danger'), 1200);
                const esEfectivo = this.name === 'pago_efectivo';
                const msg = esEfectivo
                ? `Para esta venta, el monto máximo en efectivo es $${maxCampo.toLocaleString('es-CO')}.`
                : `Los pagos electrónicos no pueden superar el total de la venta ($${calcularTotalVentaActual().toLocaleString('es-CO')}).`;
                mostrarToast(msg, 'warning');
              } else {
                this.value = limpio;
                this.dataset.lastValid = limpio;
              }

              actualizarPagado();
          });

          // Al salir de la casilla, si quedó vacía, restaurar '0'
          i.addEventListener('blur', function() {
              if (this.value === '' || isNaN(parseFloat(this.value))) {
                this.value = '0';
                this.dataset.lastValid = '0';
                actualizarPagado();
              }
          });
      });

      // ══ VALIDACIÓN FORMULARIO DE VENTA ══
      const formVenta = document.getElementById('formVenta');
      if (formVenta) {
        formVenta.addEventListener('submit', function(e) {
            if (!CAJA_ABIERTA) {
              e.preventDefault();
              mostrarToast('La caja está bloqueada. Debes abrir caja antes de registrar una venta.', 'warning');
              return false;
            }
            const descInp = document.getElementById('inputDescuento');
            let descPct = descInp ? (parseFloat(descInp.value) || 0) : 0;
            if (descPct > 5) {
              e.preventDefault();
              mostrarToast('El descuento no puede superar el 5%.', 'warning');
              descInp.value = 5;
              descInp.focus();
              return false;
            }

            let pagado = 0;
            let hayNegativo = false;
            document.querySelectorAll('.pago-input').forEach(i => {
                const v = parseFloat(i.value) || 0;
                if (v < 0) hayNegativo = true;
                pagado += v;
            });
            if (hayNegativo) {
              e.preventDefault();
              mostrarToast('Los montos de pago no pueden ser negativos.', 'warning');
              return false;
            }

            const totalFinal = calcularTotalVentaActual();

            const pelec = (parseFloat(document.querySelector('[name="pago_tarjeta"]')?.value) || 0) +
            (parseFloat(document.querySelector('[name="pago_transferencia"]')?.value) || 0) +
            (parseFloat(document.querySelector('[name="pago_nequi"]')?.value) || 0) +
            (parseFloat(document.querySelector('[name="pago_daviplata"]')?.value) || 0);
            const pefec = parseFloat(document.getElementById('inputPagoEfectivo')?.value) || 0;
            const saldoCubrirEfectivo = Math.max(0, totalFinal - pelec);
            const maxEfecPermitido = calcularMaxEfectivo(saldoCubrirEfectivo);

            // Bloquear si pagos electrónicos superan el total
            if (pelec > totalFinal && totalFinal > 0) {
              e.preventDefault();
              mostrarToast('Los pagos electrónicos (Tarjeta, Transferencia, Nequi, Daviplata) no pueden superar el total.', 'warning');
              return false;
            }

            // Bloquear si pago en efectivo supera el máximo permitido para la venta
            if (pefec > maxEfecPermitido && totalFinal > 0) {
              e.preventDefault();
              mostrarToast(`El pago en efectivo no puede superar $${maxEfecPermitido.toLocaleString('es-CO')} para una venta de $${totalFinal.toLocaleString('es-CO')}.`, 'warning');
              const inpEfec = document.getElementById('inputPagoEfectivo');
              if (inpEfec) {
                inpEfec.focus();
                inpEfec.select();
              }
              return false;
            }

            // Si no pagó el total completo (incluye si pagó $0 o saldo parcial), es obligatorio el motivo de saldo pendiente
            if (pagado < totalFinal) {
              const obsInp = document.getElementById('inputObservacionPago');
              const obsTexto = obsInp ? obsInp.value.trim() : '';
              if (!obsTexto) {
                e.preventDefault();
                if (pagado === 0) {
                  mostrarToast('No se puede cerrar la venta sin pago. Ingresa el dinero recibido o el motivo en pago pendiente.', 'warning');
                } else {
                  mostrarToast('El pago ingresado es menor al total. Debes ingresar el motivo por el cual queda un saldo pendiente.', 'warning');
                }
                if (obsInp) {
                  obsInp.focus();
                  obsInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  obsInp.style.boxShadow = '0 0 0 3px rgba(245,158,11,0.5)';
                  setTimeout(() => { if (obsInp) obsInp.style.boxShadow = ''; }, 3000);
                }
                return false;
              }
            }
        });
      }

      // Validar en tiempo real mientras escribe en la observación de pago pendiente
      const obsInpLive = document.getElementById('inputObservacionPago');
      if (obsInpLive) {
        obsInpLive.addEventListener('input', function() {
            actualizarPagado();
        });
      }

      // ══ CANCELAR ══
      const btnCanc = document.getElementById('btnCancelarVenta');
      if (btnCanc) {
        btnCanc.addEventListener('click', function() {
            if (carrito.length > 0 && !confirm('¿Deseas cancelar y vaciar la orden de venta actual?')) return;
            carrito.length = 0;
            modoPagoPendiente = false;
            sincronizarBtnPagoPendiente();
            const inpEfec = document.getElementById('inputPagoEfectivo');
            if (inpEfec) inpEfec.removeAttribute('data-exacto');
            bloquearOtrasCasillasPago(false);
            const descInp = document.getElementById('inputDescuento');
            if (descInp) descInp.value = 0;
            document.querySelectorAll('.pago-input').forEach(i => i.value = 0);
            const secObs = document.getElementById('seccionObservacionPago');
            if (secObs) secObs.style.display = 'none';
            const obsInp = document.getElementById('inputObservacionPago');
            if (obsInp) obsInp.value = '';
            renderCarrito();
        });
      }

      // ══ BÚSQUEDA DE PRODUCTOS ══
      const busqProd = document.getElementById('buscadorProducto');
      const btnLimpiar = document.getElementById('btnLimpiarBusqueda');

      if (btnLimpiar && busqProd) {
        btnLimpiar.addEventListener('click', function() {
            busqProd.value = '';
            btnLimpiar.style.display = 'none';
            mostrar(vistaCats);
            busqProd.focus();
        });
      }

      if (busqProd) {
        busqProd.addEventListener('input', function() {
            const q = this.value.toLowerCase().trim();
            if (btnLimpiar) btnLimpiar.style.display = q ? 'flex' : 'none';
            if (!q) {
              mostrar(vistaCats);
              return;
            }
            mostrar(vistaProds);
            const catTit = document.getElementById('catTitulo');
            if (catTit) catTit.textContent = 'Búsqueda: "' + q + '"';
            const presCatTit = document.getElementById('presCatTitulo');
            if (presCatTit) presCatTit.textContent = 'Búsqueda';
            categoriaActualNombre = 'Búsqueda: "' + q + '"';

            const lista = document.getElementById('productoLista');
            if (!lista) return;
            lista.innerHTML = '';

            let matchCount = 0;
            document.querySelectorAll('.prod-item').forEach(p => {
                if (!p.dataset.nombre.toLowerCase().includes(q)) return;
                matchCount++;
                lista.appendChild(crearTarjetaProducto(p));
            });

            const countBadge = document.getElementById('catProdCount');
            if (countBadge) countBadge.textContent = `${matchCount} coincidencia${matchCount !== 1 ? 's' : ''}`;

            if (matchCount === 0) {
              lista.innerHTML = `
          <div class="col-12 text-center py-5">
            <div class="cys-empty-box">
              <i class="bi bi-search fs-1 d-block mb-2 text-muted"></i>
              <div class="fw-bold mb-1">Sin resultados</div>
              <div class="small text-muted">No encontramos productos que coincidan con "${q}".</div>
            </div>
          </div>`;
            }
        });
      }

      // ══ CLIENTES AUTOCOMPLETE ══
      const inputCli = document.getElementById('inputClienteNombre');
      if (inputCli) {
        inputCli.addEventListener('input', function() {
            const q   = this.value.toLowerCase();
            const sug = document.getElementById('sugerenciasClientes');
            if (!sug) return;
            if (!q) { sug.style.display = 'none'; return; }
            let visible = false;
            sug.querySelectorAll('button').forEach(btn => {
                const match = btn.dataset.nombre.toLowerCase().includes(q);
                btn.style.display = match ? 'block' : 'none';
                if (match) visible = true;
            });
            sug.style.display = visible ? 'block' : 'none';
        });
      }

      const sugBox = document.getElementById('sugerenciasClientes');
      if (sugBox) {
        sugBox.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', function() {
                const inName = document.getElementById('inputClienteNombre');
                const inId = document.getElementById('inputClienteId');
                if (inName) inName.value = this.dataset.nombre;
                if (inId) inId.value = this.dataset.id;
                sugBox.style.display = 'none';
            });
        });
      }

      // ══ FILTRO DE FECHAS Y BÚSQUEDA EN HISTORIAL (SIN CONTRADICCIONES) ══
      function validarYEnlazarFechas(origen) {
        const fDesde = document.getElementById('filtroDesde');
        const fHasta = document.getElementById('filtroHasta');
        if (!fDesde || !fHasta) return;

        let valDesde = fDesde.value;
        let valHasta = fHasta.value;

        if (valDesde && valHasta && valDesde > valHasta) {
          if (origen === 'desde') {
            fHasta.value = valDesde;
            valHasta = valDesde;
            mostrarToast('La fecha "Hasta" se ajustó para no contradecir la fecha "Desde".', 'warning');
          } else if (origen === 'hasta') {
            fDesde.value = valHasta;
            valDesde = valHasta;
            mostrarToast('La fecha "Desde" se ajustó para no contradecir la fecha "Hasta".', 'warning');
          } else {
            fHasta.value = valDesde;
            valHasta = valDesde;
          }
        }

        if (valDesde) {
          fHasta.min = valDesde;
        } else {
          fHasta.removeAttribute('min');
        }

        if (valHasta) {
          fDesde.max = valHasta;
        } else {
          fDesde.removeAttribute('max');
        }
      }

      // ══ DATATABLES DEL HISTORIAL DE VENTAS ══
      let dtHistorial = null;

      function htmlVacioHistorial() {
        const t = document.getElementById('tablaHistorial');
        const d = t ? t.dataset : {};
        const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            return '<div class="mp-empty">' +
            '<span class="mp-empty__icon"><i class="bi ' + esc(d.emptyIcon || 'bi-clock-history') + '"></i></span>' +
            '<span class="mp-empty__title">' + esc(d.emptyTitle || 'No hay ventas registradas para los filtros seleccionados.') + '</span>' +
            '<span class="mp-empty__text">' + esc(d.emptyText || 'Prueba con otro turno, método o rango de fechas.') + '</span>' +
            '</div>';
          }

          function actualizarTotalHistorialDT(api) {
            let suma = 0;
            api.rows({ search: 'applied' }).nodes().each(function (tr) {
                suma += parseFloat(tr.dataset?.monto || '0') || 0;
            });
            const totalFooterEl = document.getElementById('totalVentasFiltradas');
            if (totalFooterEl) {
              totalFooterEl.textContent = '$' + Math.round(suma).toLocaleString('es-CO');
            }
          }

          function limpiarWrappersHuerfanosVentas(el) {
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

          function iniciarDataTableHistorial() {
            if (!window.jQuery || !jQuery.fn.DataTable) return null;
            const sel = '#tablaHistorial';
            const tablaEl = document.querySelector(sel);
            if (!tablaEl) return null;

            if (jQuery.fn.dataTable && jQuery.fn.dataTable.ext) {
              jQuery.fn.dataTable.ext.errMode = 'none';
            }

            if (jQuery.fn.DataTable.isDataTable(sel)) {
              return jQuery(sel).DataTable();
            }

            limpiarWrappersHuerfanosVentas(tablaEl);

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

            // Filtro personalizado único para #tablaHistorial
            if (window._vnDtFilter) {
              const idx = jQuery.fn.dataTable.ext.search.indexOf(window._vnDtFilter);
              if (idx !== -1) jQuery.fn.dataTable.ext.search.splice(idx, 1);
            }
            window._vnDtFilter = function (settings, _data, dataIndex) {
              if (!settings || !settings.nTable || settings.nTable.id !== 'tablaHistorial') return true;
              const rowMeta = settings.aoData[dataIndex];
              const fila = rowMeta && rowMeta.nTr ? rowMeta.nTr : null;
              if (!fila) return true;

              const fDesde  = document.getElementById('filtroDesde');
              const fHasta  = document.getElementById('filtroHasta');
              const fBusc   = document.getElementById('buscadorHistorial');
              const fCaja   = document.getElementById('filtroCajaHistorial');
              const fMetodo = document.getElementById('filtroMetodoHistorial');

              const desde = fDesde ? fDesde.value : '';
              const hasta = fHasta ? fHasta.value : '';
              const q = fBusc ? fBusc.value.toLowerCase().trim() : '';
              const cajaSel = fCaja ? fCaja.value.trim() : '';
              const metodoSel = fMetodo ? fMetodo.value.toLowerCase().trim() : '';

              const fecha = fila.dataset.fecha || '';
              const cajaRow = fila.dataset.caja || '';
              const metRow = (fila.dataset.metodo || '').toLowerCase();
              const deuda = fila.dataset.tieneDeuda === '1';
              const texto = ((fila.dataset.search || '') + ' ' + (fila.textContent || '')).toLowerCase();

              if (desde && fecha && fecha < desde) return false;
              if (hasta && fecha && fecha > hasta) return false;
              if (cajaSel && cajaRow !== cajaSel) return false;
              if (metodoSel) {
                if (metodoSel === 'pendiente') {
                  if (!deuda) return false;
                } else if (!metRow.includes(metodoSel)) {
                  return false;
                }
              }
              if (q && !texto.includes(q)) return false;
              return true;
            };
            jQuery.fn.dataTable.ext.search.push(window._vnDtFilter);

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
                  { responsivePriority: 2, targets: 7 },
                  { responsivePriority: 3, targets: 6 },
                  { responsivePriority: 4, targets: 2 },
                  { responsivePriority: 5, targets: 5 },
                  { responsivePriority: 6, targets: 1 },
                  { responsivePriority: 7, targets: 4 },
                  { responsivePriority: 8, targets: 3 },
                  { targets: [7], orderable: false, searchable: false },
                ],
                language: {
                  zeroRecords: htmlVacioHistorial(),
                  emptyTable: htmlVacioHistorial(),
                  info: 'Mostrando _START_ a _END_ de _TOTAL_ ventas',
                  infoEmpty: 'Mostrando 0 a 0 de 0 ventas',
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
                  actualizarTotalHistorialDT(api);
                },
            });

            if (typeof ResizeObserver !== 'undefined') {
              const wrap = tablaEl.closest('.table-responsive') || tablaEl.parentElement;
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

            if (window._vnDtCleanup) {
              document.body.removeEventListener('htmx:beforeHistorySave', window._vnDtCleanup);
              document.body.removeEventListener('htmx:beforeSwap', window._vnDtCleanup);
            }
            window._vnDtCleanup = function () {
              if (window.jQuery && jQuery.fn.DataTable && jQuery(sel).length && jQuery.fn.DataTable.isDataTable(sel)) {
                try { jQuery(sel).DataTable().destroy(); } catch (_e) {}
              }
            };
            document.body.addEventListener('htmx:beforeHistorySave', window._vnDtCleanup);
            document.body.addEventListener('htmx:beforeSwap', window._vnDtCleanup);

            return dt;
          }

          function aplicarFiltroHistorial(origen) {
            if (typeof origen === 'string') {
              validarYEnlazarFechas(origen);
            } else {
              validarYEnlazarFechas();
            }

            const fDesde  = document.getElementById('filtroDesde');
            const fHasta  = document.getElementById('filtroHasta');
            const fBusc   = document.getElementById('buscadorHistorial');
            const fCaja   = document.getElementById('filtroCajaHistorial');
            const fMetodo = document.getElementById('filtroMetodoHistorial');

            let desde = fDesde ? fDesde.value : '';
            let hasta = fHasta ? fHasta.value : '';
            const q   = fBusc ? fBusc.value.toLowerCase().trim() : '';
            const cajaSel   = fCaja ? fCaja.value.trim() : '';
            const metodoSel = fMetodo ? fMetodo.value.toLowerCase().trim() : '';

            if (desde && hasta && desde > hasta) {
              hasta = desde;
              if (fHasta) fHasta.value = desde;
            }

            const params = new URLSearchParams();
            if (desde) params.set('fecha_inicio', desde);
            if (hasta) params.set('fecha_fin', hasta);
            if (q) params.set('q', q);
            if (cajaSel) params.set('caja_id', cajaSel);
            if (metodoSel) params.set('metodo', metodoSel);
            const qStr = params.toString() ? ('?' + params.toString()) : '';

            const btnWord  = document.getElementById('btnExportWordHistorial');
            const btnExcel = document.getElementById('btnExportExcelHistorial');
            const btnPdf   = document.getElementById('btnExportPdfHistorial');
            if (btnWord) btnWord.href   = obtenerConfigVentas().urlExportWord + qStr;
            if (btnExcel) btnExcel.href = obtenerConfigVentas().urlExportExcel + qStr;
            if (btnPdf) btnPdf.href     = obtenerConfigVentas().urlExportPdf + qStr;

            if (!dtHistorial) {
              dtHistorial = iniciarDataTableHistorial();
            }
            if (dtHistorial) {
              dtHistorial.draw();
            }
          }

          let cargandoFiltroHist = false;
          function recargarSeccionHistorial(url, mantenerFiltrosAbiertos) {
            if (cargandoFiltroHist) return;
            cargandoFiltroHist = true;
            const mainEl = document.querySelector('.cys-main');
            const scrollMain = mainEl ? mainEl.scrollTop : 0;
            const scrollWin = window.scrollY || 0;
            const advActual = document.getElementById('mpFiltrosVentasHist');
            const estabaAbierto = Boolean(mantenerFiltrosAbiertos && advActual && advActual.classList.contains('show'));
            const secActual = document.getElementById('seccionHistorial');
            if (secActual) secActual.style.opacity = '0.7';

            fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })
              .then(function (r) { return r.text(); })
              .then(function (html) {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const nuevaSec = doc.getElementById('seccionHistorial');
                const actual = document.getElementById('seccionHistorial');
                if (!nuevaSec || !actual) {
                  window.location.href = url;
                  return;
                }
                if (estabaAbierto) {
                  const nuevoAdv = nuevaSec.querySelector('#mpFiltrosVentasHist');
                  const nuevoToggle = nuevaSec.querySelector('.mp-searchbar__toggle');
                  if (nuevoAdv) nuevoAdv.classList.add('show');
                  if (nuevoToggle) nuevoToggle.setAttribute('aria-expanded', 'true');
                }
                if (window.jQuery && jQuery.fn.DataTable && jQuery('#tablaHistorial').length && jQuery.fn.DataTable.isDataTable('#tablaHistorial')) {
                  try { jQuery('#tablaHistorial').DataTable().destroy(); } catch (_e) {}
                }
                dtHistorial = null;
                actual.replaceWith(nuevaSec);
                try { window.history.replaceState({}, '', url); } catch (_e) {}
                enlazarControlesHistorial();
                if (window.setupStrictCYSTooltips) window.setupStrictCYSTooltips();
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
                cargandoFiltroHist = false;
                const sec = document.getElementById('seccionHistorial');
                if (sec) sec.style.opacity = '';
              });
          }

          function enlazarControlesHistorial() {
            const formHist = document.getElementById('formFiltroHistorial');
            if (formHist && !formHist.dataset.vnSubmitBound) {
              formHist.dataset.vnSubmitBound = '1';
              formHist.addEventListener('submit', function(e) {
                e.preventDefault();
                validarYEnlazarFechas();
                const params = new URLSearchParams();
                const fd = new FormData(formHist);
                fd.forEach(function (val, key) {
                  const v = String(val || '').trim();
                  if (v) params.set(key, v);
                });
                const base = formHist.getAttribute('action') || window.location.pathname;
                const url = params.toString() ? (base + '?' + params.toString()) : base;
                recargarSeccionHistorial(url, true);
              });
            }

            const fDesde = document.getElementById('filtroDesde');
            if (fDesde && !fDesde.dataset.vnBound) {
              fDesde.dataset.vnBound = '1';
              fDesde.addEventListener('change', () => aplicarFiltroHistorial('desde'));
              fDesde.addEventListener('input', () => aplicarFiltroHistorial('desde'));
            }

            const fHasta = document.getElementById('filtroHasta');
            if (fHasta && !fHasta.dataset.vnBound) {
              fHasta.dataset.vnBound = '1';
              fHasta.addEventListener('change', () => aplicarFiltroHistorial('hasta'));
              fHasta.addEventListener('input', () => aplicarFiltroHistorial('hasta'));
            }

            const fCaja = document.getElementById('filtroCajaHistorial');
            if (fCaja && !fCaja.dataset.vnBound) {
              fCaja.dataset.vnBound = '1';
              fCaja.addEventListener('change', () => aplicarFiltroHistorial('caja'));
            }

            const fMetodo = document.getElementById('filtroMetodoHistorial');
            if (fMetodo && !fMetodo.dataset.vnBound) {
              fMetodo.dataset.vnBound = '1';
              fMetodo.addEventListener('change', () => aplicarFiltroHistorial('metodo'));
            }

            const fBusc = document.getElementById('buscadorHistorial');
            if (fBusc && !fBusc.dataset.vnBound) {
              fBusc.dataset.vnBound = '1';
              fBusc.addEventListener('input', () => aplicarFiltroHistorial('busqueda'));
              fBusc.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  aplicarFiltroHistorial('busqueda');
                }
              });
            }

            const btnLimp = document.getElementById('btnLimpiarFiltro');
            if (btnLimp && !btnLimp.dataset.vnBound) {
              btnLimp.dataset.vnBound = '1';
              btnLimp.addEventListener('click', function(e) {
                e.preventDefault();
                const tieneParams = window.location.search && window.location.search.length > 1;
                if (tieneParams) {
                  recargarSeccionHistorial(btnLimp.getAttribute('href') || window.location.pathname, true);
                } else {
                  const f1 = document.getElementById('filtroDesde');
                  const f2 = document.getElementById('filtroHasta');
                  const f3 = document.getElementById('buscadorHistorial');
                  const f4 = document.getElementById('filtroCajaHistorial');
                  const f5 = document.getElementById('filtroMetodoHistorial');
                  if (f1) { f1.value = ''; f1.removeAttribute('max'); }
                  if (f2) { f2.value = ''; f2.removeAttribute('min'); }
                  if (f3) f3.value = '';
                  if (f4) f4.value = '';
                  if (f5) f5.value = '';
                  aplicarFiltroHistorial();
                  mostrarToast('Filtros limpiados.', 'success');
                }
              });
            }

            validarYEnlazarFechas();
            aplicarFiltroHistorial();
            initMenuExportar();
          }

          // ══ MENÚ DESPLEGABLE "EXPORTAR" (Word / Excel / PDF / Imprimir) ══
          function initMenuExportar() {
              const btn  = document.getElementById('btnExportar');
              const menu = document.getElementById('menuExportar');
              if (!btn || !menu || btn.dataset.vnExpBound) return;
              btn.dataset.vnExpBound = '1';

              function cerrarMenu() {
                menu.classList.remove('show');
                btn.setAttribute('aria-expanded', 'false');
              }

              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  e.stopPropagation();
                  const abierto = menu.classList.toggle('show');
                  btn.setAttribute('aria-expanded', abierto ? 'true' : 'false');
              });

              // Limpiar listeners previos en navegaciones htmx
              if (window._cysVentasExportOutsideClick) {
                document.removeEventListener('click', window._cysVentasExportOutsideClick);
              }
              window._cysVentasExportOutsideClick = function(e) {
                if (!menu.contains(e.target) && !btn.contains(e.target)) cerrarMenu();
              };
              document.addEventListener('click', window._cysVentasExportOutsideClick);

              if (window._cysVentasExportKeydown) {
                document.removeEventListener('keydown', window._cysVentasExportKeydown);
              }
              window._cysVentasExportKeydown = function(e) {
                if (e.key === 'Escape') cerrarMenu();
              };
              document.addEventListener('keydown', window._cysVentasExportKeydown);

              // Word, Excel y PDF: descarga directa con los filtros activos (evita interferencia de htmx)
              ['btnExportWordHistorial', 'btnExportExcelHistorial', 'btnExportPdfHistorial'].forEach(function(id) {
                  const a = document.getElementById(id);
                  if (a) {
                    a.addEventListener('click', function(e) {
                        e.stopPropagation();
                        setTimeout(cerrarMenu, 60);
                    });
                  }
              });

              // Imprimir: solo el historial de ventas (todas las filas filtradas en DataTables)
              const btnPrint = document.getElementById('btnImprimirHistorial');
              if (btnPrint) {
                btnPrint.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    cerrarMenu();
                    if (dtHistorial) dtHistorial.page.len(-1).draw();
                    document.body.classList.add('imprimiendo-historial');
                    setTimeout(function() { window.print(); }, 120);
                });
              }
              if (!window._cysVentasAfterPrintBound) {
                window._cysVentasAfterPrintBound = true;
                window.addEventListener('afterprint', function() {
                    document.body.classList.remove('imprimiendo-historial');
                    if (dtHistorial) dtHistorial.page.len(10).draw();
                });
              }
          }

          enlazarControlesHistorial();

          // ══ MODAL DE COBRO DE SALDO PENDIENTE (CAMBIAR A PAGADA) ══
          function configurarModalCobro(btn) {
            if (!btn) return;
            const vid = btn.dataset.ventaId;
            const cliente = btn.dataset.cliente || 'Consumidor final';
            const total = parseFloat(btn.dataset.total) || 0;
            const cobrado = parseFloat(btn.dataset.cobrado) || 0;
            const deuda = parseFloat(btn.dataset.deuda) || 0;
            const obs = btn.dataset.obs || '';

            const vidEl = document.getElementById('cobroVentaId');
            if (vidEl) vidEl.textContent = vid;
            const cliEl = document.getElementById('cobroCliente');
            if (cliEl) cliEl.textContent = cliente;
            const totEl = document.getElementById('cobroTotalVenta');
            if (totEl) totEl.textContent = '$' + Math.round(total).toLocaleString('es-CO');
            const cobEl = document.getElementById('cobroYaCobrado');
            if (cobEl) cobEl.textContent = '$' + Math.round(cobrado).toLocaleString('es-CO');
            const deuEl = document.getElementById('cobroSaldoDeuda');
            if (deuEl) deuEl.textContent = '$' + Math.round(deuda).toLocaleString('es-CO');

            const inpMonto = document.getElementById('inputMontoCobro');
            if (inpMonto) {
              inpMonto.value = Math.round(deuda);
              inpMonto.max = Math.round(deuda);
              inpMonto.min = 1;
            }

            const obsBox = document.getElementById('cobroObsBox');
            const obsTxt = document.getElementById('cobroMotivoTexto');
            if (obs && obsBox && obsTxt) {
              obsTxt.textContent = obs;
              obsBox.style.display = 'block';
            } else if (obsBox) {
              obsBox.style.display = 'none';
            }

            const form = document.getElementById('formCobrarSaldo');
            if (form && vid) {
              const targetUrl = `/ventas/cobrar-saldo/${vid}/`;
              form.action = targetUrl;
              form.setAttribute('action', targetUrl);
            }
            const hid = document.getElementById('cobroHiddenVentaId');
            if (hid && vid) hid.value = vid;
          }

          document.querySelectorAll('.btn-abrir-cobro').forEach(btn => {
              btn.addEventListener('click', function() {
                  configurarModalCobro(this);
              });
          });

          const modalCobroEl = document.getElementById('modalCobrarSaldo');
          if (modalCobroEl) {
            modalCobroEl.addEventListener('show.bs.modal', function(event) {
                if (event.relatedTarget) {
                  configurarModalCobro(event.relatedTarget);
                }
            });
          }

          const formCobro = document.getElementById('formCobrarSaldo');
          if (formCobro) {
            formCobro.addEventListener('submit', function(e) {
                const hid = document.getElementById('cobroHiddenVentaId');
                const vid = hid ? hid.value : (document.getElementById('cobroVentaId')?.textContent || '').trim();
                if (vid) {
                  const targetUrl = `/ventas/cobrar-saldo/${vid}/`;
                  this.action = targetUrl;
                  this.setAttribute('action', targetUrl);
                }
                // Ocultar modal y limpiar backdrops para evitar pantalla negra
                const mEl = document.getElementById('modalCobrarSaldo');
                if (mEl && window.bootstrap && window.bootstrap.Modal) {
                  const inst = window.bootstrap.Modal.getInstance(mEl);
                  if (inst) inst.hide();
                }
                document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
                document.body.classList.remove('modal-open');
                document.body.style.removeProperty('overflow');
                document.body.style.removeProperty('padding-right');
            });
          }

          const btnPagarTodo = document.getElementById('btnPagarTodo');
          if (btnPagarTodo) {
            btnPagarTodo.addEventListener('click', function() {
                const inp = document.getElementById('inputMontoCobro');
                if (inp && inp.max) inp.value = inp.max;
            });
          }

          // ══ MODAL ELIMINAR VENTA ══
          document.querySelectorAll('.btn-abrir-eliminar').forEach(btn => {
              btn.addEventListener('click', function() {
                  if (!CAJA_ABIERTA) {
                    mostrarToast('La caja está bloqueada. Debes abrir caja para poder anular o eliminar ventas.', 'warning');
                    return;
                  }
                  const vid = this.dataset.ventaId;
                  const cliente = this.dataset.cliente || 'Consumidor final';
                  const total = parseFloat(this.dataset.total) || 0;
                  const fecha = this.dataset.fecha || '—';

                  const vidEl = document.getElementById('eliminarVentaIdText');
                  if (vidEl) vidEl.textContent = vid;
                  const cliEl = document.getElementById('eliminarClienteNombre');
                  if (cliEl) cliEl.textContent = cliente;
                  const totEl = document.getElementById('eliminarTotalVenta');
                  if (totEl) totEl.textContent = '$' + Math.round(total).toLocaleString('es-CO');
                  const fecEl = document.getElementById('eliminarFechaVenta');
                  if (fecEl) fecEl.textContent = fecha;

                  const form = document.getElementById('formEliminarVentaModal');
                  if (form) {
                    const targetUrl = '/ventas/eliminar/' + vid + '/';
                    form.action = targetUrl;
                    form.setAttribute('action', targetUrl);
                  }
                  const hid = document.getElementById('eliminarHiddenVentaId');
                  if (hid && vid) hid.value = vid;

                  const motInput = document.getElementById('motivoEliminarVenta');
                  if (motInput) {
                    motInput.value = '';
                    motInput.classList.remove('is-invalid');
                  }
              });
          });

          const formEliminar = document.getElementById('formEliminarVentaModal');
          if (formEliminar) {
            formEliminar.addEventListener('submit', function(e) {
                const motInput = document.getElementById('motivoEliminarVenta');
                if (!motInput || !motInput.value.trim()) {
                  e.preventDefault();
                  alert('Debes indicar obligatoriamente la razón por la cual se va a eliminar la venta.');
                  if (motInput) {
                    motInput.focus();
                    motInput.classList.add('is-invalid');
                  }
                  return false;
                }
                const hid = document.getElementById('eliminarHiddenVentaId');
                const vid = hid ? hid.value : (document.getElementById('eliminarVentaIdText')?.textContent || '').trim();
                if (vid) {
                  const targetUrl = '/ventas/eliminar/' + vid + '/';
                  this.action = targetUrl;
                  this.setAttribute('action', targetUrl);
                }
                // Ocultar modal y limpiar backdrops
                const mEl = document.getElementById('modalEliminarVenta');
                if (mEl && window.bootstrap && window.bootstrap.Modal) {
                  const inst = window.bootstrap.Modal.getInstance(mEl);
                  if (inst) inst.hide();
                }
                document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
                document.body.classList.remove('modal-open');
                document.body.style.removeProperty('overflow');
                document.body.style.removeProperty('padding-right');
            });
          }

          const modalEliminarEl = document.getElementById('modalEliminarVenta');
          if (modalEliminarEl) {
            modalEliminarEl.addEventListener('shown.bs.modal', function () {
                const motInput = document.getElementById('motivoEliminarVenta');
                if (motInput) motInput.focus();
            });
          }

          document.querySelectorAll('.btn-eliminar-bloqueada').forEach(btn => {
              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  mostrarToast('La caja está bloqueada. No se pueden eliminar ventas mientras la caja esté cerrada.', 'warning');
              });
          });

          document.querySelectorAll('.btn-cobro-bloqueado').forEach(btn => {
              btn.addEventListener('click', function(e) {
                  e.preventDefault();
                  mostrarToast('La caja está bloqueada. Debes abrir caja para poder registrar cobros.', 'warning');
              });
          });

          document.querySelectorAll('[data-bs-target="#modalEliminarVenta"]').forEach(btn => {
              btn.addEventListener('click', function(e) {
                  if (!CAJA_ABIERTA) {
                    e.preventDefault();
                    return;
                  }
                  const mEl = document.getElementById('modalEliminarVenta');
                  if (mEl && window.bootstrap) {
                    const m = bootstrap.Modal.getOrCreateInstance(mEl);
                    m.show();
                  }
              });
          });

          function mostrarAvisoModal(tipo, msg) {
            const box = document.getElementById(tipo === 'cierre' ? 'cierreAvisoError' : 'conteoAvisoError');
            const txt = document.getElementById(tipo === 'cierre' ? 'cierreAvisoErrorText' : 'conteoAvisoErrorText');
            if (box && txt) {
              txt.textContent = msg;
              box.classList.remove('d-none');
              box.classList.add('d-flex');
              box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
          }

          function ocultarAvisoModal(tipo) {
            const box = document.getElementById(tipo === 'cierre' ? 'cierreAvisoError' : 'conteoAvisoError');
            if (box) {
              box.classList.add('d-none');
              box.classList.remove('d-flex');
            }
          }

          function validarTeclaDenominacion(e) {
            if (['-', '+', 'e', 'E', '.', ',', 'Subtract'].includes(e.key) || e.keyCode === 189 || e.keyCode === 109) {
              e.preventDefault();
              const modalTipo = e.target.closest('#modalCierre') ? 'cierre' : 'conteo';
              mostrarAvisoModal(modalTipo, 'No se permiten números negativos ni caracteres especiales en el conteo.');
              e.target.classList.add('border-danger');
              setTimeout(() => { e.target.classList.remove('border-danger'); }, 2500);
            }
          }

          function obtenerBaseEsperadaApertura() {
            const modal = document.getElementById('modalConteo');
            if (!modal) return 0;
            return Math.max(0, parseInt(modal.dataset.baseEsperada || '0', 10) || 0);
          }

          function sanitizarInputDenominacion(input) {
            let val = String(input.value || '');
            const modalTipo = input.closest('#modalCierre') ? 'cierre' : 'conteo';
            if (val.includes('-')) {
              mostrarAvisoModal(modalTipo, 'No se permiten valores negativos en el arqueo o cierre de caja.');
              input.classList.add('border-danger');
              setTimeout(() => { input.classList.remove('border-danger'); }, 2500);
            }
            let clean = val.replace(/[^0-9]/g, '');
            input.value = clean; // Se mantiene en blanco si se borra, no pone '0'

            if (input.classList.contains('denom-ct')) {
              const baseEsp = obtenerBaseEsperadaApertura();
              const limiteMax = baseEsp > 0 ? baseEsp : 5000000;
              const denomVal = parseInt(input.dataset.valor, 10) || 0;
              if (denomVal > 0 && clean !== '') {
                let otros = 0;
                document.querySelectorAll('.denom-ct').forEach(d => {
                    if (d !== input) {
                      otros += (parseInt(d.value, 10) || 0) * (parseInt(d.dataset.valor, 10) || 0);
                    }
                });
                const restante = Math.max(0, limiteMax - otros);
                const maxCant = Math.floor(restante / denomVal);
                const cantActual = parseInt(clean, 10) || 0;
                if (cantActual > maxCant) {
                  input.value = maxCant > 0 ? String(maxCant) : '';
                  input.classList.add('border-danger');
                  setTimeout(() => { input.classList.remove('border-danger'); }, 2500);
                  const msg = baseEsp > 0
                  ? `No puedes superar la base dejada en el turno anterior ($${baseEsp.toLocaleString('es-CO')}).`
                  : `La base inicial no puede superar el máximo permitido ($${limiteMax.toLocaleString('es-CO')}).`;
                  mostrarAvisoModal('conteo', msg);
                }
              }
              recalcApertura({ target: input });
            } else if (input.classList.contains('denom-ci')) {
              recalcCierre();
            }
          }

          function stepDenom(btn, delta) {
            const input = btn.closest('.cys-denom-card')?.querySelector('input');
            if (input) {
              let val = parseInt(input.value, 10) || 0;
              val = Math.max(0, val + delta);
              input.value = val > 0 ? val : '';
              sanitizarInputDenominacion(input);
            }
          }

          // ══ APERTURA DE CAJA ══
          function recalcApertura(e) {
            const baseEsp = obtenerBaseEsperadaApertura();
            const limiteMax = baseEsp > 0 ? baseEsp : 5000000;
            let total = 0;
            let totalBilletes = 0;
            let totalMonedas = 0;

            document.querySelectorAll('.denom-ct').forEach(d => {
                const valor = parseInt(d.dataset.valor, 10) || 0;
                const card = d.closest('.cys-denom-card');
                if (baseEsp > 0 && valor > baseEsp) {
                  d.value = '';
                  d.disabled = true;
                  d.title = `Supera la base anterior ($${baseEsp.toLocaleString('es-CO')})`;
                  if (card) card.style.opacity = '0.42';
                } else {
                  d.disabled = false;
                  d.removeAttribute('title');
                  if (card) card.style.opacity = '';
                }

                const cant = parseInt(d.value, 10) || 0;
                const sub = cant * valor;
                total += sub;

                if (card) {
                  const subSpan = card.querySelector('.cys-denom-subtotal span');
                  if (subSpan) subSpan.textContent = '$' + sub.toLocaleString('es-CO');
                  if (card.classList.contains('cys-denom-card--billete')) totalBilletes += sub;
                  else totalMonedas += sub;
                }
            });

            const manualInput = document.getElementById('inputMontoBaseManual');
            let montoEfectivo = total;
            if (manualInput) {
              if (e && e.target === manualInput) {
                let rawM = String(manualInput.value || '').replace(/[^0-9]/g, '');
                let numM = parseInt(rawM, 10) || 0;
                if (numM > limiteMax) {
                  numM = limiteMax;
                  manualInput.value = String(numM);
                  manualInput.classList.add('border-danger');
                  setTimeout(() => { manualInput.classList.remove('border-danger'); }, 2500);
                  const msg = baseEsp > 0
                  ? `No puedes superar la base dejada en el turno anterior ($${baseEsp.toLocaleString('es-CO')}).`
                  : `La base inicial no puede superar el máximo permitido ($${limiteMax.toLocaleString('es-CO')}).`;
                  mostrarAvisoModal('conteo', msg);
                } else {
                  manualInput.value = rawM;
                }
                manualInput.dataset.userEdited = rawM !== '' ? 'true' : '';
                montoEfectivo = numM;
              } else {
                manualInput.dataset.userEdited = '';
                manualInput.value = total > 0 ? total : '';
                montoEfectivo = total;
              }
            }

            const totEl = document.getElementById('totalConteo');
            if (totEl) totEl.textContent = '$' + montoEfectivo.toLocaleString('es-CO');
            const tbBadge = document.getElementById('totalBilletesCt');
            if (tbBadge) tbBadge.textContent = '$' + totalBilletes.toLocaleString('es-CO');
            const tmBadge = document.getElementById('totalMonedasCt');
            if (tmBadge) tmBadge.textContent = '$' + totalMonedas.toLocaleString('es-CO');

            const badgeEstado = document.getElementById('badgeEstadoBaseApertura');
            const btnConfirmar = document.getElementById('btnConfirmarConteo');
            if (baseEsp > 0) {
              const diff = montoEfectivo - baseEsp;
              if (badgeEstado) {
                if (diff === 0) {
                  badgeEstado.textContent = '✓ Coincide exactamente';
                  badgeEstado.style.background = 'var(--vn-m-green-soft)';
                  badgeEstado.style.color = 'var(--vn-m-green)';
                  badgeEstado.style.border = '1px solid color-mix(in srgb, var(--vn-m-green) 40%, transparent)';
                  ocultarAvisoModal('conteo');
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
                btnConfirmar.disabled = (montoEfectivo !== baseEsp);
              }
            } else if (btnConfirmar) {
              btnConfirmar.disabled = (montoEfectivo > limiteMax);
            }
          }

          // ══ CIERRE DE CAJA ══
          function recalcCierre() {
            let total = 0;
            let totalBilletes = 0;
            let totalMonedas = 0;

            document.querySelectorAll('.denom-ci').forEach(d => {
                const cant = parseInt(d.value, 10) || 0;
                const valor = parseInt(d.dataset.valor, 10) || 0;
                const sub = cant * valor;
                total += sub;

                const card = d.closest('.cys-denom-card');
                if (card) {
                  const subSpan = card.querySelector('.cys-denom-subtotal span');
                  if (subSpan) subSpan.textContent = '$' + sub.toLocaleString('es-CO');
                  if (card.classList.contains('cys-denom-card--billete')) totalBilletes += sub;
                  else totalMonedas += sub;
                }
            });

            const totFmt = '$' + total.toLocaleString('es-CO');
            const totCierreEl = document.getElementById('totalCierre');
            if (totCierreEl) totCierreEl.textContent = totFmt;
            const resTotEl = document.getElementById('resumenTotalContado');
            if (resTotEl) resTotEl.textContent = totFmt;

            const baseInput = document.getElementById('baseSiguiente');
            const base = parseInt(baseInput ? baseInput.value : 0, 10) || 0;
            const retEl = document.getElementById('resumenRetirar');
            if (retEl) retEl.textContent = '$' + Math.max(0, total - base).toLocaleString('es-CO');

            const tbBadge = document.getElementById('totalBilletesCi');
            if (tbBadge) tbBadge.textContent = '$' + totalBilletes.toLocaleString('es-CO');
            const tmBadge = document.getElementById('totalMonedasCi');
            if (tmBadge) tmBadge.textContent = '$' + totalMonedas.toLocaleString('es-CO');
          }

          function initConteoYModales() {
            document.querySelectorAll('.pago-input').forEach(inp => {
                if (inp.dataset.vnFocusBound) return;
                inp.dataset.vnFocusBound = '1';
                inp.addEventListener('focus', function () {
                    if (this.value === '0') this.value = '';
                });
                inp.addEventListener('blur', function () {
                    if (this.value === '') this.value = '0';
                });
            });

            document.querySelectorAll('.denom-ct').forEach(i => {
                if (i.dataset.vnDenomBound) return;
                i.dataset.vnDenomBound = '1';
                i.addEventListener('keydown', validarTeclaDenominacion);
                i.addEventListener('input', function () { sanitizarInputDenominacion(this); });
                ['change', 'keyup'].forEach(evt => i.addEventListener(evt, recalcApertura));
            });

            const manualInput = document.getElementById('inputMontoBaseManual');
            if (manualInput && !manualInput.dataset.vnBound) {
              manualInput.dataset.vnBound = '1';
              ['input', 'change', 'keyup'].forEach(evt => manualInput.addEventListener(evt, recalcApertura));
            }

            document.querySelectorAll('.denom-ci').forEach(i => {
                if (i.dataset.vnDenomBound) return;
                i.dataset.vnDenomBound = '1';
                i.addEventListener('keydown', validarTeclaDenominacion);
                i.addEventListener('input', function () { sanitizarInputDenominacion(this); });
                ['change', 'keyup'].forEach(evt => i.addEventListener(evt, recalcCierre));
            });

            const btnConfirmarConteo = document.getElementById('btnConfirmarConteo');
            if (btnConfirmarConteo) {
              btnConfirmarConteo.addEventListener('click', function() {
                  ocultarAvisoModal('conteo');

                  const denoms = {};
                  let montoCalculado = 0;
                  let hasError = false;
                  let errorMsg = '';

                  document.querySelectorAll('.denom-ct').forEach(d => {
                      const valStr = String(d.value || '').trim();
                      const cant = parseInt(valStr, 10) || 0;
                      const val  = parseInt(d.dataset.valor, 10) || 0;

                      if (valStr.includes('-') || isNaN(cant) || cant < 0 || /[^0-9]/.test(valStr)) {
                        hasError = true;
                        d.classList.add('border-danger');
                        errorMsg = 'No se permiten números negativos ni datos erróneos en el conteo.';
                      } else {
                        d.classList.remove('border-danger');
                        if (cant > 0) denoms[d.dataset.valor] = cant;
                        montoCalculado += cant * val;
                      }
                  });

                  const manualValRaw = document.getElementById('inputMontoBaseManual')?.value || '';
                  if (manualValRaw.includes('-') || /[^0-9.]/.test(manualValRaw)) {
                    hasError = true;
                    errorMsg = 'El monto base manual no puede ser negativo ni erróneo.';
                  }

                  if (hasError) {
                    mostrarAvisoModal('conteo', errorMsg);
                    return;
                  }

                  const manualVal = parseFloat(manualValRaw || 0);
                  const montoFinal = (manualVal > 0) ? manualVal : montoCalculado;

                  const baseEsp = obtenerBaseEsperadaApertura();
                  const limiteMax = baseEsp > 0 ? baseEsp : 5000000;
                  if (baseEsp > 0 && montoFinal !== baseEsp) {
                    mostrarAvisoModal(
                      'conteo',
                      `Solo puedes abrir la caja con exactamente la base del turno anterior ($${baseEsp.toLocaleString('es-CO')}).`
                    );
                    return;
                  }
                  if (montoFinal > limiteMax) {
                    mostrarAvisoModal(
                      'conteo',
                      `La base inicial no puede superar el máximo permitido ($${limiteMax.toLocaleString('es-CO')}).`
                    );
                    return;
                  }

                  const obsEl = document.getElementById('ctObservacion');
                  const obs = obsEl ? obsEl.value : '';

                  btnConfirmarConteo.disabled = true;
                  btnConfirmarConteo.innerHTML = '<i class="bi bi-hourglass-split me-2"></i> Abriendo caja...';

                  fetch(obtenerConfigVentas().urlApertura, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': obtenerConfigVentas().csrfToken,
                        'X-Requested-With': 'XMLHttpRequest'
                      },
                      body: JSON.stringify({ monto_base: montoFinal, observacion: obs, denominaciones: denoms })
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
                        btnConfirmarConteo.innerHTML = '<i class="bi bi-check-circle-fill me-2"></i> Confirmar conteo e iniciar turno';
                        mostrarAvisoModal('conteo', data.error || 'No se pudo registrar la apertura de caja.');
                      }
                  })
                  .catch(err => {
                      console.error('Error al guardar apertura:', err);
                      btnConfirmarConteo.disabled = false;
                      btnConfirmarConteo.innerHTML = '<i class="bi bi-check-circle-fill me-2"></i> Confirmar conteo e iniciar turno';
                      mostrarAvisoModal('conteo', 'Error al procesar la apertura de caja: ' + err.message);
                  });
              });
            }

            const baseInput = document.getElementById('baseSiguiente');
            if (baseInput) {
              baseInput.addEventListener('keydown', function(e) {
                  if (['-', '+', 'e', 'E', '.', ','].includes(e.key)) {
                    e.preventDefault();
                    mostrarAvisoModal('cierre', 'No se permiten valores negativos en la base reservada.');
                  }
              });
              baseInput.addEventListener('input', function() {
                  this.value = String(this.value || '').replace(/[^0-9]/g, '');
                  const totalStr = document.getElementById('totalCierre') ? document.getElementById('totalCierre').textContent : '0';
                  const total = parseInt(totalStr.replace(/\D/g,''), 10) || 0;
                  const base  = parseInt(this.value, 10) || 0;
                  const resBaseEl = document.getElementById('resumenBaseSig');
                  if (resBaseEl) resBaseEl.textContent = '$' + base.toLocaleString('es-CO');
                  const retEl = document.getElementById('resumenRetirar');
                  if (retEl) retEl.textContent = '$' + Math.max(0, total - base).toLocaleString('es-CO');
              });
            }

            const btnConfirmarCierre = document.getElementById('btnConfirmarCierre');
            if (btnConfirmarCierre) {
              btnConfirmarCierre.addEventListener('click', function() {
                  ocultarAvisoModal('cierre');

                  const denoms = {};
                  let monto = 0;
                  let hasError = false;
                  let errorMsg = '';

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
                        monto += cant * val;
                      }
                  });

                  const baseEl = document.getElementById('baseSiguiente');
                  const baseValStr = baseEl ? String(baseEl.value || '').trim() : '';
                  if (baseValStr.includes('-') || /[^0-9]/.test(baseValStr)) {
                    hasError = true;
                    if (baseEl) baseEl.classList.add('border-danger');
                    errorMsg = 'El monto base reservado no puede ser negativo ni erróneo.';
                  } else if (baseEl) {
                    baseEl.classList.remove('border-danger');
                  }

                  if (hasError) {
                    mostrarAvisoModal('cierre', errorMsg);
                    return;
                  }

                  const base = parseInt(baseValStr || 0, 10) || 0;

                  btnConfirmarCierre.disabled = true;
                  btnConfirmarCierre.innerHTML = '<i class="bi bi-hourglass-split me-2"></i> Cerrando caja...';

                  fetch(obtenerConfigVentas().urlCierre, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': obtenerConfigVentas().csrfToken,
                        'X-Requested-With': 'XMLHttpRequest'
                      },
                      body: JSON.stringify({ total_contado: monto, monto_base_siguiente: base, total_retirado: Math.max(0, monto - base), denominaciones: denoms })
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
                        location.reload();
                      } else {
                        btnConfirmarCierre.disabled = false;
                        btnConfirmarCierre.innerHTML = '<i class="bi bi-lock-fill me-2"></i> Confirmar y cerrar caja';
                        mostrarAvisoModal('cierre', data.error || 'Error al cerrar caja.');
                      }
                  })
                  .catch(err => {
                      console.error('Error al guardar cierre:', err);
                      btnConfirmarCierre.disabled = false;
                      btnConfirmarCierre.innerHTML = '<i class="bi bi-lock-fill me-2"></i> Confirmar y cerrar caja';
                      mostrarAvisoModal('cierre', 'Error al procesar el cierre de caja: ' + err.message);
                  });
              });
            }

            const modalConteo = document.getElementById('modalConteo');
            if (modalConteo) {
              modalConteo.addEventListener('shown.bs.modal', function() {
                  ocultarAvisoModal('conteo');
                  document.querySelectorAll('.denom-ct').forEach(i => {
                      i.value = '';
                      i.classList.remove('border-danger');
                  });
                  const manualInput = document.getElementById('inputMontoBaseManual');
                  if (manualInput) {
                    manualInput.value = '';
                    delete manualInput.dataset.userEdited;
                  }
                  recalcApertura();
              });
            }

            const modalCierre = document.getElementById('modalCierre');
            if (modalCierre) {
              modalCierre.addEventListener('shown.bs.modal', function() {
                  ocultarAvisoModal('cierre');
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

            // ── FORZAR APERTURA DE MODALES CON CLICK DIRECTO (EN CUALQUIER NAVEGADOR) ──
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

            // ── TOOLTIPS DINÁMICOS SOLO HOVER ──
            if (window.setupStrictCYSTooltips) {
              window.setupStrictCYSTooltips();
            }
          }

          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initConteoYModales);
          } else {
            initConteoYModales();
          }

          window.validarTeclaDenominacion = validarTeclaDenominacion;
          window.sanitizarInputDenominacion = sanitizarInputDenominacion;
          window.stepDenom = stepDenom;
      })();
