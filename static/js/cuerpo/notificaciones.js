/* ════════════════════════════════════════════════════════════════
SISTEMA UNIFICADO DE NOTIFICACIONES (TOASTS) — CYS Ltda
Usado por Proveedores, Compras y Devoluciones (mensajes Django + JS)
════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    const CONFIG_TIPO = {
      success: {
        clase: 'cys-toast--success',
        icono: 'bi-check-circle-fill',
        titulo: 'Operación exitosa',
        duracion: 7000,
      },
      error: {
        clase: 'cys-toast--error',
        icono: 'bi-x-circle-fill',
        titulo: 'Atención',
        duracion: 9000,
      },
      warning: {
        clase: 'cys-toast--warning',
        icono: 'bi-exclamation-triangle-fill',
        titulo: 'Advertencia',
        duracion: 8000,
      },
      info: {
        clase: 'cys-toast--info',
        icono: 'bi-info-circle-fill',
        titulo: 'Información',
        duracion: 7000,
      },
    };

    function normalizarTipo(tipo) {
      const t = String(tipo || 'info').toLowerCase();
      if (t.includes('success') || t === 'ok') return 'success';
      if (t.includes('error') || t.includes('danger')) return 'error';
      if (t.includes('warn')) return 'warning';
      return 'info';
    }

    // Quita emojis redundantes al inicio (ej. "✅ ", "⚠️ ") para no duplicar el ícono
    function limpiarMensaje(texto) {
      return String(texto || '')
      .replace(/^[\s]*(?:✅|⚠️|⚠|❌|ℹ️|ℹ|✔|✖|🔔|🎉)+[\s]*/u, '')
      .trim();
    }

    function obtenerContenedor() {
      let root = document.getElementById('cys-toast-root');
      if (!root) {
        root = document.createElement('div');
        root.id = 'cys-toast-root';
        root.setAttribute('aria-live', 'polite');
        root.setAttribute('aria-atomic', 'false');
        document.body.appendChild(root);
      }
      return root;
    }

    function cerrarToast(toast) {
      if (!toast || toast.dataset.closing === 'true') return;
      toast.dataset.closing = 'true';
      toast.classList.remove('is-visible');
      toast.classList.add('is-leaving');
      setTimeout(function () {
          if (toast.parentNode) toast.remove();
        }, 260);
    }

    function cysNotificar(mensaje, tipo, opciones) {
      const texto = limpiarMensaje(mensaje);
      if (!texto) return null;

      const opts = opciones || {};
      const clave = normalizarTipo(tipo);
      const cfg = CONFIG_TIPO[clave];
      const duracion = typeof opts.duracion === 'number' ? opts.duracion : cfg.duracion;
      const titulo = opts.titulo || cfg.titulo;

      const root = obtenerContenedor();

      // Limitar a 4 toasts visibles simultáneamente para mantener limpia la pantalla
      const existentes = root.querySelectorAll('.cys-toast:not(.is-leaving)');
      if (existentes.length >= 4) {
        cerrarToast(existentes[0]);
      }

      const toast = document.createElement('div');
      toast.className = 'cys-toast ' + cfg.clase;
      toast.setAttribute('role', clave === 'error' ? 'alert' : 'status');
      toast.style.setProperty('--cys-toast-duration', duracion + 'ms');

      const iconWrap = document.createElement('div');
      iconWrap.className = 'cys-toast__icon';
      const iconEl = document.createElement('i');
      iconEl.className = 'bi ' + cfg.icono;
      iconEl.setAttribute('aria-hidden', 'true');
      iconWrap.appendChild(iconEl);

      const body = document.createElement('div');
      body.className = 'cys-toast__body';
      const titleEl = document.createElement('div');
      titleEl.className = 'cys-toast__title';
      titleEl.textContent = titulo;
      const msgEl = document.createElement('div');
      msgEl.className = 'cys-toast__msg';
      msgEl.textContent = texto;
      body.append(titleEl, msgEl);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'cys-toast__close';
      closeBtn.setAttribute('aria-label', 'Cerrar notificación');
      const closeIcon = document.createElement('i');
      closeIcon.className = 'bi bi-x-lg';
      closeBtn.appendChild(closeIcon);
      closeBtn.addEventListener('click', function () {
          cerrarToast(toast);
      });

      toast.append(iconWrap, body, closeBtn);

      if (duracion > 0) {
        const progress = document.createElement('div');
        progress.className = 'cys-toast__progress';
        const bar = document.createElement('div');
        bar.className = 'cys-toast__progress-bar';
        progress.appendChild(bar);
        toast.appendChild(progress);

        // Pausa el cierre automático al pasar el cursor encima
        let restante = duracion;
        let inicio = Date.now();
        let timer = setTimeout(function () { cerrarToast(toast); }, restante);

        toast.addEventListener('mouseenter', function () {
            clearTimeout(timer);
            restante = Math.max(400, restante - (Date.now() - inicio));
        });

        toast.addEventListener('mouseleave', function () {
            if (toast.dataset.closing === 'true') return;
            inicio = Date.now();
            timer = setTimeout(function () { cerrarToast(toast); }, restante);
        });
      }

      root.appendChild(toast);
      requestAnimationFrame(function () {
          requestAnimationFrame(function () {
              toast.classList.add('is-visible');
          });
      });

      return toast;
    }

    const STORAGE_KEY = 'cys_pending_toast';

    function guardarToastParaRecarga(mensaje, tipo, opciones) {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
              mensaje: mensaje,
              tipo: tipo || 'info',
              opciones: opciones || {},
        }));
      } catch (e) {}
    }

    function consumirToastPendiente() {
      try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        sessionStorage.removeItem(STORAGE_KEY);
        const data = JSON.parse(raw);
        if (data && data.mensaje) {
          cysNotificar(data.mensaje, data.tipo, data.opciones);
        }
      } catch (e) {}
    }

    // Lee los mensajes renderizados por Django (partials/notificaciones_modulo.html)
    // y los muestra en el contenedor flotante unificado.
    function hidratarMensajesDjango(scope) {
      consumirToastPendiente();
      const raiz = scope && scope.querySelectorAll ? scope : document;
      const fuentes = raiz.querySelectorAll('[data-cys-messages]');
      fuentes.forEach(function (contenedor) {
          if (contenedor.dataset.hydrated === 'true') return;
          contenedor.dataset.hydrated = 'true';

          const items = contenedor.querySelectorAll('[data-cys-msg]');
          items.forEach(function (item, idx) {
              const texto = item.getAttribute('data-cys-msg') || item.textContent || '';
              const nivel = item.getAttribute('data-cys-level') || 'info';
              setTimeout(function () {
                  cysNotificar(texto, nivel);
                }, idx * 90);
          });

          contenedor.remove();
      });
    }

    window.cysNotificar = cysNotificar;
    window.cysNotificarAlRecargar = guardarToastParaRecarga;
    window.cysHidratarMensajes = hidratarMensajesDjango;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
          hidratarMensajesDjango(document);
      });
    } else {
      hidratarMensajesDjango(document);
    }

    if (!window._cysNotifHtmxBound) {
      window._cysNotifHtmxBound = true;
      document.addEventListener('htmx:afterSettle', function (evt) {
          hidratarMensajesDjango((evt && evt.target) || document);
      });
    }
})();
