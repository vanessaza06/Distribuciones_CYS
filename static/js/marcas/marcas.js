/* =========================================================
CYS Licorera — Marcas
Todo con delegación de eventos sobre `document` (fase de captura).
Modal crear/editar, filtros, fechas, ordenamiento y exportación.
Sin librerías externas: todo abre al instante.
========================================================= */

(function () {
    "use strict";

    window.CYS_MARCAS_OK = true;

    function $id(id) { return document.getElementById(id); }

    /* ---------------- Validación ----------------
    Nombre: solo letras (con tildes y ñ) y espacios.
    Descripción: solo letras; espacio único solo entre palabras
    (sin espacios al inicio, al final ni dobles). */

    var REGEX_INVALIDOS = /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]/g;
    var REGEX_VALIDO = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]+$/;

    /* ---------------- Palabras pegadas ----------------
    "AguardienteLider" o "AGUARDIENTELIDER" deben escribirse
    "Aguardiente Lider". Para cubrir más casos, agrega palabras
    a PALABRAS_BASE. */

    var PALABRAS_BASE = [
      "aguardiente", "cerveza", "tequila", "ginebra", "whisky", "whiskey",
      "vodka", "brandy", "champagne", "champaña", "aperitivo", "espumoso",
      "mezcal", "cognac"
    ];
    var SUFIJOS_PERMITIDOS = ["s", "es"];   // plurales: Aguardientes, Cervezas

    var MSG_PEGADO = "Separa las palabras con un espacio (ej: Aguardiente Lider).";

    function nombrePegado(nombre) {
      var tokens = String(nombre || "").split(/\s+/);

      for (var i = 0; i < tokens.length; i++) {
        var token = tokens[i];
        if (!token) continue;

        // 1) camelCase (se permite el estilo "McAllister")
        if (!/^Mc[A-ZÁÉÍÓÚÜÑ]/.test(token) &&
          /[a-záéíóúüñ][A-ZÁÉÍÓÚÜÑ]/.test(token)) {
          return true;
        }

        // 2) palabra base pegada al inicio o al final de otra palabra
        var t = normalizar(token);
        for (var j = 0; j < PALABRAS_BASE.length; j++) {
          var b = normalizar(PALABRAS_BASE[j]);
          if (t.length <= b.length) continue;

          if (b.length >= 5 && t.indexOf(b) === 0 &&
            SUFIJOS_PERMITIDOS.indexOf(t.slice(b.length)) === -1) {
            return true;
          }
          if (b.length >= 7 && t.slice(-b.length) === b) {
            return true;
          }
        }
      }
      return false;
    }

    /* ---------------- Marcas existentes (anti-duplicados) ---------------- */

    var MARCAS_EXISTENTES = [];

    function cargarExistentes() {
      var el = $id("cysMarcasExistentes");
      if (!el) return;
      try {
        MARCAS_EXISTENTES = JSON.parse(el.textContent) || [];
      } catch (err) {
        MARCAS_EXISTENTES = [];
      }
    }

    // Minúsculas, sin tildes (conserva la ñ), un solo espacio entre palabras
    function normalizar(texto) {
      var mapa = { "á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u", "ü": "u" };
      return String(texto || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/[áéíóúü]/g, function (c) { return mapa[c]; });
    }

    // ¿Estoy editando y el nombre sigue igual al original?
    function nombreSinCambio(nombre) {
      var form = $id("cysMarcaForm");
      if (!form || !form.dataset.editId) return false;
      return normalizar(nombre) === normalizar(form.dataset.nombreOriginal || "");
    }

    function validarDuplicado(nombre) {
      var form = $id("cysMarcaForm");
      var editId = form && form.dataset.editId ? String(form.dataset.editId) : "";
      var buscado = normalizar(nombre);
      if (!buscado) return false;

      // EDITANDO: si el nombre no cambió respecto al original, no es duplicado.
      if (nombreSinCambio(nombre)) return false;

      for (var i = 0; i < MARCAS_EXISTENTES.length; i++) {
        var m = MARCAS_EXISTENTES[i];
        if (editId && String(m.id) === editId) continue; // ignora la propia marca al editar
        if (normalizar(m.nombre) === buscado) return true;
      }
      return false;
    }

    function mostrarError(inputId, errId, msg) {
      var input = $id(inputId);
      if (!input) return;
      var err = $id(errId);
      if (!err) {
        err = document.createElement("small");
        err.id = errId;
        err.style.cssText = "color:#e5484d;display:block;margin-top:6px;font-size:12px;";
        var cont = input.closest(".cys-field") || input.parentElement;
        cont.appendChild(err);
      }
      err.textContent = msg;
      err.style.display = msg ? "block" : "none";
      input.style.setProperty("border-color", msg ? "#e5484d" : "", msg ? "important" : "");
    }

    function mostrarErrorNombre(msg) { mostrarError("fieldNombre", "cysNombreError", msg); }
    function mostrarErrorDescripcion(msg) { mostrarError("fieldDescripcion", "cysDescripcionError", msg); }

    function validarNombre() {
      var input = $id("fieldNombre");
      if (!input) return true;
      var valor = input.value.replace(/\s+/g, " ").trim();

      if (!valor) {
        mostrarErrorNombre("El nombre es obligatorio.");
        return false;
      }
      if (!REGEX_VALIDO.test(valor)) {
        mostrarErrorNombre("El nombre solo puede tener letras y espacios. Sin números ni símbolos.");
        return false;
      }
      // Al editar sin cambiar el nombre no se exige "palabras separadas"
      if (!nombreSinCambio(valor) && nombrePegado(valor)) {
        mostrarErrorNombre(MSG_PEGADO);
        return false;
      }
      if (validarDuplicado(valor)) {
        mostrarErrorNombre("Esta marca ya existe. Usa otro nombre.");
        return false;
      }
      mostrarErrorNombre("");
      input.value = valor;
      return true;
    }

    function validarDescripcion() {
      var input = $id("fieldDescripcion");
      if (!input) return true;
      var valor = input.value.replace(/\s+/g, " ").trim();

      if (valor && !REGEX_VALIDO.test(valor)) {
        mostrarErrorDescripcion("La descripción solo puede tener letras. Sin números ni símbolos.");
        return false;
      }
      mostrarErrorDescripcion("");
      input.value = valor;
      return true;
    }

    /* ---------------- Modal ---------------- */

    function mostrarOverlay(overlay) {
      overlay.classList.add("cys-modal-overlay--open");
      overlay.style.setProperty("display", "flex", "important");
    }

    function ocultarOverlay(overlay) {
      if (!overlay) return;
      overlay.classList.remove("cys-modal-overlay--open");
      overlay.style.setProperty("display", "none", "important");
    }

    function actualizarEstadoSeleccionado() {
      var activo = $id("fieldEstadoActivo");
      var valor = $id("fieldEstadoValue");
      if (!activo || !valor) return;
      var esActiva = activo.checked;
      valor.value = esActiva ? "activo" : "inactivo";
      var cardA = $id("cysEstadoActivaCard");
      var cardI = $id("cysEstadoInactivaCard");
      if (cardA) cardA.classList.toggle("cys-estado-card--selected", esActiva);
      if (cardI) cardI.classList.toggle("cys-estado-card--selected", !esActiva);
    }

    function setEstado(esActivo) {
      var a = $id("fieldEstadoActivo");
      var i = $id("fieldEstadoInactivo");
      if (a) a.checked = esActivo;
      if (i) i.checked = !esActivo;
      actualizarEstadoSeleccionado();
    }

    function actualizarContador() {
      var desc = $id("fieldDescripcion");
      var cont = $id("cysCharCount");
      if (desc && cont) cont.textContent = desc.value.length + "/200";
    }

    function resetBotonGuardar() {
      var btn = $id("cysGuardarBtn");
      if (btn) btn.disabled = false;
    }

    function abrirModalNueva() {
      var overlay = $id("cysModalOverlay");
      var form = $id("cysMarcaForm");
      if (!overlay || !form) return;

      var page = document.querySelector(".cys-marcas-page");
      $id("cysModalTitle").textContent = "Nueva marca";
      $id("cysModalSubtitle").textContent = "Registra una nueva marca de productos";
      form.reset();
      form.dataset.editId = "";            // creando: no hay marca que ignorar
      form.dataset.nombreOriginal = "";
      if (page && page.dataset.urlCrear) form.action = page.dataset.urlCrear;
      setEstado(true);
      actualizarContador();
      resetBotonGuardar();
      mostrarErrorNombre("");
      mostrarErrorDescripcion("");
      mostrarOverlay(overlay);
      var nombre = $id("fieldNombre");
      if (nombre) nombre.focus();
    }

    function abrirModalEditar(btn) {
      var overlay = $id("cysModalOverlay");
      var form = $id("cysMarcaForm");
      if (!overlay || !form) return;

      $id("cysModalTitle").textContent = "Editar marca";
      $id("cysModalSubtitle").textContent = "Actualiza los datos de la marca";
      $id("fieldNombre").value = btn.dataset.nombre || "";
      $id("fieldDescripcion").value = btn.dataset.descripcion || "";
      form.dataset.editId = btn.dataset.id || "";                 // editando: ignorar esta marca
      form.dataset.nombreOriginal = btn.dataset.nombre || "";     // si el nombre no cambia, no es duplicado
      setEstado(btn.dataset.estado === "activo");
      actualizarContador();
      resetBotonGuardar();
      mostrarErrorNombre("");
      mostrarErrorDescripcion("");
      form.action = btn.dataset.url;   // URL propia de cada marca
      mostrarOverlay(overlay);
      $id("fieldNombre").focus();
    }

    function cerrarModal() {
      ocultarOverlay($id("cysModalOverlay"));
    }

    /* ---------------- Select de estado (Todos los estados) ---------------- */

    function setSelectAbierto(abrir) {
      var sel = $id("cysEstadoSelect");
      var menu = $id("cysEstadoMenu");
      if (!sel || !menu) return;
      sel.classList.toggle("cys-select--open", abrir);
      menu.style.setProperty("display", abrir ? "block" : "none", "important");
    }

    function selectAbierto() {
      var sel = $id("cysEstadoSelect");
      return !!(sel && sel.classList.contains("cys-select--open"));
    }

    function cerrarSelect() { setSelectAbierto(false); }

    /* ---------------- Exportar ---------------- */

    function cerrarExport() {
      var box = $id("cysExport");
      if (box) box.classList.remove("cys-export--open");
    }

    function urlExportacion(tipo) {
      var page = document.querySelector(".cys-marcas-page");
      if (!page || !page.dataset.urlLista) return null;

      var form = $id("cysFiltroForm");
      var params = new URLSearchParams();
      if (form) {
        new FormData(form).forEach(function (valor, clave) {
            if (valor !== "" && clave !== "page") params.append(clave, valor);
        });
      }
      params.set("export", tipo);
      return page.dataset.urlLista + "?" + params.toString();
    }

    function exportar(tipo) {
      var url = urlExportacion(tipo);
      if (!url) return;

      if (tipo === "imprimir") {
        window.open(url, "_blank");
        return;
      }

      var label = $id("cysExportLabel");
      var trigger = $id("cysExportTrigger");
      if (label) label.textContent = "Generando…";
      if (trigger) trigger.disabled = true;
      window.location.href = url;
      setTimeout(function () {
          if (label) label.textContent = "Exportar";
          if (trigger) trigger.disabled = false;
        }, 3500);
    }

    /* ---------------- Fechas ---------------- */

    function validarRangoFechas(cambiado) {
      var desde = $id("fieldDesde");
      var hasta = $id("fieldHasta");
      if (!desde || !hasta) return;

      hasta.min = desde.value || "";
      desde.max = hasta.value || "";

      if (desde.value && hasta.value && desde.value > hasta.value) {
        if (cambiado === desde) hasta.value = desde.value;
        else desde.value = hasta.value;
      }
    }

    /* ---------------- Ordenar tabla (sin librerías) ---------------- */

    var orden = { col: null, asc: true };

    function ordenarTabla(th) {
      var tbody = $id("cysTableBody");
      if (!tbody) return;

      var col = parseInt(th.dataset.col, 10);
      var esNum = th.dataset.type === "num";
      orden.asc = (orden.col === col) ? !orden.asc : true;
      orden.col = col;

      var filas = Array.prototype.slice.call(tbody.rows);
      filas.sort(function (a, b) {
          var x = a.cells[col].textContent.trim();
          var y = b.cells[col].textContent.trim();
          var r = esNum
          ? (parseFloat(x) || 0) - (parseFloat(y) || 0)
          : x.localeCompare(y, "es", { sensitivity: "base" });
          return orden.asc ? r : -r;
      });

      var frag = document.createDocumentFragment();
      filas.forEach(function (tr) { frag.appendChild(tr); });
      tbody.appendChild(frag);

      document.querySelectorAll("#tablaMarcas th.cys-sortable").forEach(function (h) {
          h.classList.remove("cys-sort-asc", "cys-sort-desc");
      });
      th.classList.add(orden.asc ? "cys-sort-asc" : "cys-sort-desc");
    }

    /* ---------------- Paginación: Primero / Anterior / números / Siguiente / Último ----------------
    La paginación de Marcas la genera el servidor (enlaces ?page=N).
    Aquí se completa con textos y con los botones Primero y Último. */

    function estaDeshabilitado(el) {
      return !!(el && (
          el.disabled ||
          el.hasAttribute("disabled") ||
          el.getAttribute("aria-disabled") === "true" ||
          el.classList.contains("disabled")
      ));
    }

    function urlConPagina(n) {
      var u = new URL(window.location.href);
      u.searchParams.set("page", n);
      return u.pathname + "?" + u.searchParams.toString();
    }

    function crearBotonPagina(texto, n, deshabilitado) {
      var el;
      if (deshabilitado) {
        el = document.createElement("button");
        el.type = "button";
        el.disabled = true;
      } else {
        el = document.createElement("a");
        el.href = urlConPagina(n);
      }
      el.className = "cys-page-btn";
      el.textContent = texto;
      return el;
    }

    function mejorarPaginacion() {
      var pag = document.querySelector(".cys-pagination");
      if (!pag || pag.dataset.mejorada === "1") return;

      var botones = pag.querySelectorAll(".cys-page-btn");
      if (botones.length < 2) return;

      var prev = botones[0];
      var next = botones[botones.length - 1];

      // Total de páginas = el número más alto que aparece en la lista
      var total = 1;
      pag.querySelectorAll(".cys-page-numbers a, .cys-page-numbers button").forEach(function (el) {
          var n = parseInt(el.textContent.trim(), 10);
          if (!isNaN(n) && n > total) total = n;
      });

      var enPrimera = estaDeshabilitado(prev);
      var enUltima = estaDeshabilitado(next);

      prev.textContent = "Anterior";
      next.textContent = "Siguiente";

      var primero = crearBotonPagina("Primero", 1, enPrimera);
      var ultimo = crearBotonPagina("Último", total, enUltima);

      pag.insertBefore(primero, prev);
      next.parentNode.insertBefore(ultimo, next.nextSibling);

      pag.dataset.mejorada = "1";
    }

    /* ---------------- Clicks (fase de captura) ---------------- */

    document.addEventListener("click", function (e) {
        var t = e.target;
        if (!t || !t.closest) return;

        if (t.closest("#btnNuevaMarca")) { abrirModalNueva(); return; }

        var btnEditar = t.closest(".cys-action-btn--edit");
        if (btnEditar) { abrirModalEditar(btnEditar); return; }

        if (t.closest("#cysModalClose") || t.closest("#cysCancelBtn")) { cerrarModal(); return; }
        if (t.id === "cysModalOverlay") { cerrarModal(); return; }

        /* Exportar */
        if (t.closest("#cysExportTrigger")) {
          var box = $id("cysExport");
          if (box) box.classList.toggle("cys-export--open");
          cerrarSelect();
          return;
        }

        var itemExport = t.closest("#cysExportMenu li");
        if (itemExport) {
          cerrarExport();
          exportar(itemExport.dataset.export);
          return;
        }

        /* Select de estado: abrir / cerrar */
        if (t.closest("#cysEstadoTrigger")) {
          e.preventDefault();
          setSelectAbierto(!selectAbierto());
          cerrarExport();
          return;
        }

        /* Select de estado: elegir una opción */
        var item = t.closest("#cysEstadoMenu li");
        if (item) {
          var hidden = $id("fieldEstadoFiltro");
          var label = $id("cysEstadoLabel");
          var form = $id("cysFiltroForm");
          if (hidden) hidden.value = item.dataset.value;
          if (label) label.textContent = item.textContent.trim();
          cerrarSelect();
          if (form) form.submit();
          return;
        }

        /* Ordenar por columna */
        var th = t.closest("#tablaMarcas th.cys-sortable");
        if (th) { ordenarTabla(th); return; }

        /* Clic fuera: cerrar menús */
        if (!t.closest("#cysEstadoSelect")) cerrarSelect();
        if (!t.closest("#cysExport")) cerrarExport();
      }, true);

    /* ---------------- Change / Input / Submit / Keydown ---------------- */

    var debounceTimer = null;

    document.addEventListener("change", function (e) {
        var t = e.target;
        if (!t) return;

        if (t.name === "estado_radio") actualizarEstadoSeleccionado();

        if (t.id === "fieldDesde" || t.id === "fieldHasta") {
          validarRangoFechas(t);
          var form = $id("cysFiltroForm");
          if (form) form.submit();
        }
    });

    document.addEventListener("input", function (e) {
        var t = e.target;
        if (!t) return;

        /* Descripción: solo letras; sin espacio al inicio ni dobles */
        if (t.id === "fieldDescripcion") {
          var d = t.value.replace(REGEX_INVALIDOS, "");
          d = d.replace(/ {2,}/g, " ").replace(/^ /, "");
          if (d !== t.value) {
            t.value = d;
            mostrarErrorDescripcion("Solo letras, con un espacio entre palabras.");
          } else {
            mostrarErrorDescripcion("");
          }
          actualizarContador();
        }

        /* Nombre de marca: elimina todo lo que no sea letra o espacio,
        avisa si las palabras están pegadas (AguardienteLider)
        y avisa al instante si la marca ya existe */
        if (t.id === "fieldNombre") {
          var limpio = t.value.replace(REGEX_INVALIDOS, "");
          if (limpio !== t.value) {
            t.value = limpio;
            mostrarErrorNombre("Solo se permiten letras y espacios.");
          } else if (nombreSinCambio(limpio)) {
            mostrarErrorNombre("");
          } else if (nombrePegado(limpio)) {
            mostrarErrorNombre(MSG_PEGADO);
          } else if (validarDuplicado(limpio)) {
            mostrarErrorNombre("Esta marca ya existe. Usa otro nombre.");
          } else {
            mostrarErrorNombre("");
          }
        }

        if (t.id === "inputBuscar") {
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(function () {
              var form = $id("cysFiltroForm");
              if (form) form.submit();
            }, 400);
        }
    });

    document.addEventListener("submit", function (e) {
        var f = e.target;
        if (!f) return;

        if (f.id === "cysMarcaForm") {
          var okN = validarNombre();
          var okD = validarDescripcion();
          if (!okN || !okD) {
            e.preventDefault();
            var foco = $id(okN ? "fieldDescripcion" : "fieldNombre");
            if (foco) foco.focus();
            return;
          }
          actualizarEstadoSeleccionado();
          var g = $id("cysGuardarBtn");
          if (g) setTimeout(function () { g.disabled = true; }, 0);
          setTimeout(cerrarModal, 0);   // cierra la ventana al enviar
          return;
        }

        if (f.matches && f.matches(".cys-row-actions form")) {
          var b = f.querySelector("button");
          if (b) setTimeout(function () { b.disabled = true; }, 0);
        }
    });

    document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        cerrarModal();
        cerrarSelect();
        cerrarExport();
    });

    /* ---------------- Inicio ---------------- */

    function alListo() {
      var ov = $id("cysModalOverlay");
      if (ov && ov.parentElement !== document.body) document.body.appendChild(ov);

      var nombre = $id("fieldNombre");
      if (nombre) nombre.setAttribute("maxlength", "100");

      cargarExistentes();
      cerrarSelect();
      validarRangoFechas(null);
      actualizarEstadoSeleccionado();
      mejorarPaginacion();

      var buscar = $id("inputBuscar");
      if (buscar && buscar.value && new URLSearchParams(window.location.search).has("q")) {
        buscar.focus();
        var len = buscar.value.length;
        try { buscar.setSelectionRange(len, len); } catch (err) { /* noop */ }
      }
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", alListo);
    } else {
      alListo();
    }
})();
