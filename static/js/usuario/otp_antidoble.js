// ── Evita el doble envío de los formularios de recuperación por código (OTP) ──
(function () {
    ['secRecOtp', 'secOtpVerificar'].forEach(function (id) {
        var form = document.getElementById(id);
        if (!form) return;

        var enviando    = false;
        var btn         = form.querySelector('button[type="submit"]');
        var textoOrigen = btn ? btn.innerHTML : '';
        var textoEnvio  = id === 'secRecOtp' ? 'Enviando código...' : 'Verificando...';

        function restaurar() {
          enviando = false;
          if (!btn) return;
          btn.disabled  = false;
          btn.innerHTML = textoOrigen;
        }

        form.addEventListener('submit', function (e) {
            // Segundo clic mientras se envía: se ignora
            if (enviando) {
              e.preventDefault();
              return;
            }
            // Si el navegador detecta un campo inválido, no se bloquea nada
            if (!form.checkValidity()) return;

            enviando = true;

            // Se bloquea en el siguiente ciclo para no cancelar este envío
            setTimeout(function () {
                // Si otro script canceló el envío (validación propia), se libera el botón
                if (e.defaultPrevented) {
                  restaurar();
                  return;
                }
                if (!btn) return;
                btn.disabled  = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span> ' + textoEnvio;
              }, 0);
        });

        // Si el usuario vuelve con "Atrás" (página en caché), se reactiva el botón
        window.addEventListener('pageshow', function (ev) {
            if (ev.persisted) restaurar();
        });
    });
})();
