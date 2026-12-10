/* ══════════════════════════════════════════
   categorias.js — CYS Ltda
   ══════════════════════════════════════════ */
(function () {
  "use strict";

  // htmx re-ejecuta el script en cada navegación: limpia la instancia anterior
  if (window.__cysCatCleanup) window.__cysCatCleanup();

  const $ = (s, c) => (c || document).querySelector(s);
  const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));

  const page = $(".cys-categorias-page");
  if (!page) return;

  const ctrl = new AbortController();
  const opt = { signal: ctrl.signal };
  let resizeObs = null;
  let temaObs = null;

  /* ---------- Tema claro/oscuro (según el color de fondo real) ---------- */
  // Luminosidad (0 a 1) del primer ancestro con fondo no transparente
  function luminosidadFondo() {
    let el = $("#seccionListaCategorias") || page;
    while (el) {
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (m && (m.length < 4 || parseFloat(m[3]) > 0.5)) {
        return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255;
      }
      el = el.parentElement;
    }
    return 1;
  }

  // ¿El tema se llama "alto contraste"? (clase o atributo en <html>/<body>)
  function nombreAltoContraste() {
    const re = /contrast/i;
    return [document.documentElement, document.body].some(function (el) {
      if (re.test(el.className || "")) return true;
      return Array.from(el.attributes).some(function (a) {
        return re.test(a.name) || re.test(a.value);
      });
    });
  }

  // Devuelve "light", "hc" (alto contraste) o "dark"
  function modoTema() {
    const lum = luminosidadFondo();
    if (lum > 0.55) return "light";
    if (nombreAltoContraste() || lum < 0.05) return "hc";
    return "dark";
  }

  // Copia el color de acento del tema (el del título "Categorías")
  // a la variable --cys-acento, que usa la barra de búsqueda.
  function sincronizarAcento() {
    const ref = $(".cys-cat-panel__title i") || $(".cys-cat-panel__title");
    if (!ref) return;
    page.style.setProperty("--cys-acento", getComputedStyle(ref).color);
  }

  // Fondo real (primer ancestro no transparente) como texto "rgb(...)"
  function fondoOpaco() {
    let el = $("#seccionListaCategorias") || page;
    while (el) {
      const bg = getComputedStyle(el).backgroundColor;
      const m = bg.match(/[\d.]+/g);
      if (m && (m.length < 4 || parseFloat(m[3]) > 0.5)) {
        return "rgb(" + m[0] + ", " + m[1] + ", " + m[2] + ")";
      }
      el = el.parentElement;
    }
    return "#ffffff";
  }

  // Copia fondo y texto del tema a las variables que usa la lista del select
  function sincronizarSelect(modo) {
    page.style.setProperty("--cys-sel-bg", fondoOpaco());
    page.style.setProperty("--cys-sel-fg", getComputedStyle(page).color);
    page.style.setProperty("--cys-esquema", modo === "light" ? "light" : "dark");
  }

  function aplicarTema() {
    const modo = modoTema();
    sincronizarSelect(modo);
    const objetivos = [page].concat($$(".cys-menu-acciones"));
    objetivos.forEach(function (el) {
      el.classList.toggle("cys-acc-light", modo === "light");
      el.classList.toggle("cys-acc-hc", modo === "hc");
    });
    sincronizarAcento();
  }

  temaObs = new MutationObserver(function () {
    aplicarTema();
    setTimeout(aplicarTema, 350); // por si el cambio de tema tiene transición
  });
  [document.documentElement, document.body].forEach(function (el) {
    temaObs.observe(el, { attributes: true });
  });
  aplicarTema();

  /* ---------- Menús de acciones (•••) ---------- */
  // Cierra cualquier menú de acciones abierto
  function cerrarMenus() {
    if (!window.bootstrap || !bootstrap.Dropdown) return;
    $$(".cys-btn-acciones.show").forEach(function (b) {
      const inst = bootstrap.Dropdown.getInstance(b);
      if (inst) inst.hide();
    });
  }

  window.__cysCatCleanup = function () {
    cerrarMenus();
    $$("body > .cys-menu-acciones").forEach(function (m) { m.remove(); });
    ctrl.abort();
    if (resizeObs) resizeObs.disconnect();
    if (temaObs) temaObs.disconnect();
    document.body.style.overflow = "";
  };

  // Al abrir: el menú se mueve al <body> para que la tabla no lo recorte
  document.addEventListener("show.bs.dropdown", function (e) {
    const btn = e.target.closest && e.target.closest(".cys-btn-acciones");
    if (!btn) return;
    const menu = btn.__cysMenu || btn.nextElementSibling;
    if (!menu) return;
    btn.__cysMenu = menu;
    btn.__cysHogar = btn.parentElement;
    document.body.appendChild(menu);
    aplicarTema();
  }, opt);

  // Al cerrar: el menú vuelve a su fila
  document.addEventListener("hidden.bs.dropdown", function (e) {
    const btn = e.target.closest && e.target.closest(".cys-btn-acciones");
    if (!btn || !btn.__cysMenu || !btn.__cysHogar) return;
    btn.__cysHogar.appendChild(btn.__cysMenu);
  }, opt);

  const URL_EXCEL = page.dataset.urlExcel;
  const URL_PDF = page.dataset.urlPdf;

  /* ---------- Utilidad: estilos inline con !important ---------- */
  function forzar(el, props) {
    if (!el) return;
    Object.keys(props).forEach(function (k) {
      el.style.setProperty(k, props[k], "important");
    });
  }

  /* ---------- Overlays ---------- */
  function abrirOverlay(o) { o.classList.add("is-open"); document.body.style.overflow = "hidden"; }
  function cerrarOverlay(o) {
    o.classList.remove("is-open");
    if (!$(".cys-modal-overlay.is-open")) document.body.style.overflow = "";
  }

  /* ---------- Exportar ---------- */
  const exportWrap = $("#cysExport");
  $("#cysExportTrigger").addEventListener("click", function (e) {
    e.stopPropagation();
    exportWrap.classList.toggle("is-open");
  }, opt);

  $$("#cysExportMenu li").forEach(function (li) {
    li.addEventListener("click", function () {
      exportWrap.classList.remove("is-open");
      const t = li.dataset.export;
      if (t === "excel") window.location.href = URL_EXCEL + window.location.search;
      else if (t === "pdf") window.location.href = URL_PDF + window.location.search;
      else window.print();
    }, opt);
  });

  /* ---------- Botón Filtros: abre/cierra el panel ---------- */
  const filtrosBtn = $("#cysFiltrosBtn");
  const filtrosPanel = $("#cysFiltrosPanel");

  if (filtrosBtn && filtrosPanel) {
    filtrosBtn.addEventListener("click", function () {
      const abierto = filtrosPanel.classList.toggle("is-open");
      filtrosBtn.setAttribute("aria-expanded", abierto ? "true" : "false");
    }, opt);
  }

  /* ---------- Validación ---------- */
  const INV_NOMBRE = /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]/g;
  const OK_NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]+$/;
  const INV_CODIGO = /[^A-Za-z0-9]/g;
  const OK_CODIGO = /^[A-Za-z0-9]+$/;

  // Separa palabras pegadas por mayúscula (CervezaPoker → Cerveza Poker),
  // quita espacios dobles/iniciales y pone mayúscula inicial a cada palabra.
  function formatearNombre(v) {
    return v
      .replace(/([a-záéíóúüñ])([A-ZÁÉÍÓÚÜÑ])/g, "$1 $2")
      .replace(/ {2,}/g, " ")
      .replace(/^ +/, "")
      .replace(/(^|\s)([a-záéíóúüñ])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }

  // Palabras que suelen usar en CYS. Agrega aquí las de tus categorías.
  const PALABRAS = [
    "cerveza","cervezas","rubia","negra","roja","poker","aguila","club","colombia",
    "vino","vinos","tinto","blanco","rosado","espumoso","ron","whisky","vodka","tequila",
    "aguardiente","licor","licores","gaseosa","gaseosas","agua","aguas","jugo","jugos",
    "snack","snacks","mecato","pasabocas","cigarrillo","cigarrillos","hielo",
    "energizante","energizantes","bebida","bebidas","aseo","carne","carnes",
    "lacteo","lacteos","dulce","dulces","importado","importada","nacional","artesanal"
  ];

  function sinTildes(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  // ¿La palabra se puede armar juntando 2 o más palabras de la lista?
  // (cervezarubia = cerveza + rubia)
  function seArmaConVarias(palabra) {
    const p = sinTildes(palabra);
    const n = p.length;
    const dp = new Array(n + 1).fill(Infinity);
    dp[0] = 0;
    for (let i = 1; i <= n; i++) {
      PALABRAS.forEach(function (w) {
        const ini = i - w.length;
        if (ini >= 0 && p.slice(ini, i) === sinTildes(w) && dp[ini] + 1 < dp[i]) {
          dp[i] = dp[ini] + 1;
        }
      });
    }
    return dp[n] !== Infinity && dp[n] >= 2;
  }

  // Palabras largas que SÍ son válidas (agrega aquí las que necesites)
  const LARGAS_OK = [
    "aguardiente","aguardientes","cigarrillos","energizantes","refrescantes",
    "importados","importadas","artesanales","espumosos","alcoholicas","alcoholicos",
    "congelados","embutidos","chocolates","galletas","mecatos","tradicional","tradicionales"
  ].map(sinTildes);

  // Una palabra de más de 10 letras que no esté en LARGAS_OK se considera pegada.
  // Así se detectan también las mal escritas (ej: caervezarubia).
  const MAX_PALABRA = 10;
  function hayPalabraPegada(v) {
    return v.split(" ").some(function (p) {
      if (seArmaConVarias(p)) return true;
      return p.length > MAX_PALABRA && LARGAS_OK.indexOf(sinTildes(p)) === -1;
    });
  }

  function mostrarError(input, msg) {
    const cont = input.closest(".cys-field");
    let err = cont.querySelector(".cys-error");
    if (!err) {
      err = document.createElement("small");
      err.className = "cys-error";
      cont.appendChild(err);
    }
    err.textContent = msg;
    err.style.display = msg ? "block" : "none";
    input.classList.toggle("is-invalid", !!msg);
  }

  function activarValidacion(form, fNombre, fCodigo) {
    function okNombre() {
      const v = formatearNombre(fNombre.value.replace(/\s+/g, " ").trim());
      if (!v) { mostrarError(fNombre, "El nombre es obligatorio."); return false; }
      if (!OK_NOMBRE.test(v)) { mostrarError(fNombre, "Solo letras y espacios."); return false; }
      if (v.indexOf(" ") === -1) {
        mostrarError(fNombre, "El nombre debe tener al menos dos palabras separadas por un espacio .");
        return false;
      }
      if (hayPalabraPegada(v)) {
        mostrarError(fNombre, "Separa las palabras con un espacio (ej: Cerveza Rubia).");
        return false;
      }
      mostrarError(fNombre, ""); fNombre.value = v; return true;
    }
    function okCodigo() {
      const v = fCodigo.value.trim().toUpperCase();
      if (!v) { mostrarError(fCodigo, "El código es obligatorio."); return false; }
      if (!OK_CODIGO.test(v)) { mostrarError(fCodigo, "Solo letras y números, sin espacios ni símbolos."); return false; }
      if (!/[0-9]/.test(v)) { mostrarError(fCodigo, "El código debe llevar al menos un número."); return false; }
      mostrarError(fCodigo, ""); fCodigo.value = v; return true;
    }

    fNombre.addEventListener("input", function () {
      const original = fNombre.value;
      const limpio = original.replace(INV_NOMBRE, "");
      const formateado = formatearNombre(limpio);
      const pos = fNombre.selectionStart;

      mostrarError(fNombre, limpio !== original ? "Solo se permiten letras y espacios." : "");

      if (formateado !== original) {
        fNombre.value = formateado;
        const nueva = Math.max(0, Math.min(formateado.length, pos + (formateado.length - original.length)));
        try { fNombre.setSelectionRange(nueva, nueva); } catch (err) { /* ignorar */ }
      }
    }, opt);

    // Al salir del campo se valida, para mostrar el error antes de enviar
    fNombre.addEventListener("blur", function () {
      if (fNombre.value.trim()) okNombre();
    }, opt);

    fCodigo.addEventListener("input", function () {
      const cod = fCodigo.value.replace(INV_CODIGO, "").toUpperCase();
      mostrarError(fCodigo, cod !== fCodigo.value.toUpperCase() ? "Solo letras y números." : "");
      fCodigo.value = cod;
    }, opt);

    form.addEventListener("submit", function (e) {
      const a = okNombre();
      const b = okCodigo();
      if (!a || !b) { e.preventDefault(); (a ? fCodigo : fNombre).focus(); }
    }, opt);
  }

  /* ---------- Formulario crear (izquierda) ---------- */
  const crearForm = $("#cysCrearForm");
  const cNombre = $("#cNombre");
  const cCodigo = $("#cCodigo");
  activarValidacion(crearForm, cNombre, cCodigo);

  /* ---------- Modal editar ---------- */
  const modalOverlay = $("#cysModalOverlay");
  const editForm = $("#cysEditarForm");
  const fNombre = $("#fieldNombre");
  const fCodigo = $("#fieldCodigo");
  const fDesc = $("#fieldDescripcion");
  const charCount = $("#cysCharCount");
  activarValidacion(editForm, fNombre, fCodigo);

  function contador() {
    charCount.textContent = fDesc.value.length + "/" + (fDesc.maxLength > 0 ? fDesc.maxLength : 200);
  }
  fDesc.addEventListener("input", contador, opt);

  /* ---------- Confirmar desactivación ---------- */
  const confirmOverlay = $("#cysConfirmOverlay");
  let formPendiente = null;

  // Delegación: funciona en todas las páginas de la tabla y con el menú en <body>
  document.addEventListener("click", function (e) {
    const btnEditar = e.target.closest(".cys-action-btn--edit");
    if (btnEditar) {
      editForm.action = btnEditar.dataset.url;
      fNombre.value = btnEditar.dataset.nombre || "";
      fCodigo.value = btnEditar.dataset.codigo || "";
      fDesc.value = btnEditar.dataset.descripcion || "";
      [fNombre, fCodigo].forEach(function (i) { mostrarError(i, ""); });
      contador();
      abrirOverlay(modalOverlay);
      fNombre.focus();
      return;
    }

    const btnDesactivar = e.target.closest(".cys-btn-confirmar-toggle");
    if (btnDesactivar) {
      formPendiente = btnDesactivar.closest("form");
      const nombre = formPendiente.dataset.nombre || "esta categoría";
      $("#cysConfirmText").textContent =
        "Las categorías no se eliminan, solo se desactivan para conservar el histórico de productos. " +
        '¿Deseas desactivar "' + nombre + '"?';
      abrirOverlay(confirmOverlay);
    }
  }, opt);

  $("#cysModalClose").addEventListener("click", function () { cerrarOverlay(modalOverlay); }, opt);
  $("#cysCancelBtn").addEventListener("click", function () { cerrarOverlay(modalOverlay); }, opt);

  $("#cysConfirmOk").addEventListener("click", function () {
    if (formPendiente) formPendiente.submit();
    cerrarOverlay(confirmOverlay);
  }, opt);
  $("#cysConfirmCancel").addEventListener("click", function () { cerrarOverlay(confirmOverlay); }, opt);
  $("#cysConfirmClose").addEventListener("click", function () { cerrarOverlay(confirmOverlay); }, opt);

  /* ---------- DATATABLES CATEGORÍAS ---------- */
  if (window.jQuery && jQuery.fn.DataTable) {
    const $tablaCat = jQuery("#tablaCategorias");
    if ($tablaCat.length && !jQuery.fn.DataTable.isDataTable($tablaCat)) {
      const dtCat = $tablaCat.DataTable({
        paging: true,
        pageLength: 10,
        lengthMenu: [5, 10, 25, 50, 100],
        pagingType: "full_numbers",
        searching: true,
        info: true,
        autoWidth: false,
        ordering: true,
        order: [[1, "asc"]],
        columnDefs: [{ targets: [5], orderable: false, searchable: false }],
        language: {
          emptyTable: "No hay categorías registradas.",
          zeroRecords: "Sin resultados para tu búsqueda.",
          info: "Mostrando _START_ a _END_ de _TOTAL_ categorías",
          infoEmpty: "Mostrando 0 a 0 de 0 categorías",
          infoFiltered: "(filtrado de _MAX_ totales)",
          lengthMenu: "Mostrar _MENU_ registros",
          search: "Buscar categoría:",
          paginate: { first: "Primero", previous: "Anterior", next: "Siguiente", last: "Último" }
        }
      });

      /* ===== Buscador + filtros (barra nueva) ===== */
      const inBuscar = $("#cysBuscar");
      const selEstado = $("#cysFiltroEstado");
      const btnLimpiar = $("#cysLimpiarFiltros");

      // Marca el botón "Filtros" cuando hay un filtro aplicado
      function marcarBotonFiltros() {
        if (!filtrosBtn) return;
        filtrosBtn.classList.toggle("is-activo", !!(selEstado && selEstado.value));
      }

      // Aplica el estado elegido (columna 4) sobre el DataTable
      function aplicarFiltroEstado() {
        const estado = selEstado ? selEstado.value : "";
        dtCat.column(4).search(estado ? "^" + estado + "$" : "", true, false).draw();
        marcarBotonFiltros();
        ajustarColumnas();
      }

      if (inBuscar) {
        inBuscar.addEventListener("input", function () {
          dtCat.search(inBuscar.value).draw();
        }, opt);
      }

      if (selEstado) {
        selEstado.addEventListener("change", aplicarFiltroEstado, opt);
      }

      if (btnLimpiar) {
        btnLimpiar.addEventListener("click", function () {
          if (inBuscar) inBuscar.value = "";
          if (selEstado) selEstado.value = "";
          dtCat.search("");
          dtCat.column(4).search("");
          dtCat.draw();
          marcarBotonFiltros();
          ajustarColumnas();
        }, opt);
      }

      /* ===== Ajuste al ancho disponible (barra lateral abierta/cerrada) ===== */
      const panel = $("#seccionListaCategorias");
      const tabla = $("#tablaCategorias");
      const wrap = tabla.closest(".table-responsive") || tabla.parentElement;
      const dtWrapper = $("#tablaCategorias_wrapper");

      $$(".cys-cat-layout > *").forEach(function (el) { forzar(el, { "min-width": "0" }); });
      forzar(panel, { "min-width": "0", "max-width": "100%" });
      forzar(wrap, { "width": "100%", "max-width": "100%", "overflow-x": "auto" });
      forzar(dtWrapper, { "width": "100%", "max-width": "100%", "min-width": "0" });
      forzar(tabla, { "width": "100%", "min-width": "0", "table-layout": "auto" });

      // Orden en que se ocultan columnas si no caben: Descripción, Productos, Código
      const ORDEN_OCULTAR = [2, 3, 0];
      let ultimoAncho = -1;

      function cabe() {
        return tabla.offsetWidth <= wrap.clientWidth + 1;
      }

      function ajustarColumnas() {
        ORDEN_OCULTAR.forEach(function (i) { dtCat.column(i).visible(true, false); });
        dtCat.columns.adjust();

        for (let k = 0; k < ORDEN_OCULTAR.length; k++) {
          if (cabe()) break;
          dtCat.column(ORDEN_OCULTAR[k]).visible(false, false);
          dtCat.columns.adjust();
        }
      }

      let rafId = 0;
      function programarAjuste() {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function () {
          const ancho = panel.clientWidth;
          if (ancho === ultimoAncho) return;
          ultimoAncho = ancho;
          cerrarMenus();          // al abrir/cerrar la barra lateral se cierra el menú
          ajustarColumnas();
        });
      }

      if ("ResizeObserver" in window) {
        resizeObs = new ResizeObserver(programarAjuste);
        resizeObs.observe(panel);
      }
      window.addEventListener("resize", programarAjuste, opt);
      document.addEventListener("transitionend", programarAjuste, opt);

      // Al cambiar de página se cierra el menú y se revisa el ancho
      $tablaCat.on("draw.dt", function () {
        cerrarMenus();
        requestAnimationFrame(function () { if (!cabe()) ajustarColumnas(); });
      });

      // Si la tabla hace scroll horizontal, se cierra el menú
      wrap.addEventListener("scroll", cerrarMenus, opt);

      // Al imprimir se muestran todas las columnas
      window.addEventListener("beforeprint", function () {
        ORDEN_OCULTAR.forEach(function (i) { dtCat.column(i).visible(true, false); });
        dtCat.columns.adjust();
      }, opt);
      window.addEventListener("afterprint", function () { ultimoAncho = -1; programarAjuste(); }, opt);

      programarAjuste();
    }
  }

  /* ---------- Alertas ---------- */
  $$(".cys-alert").forEach(function (a) {
    setTimeout(function () {
      a.style.opacity = "0";
      setTimeout(function () { a.remove(); }, 400);
    }, 5000);
  });

  /* ---------- Cierres globales ---------- */
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#cysExport")) exportWrap.classList.remove("is-open");
    if (e.target.classList.contains("cys-modal-overlay")) cerrarOverlay(e.target);
  }, opt);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    exportWrap.classList.remove("is-open");
    $$(".cys-modal-overlay.is-open").forEach(cerrarOverlay);
  }, opt);
})();