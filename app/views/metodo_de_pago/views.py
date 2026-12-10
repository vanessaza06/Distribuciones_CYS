import base64
import io
import os
import re
import zipfile
from decimal import Decimal
from datetime import datetime
from functools import wraps
from io import BytesIO
from xml.sax.saxutils import escape as xml_escape

from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.contrib import messages
from django.db.models import Q
from django.utils import timezone
from django.utils.html import escape

from app.models import MetodoPago, Compra, Venta, Caja


def session_required(view_func):
    """Permite el acceso a usuarios autenticados por Django o por sesión personalizada."""
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated and not request.session.get('usuario_id'):
            return redirect('login')
        return view_func(request, *args, **kwargs)
    return wrapper


@session_required
def lista_metodos_pago(request):
    """
    Panel centralizado de Métodos de Pago integrando Ventas, Caja y Compras.
    Por defecto muestra los pagos y recaudos de Ventas organizados con base en lo que hay en Caja.
    """
    tab = request.GET.get('tab', 'ventas').strip()
    q = request.GET.get('q', '').strip()
    metodo = request.GET.get('metodo', '').strip().lower()
    caja_id = request.GET.get('caja_id', '').strip()
    fecha_inicio = request.GET.get('fecha_inicio', '').strip()
    fecha_fin = request.GET.get('fecha_fin', '').strip()

    # Identificar la caja del turno activo y el último turno registrado
    caja_ultima = Caja.objects.order_by('-codigo_caja').first()
    caja_abierta = caja_ultima if (caja_ultima and '[CERRADO]' not in (caja_ultima.observacion or '')) else None

    # Si no se pasó caja_id explícitamente ni rango de fechas, sincronizar con el turno activo (o último turno)
    # para que los datos en pantalla y la barra superior coincidan exactamente con la caja física en ambas pestañas.
    if not caja_id and not fecha_inicio and not fecha_fin:
        if caja_abierta:
            caja_id = str(caja_abierta.codigo_caja)
        elif caja_ultima:
            caja_id = str(caja_ultima.codigo_caja)

    # ═════════════════════════════════════════════════════════
    # 1. PESTAÑA PRINCIPAL: VENTAS Y CAJA (INGRESOS / COBROS)
    # ═════════════════════════════════════════════════════════
    ventas_qs = Venta.objects.select_related('caja', 'vendedor').prefetch_related(
        'detalles__producto', 'detalles__presentacion'
    ).order_by('-fecha')

    # Filtro por Turno de Caja específico (si es 'todos', no se filtra por caja)
    if caja_id and caja_id.isdigit():
        ventas_qs = ventas_qs.filter(caja_id=int(caja_id))

    # Filtro por rango de fechas
    if fecha_inicio:
        try:
            fi = datetime.strptime(fecha_inicio, '%Y-%m-%d')
            ventas_qs = ventas_qs.filter(fecha__date__gte=fi.date())
        except ValueError:
            pass

    if fecha_fin:
        try:
            ff = datetime.strptime(fecha_fin, '%Y-%m-%d')
            ventas_qs = ventas_qs.filter(fecha__date__lte=ff.date())
        except ValueError:
            pass

    # Filtro por método de pago o saldo pendiente
    if metodo == 'efectivo':
        ventas_qs = ventas_qs.filter(Q(pago_efectivo__gt=0) | Q(metodo_pago__icontains='efectivo'))
    elif metodo == 'nequi':
        ventas_qs = ventas_qs.filter(Q(pago_nequi__gt=0) | Q(metodo_pago__icontains='nequi'))
    elif metodo == 'daviplata':
        ventas_qs = ventas_qs.filter(Q(pago_daviplata__gt=0) | Q(metodo_pago__icontains='daviplata'))
    elif metodo == 'tarjeta':
        ventas_qs = ventas_qs.filter(Q(pago_tarjeta__gt=0) | Q(metodo_pago__icontains='tarjeta'))
    elif metodo == 'transferencia':
        ventas_qs = ventas_qs.filter(Q(pago_transferencia__gt=0) | Q(metodo_pago__icontains='transferencia'))
    elif metodo == 'pendiente':
        ventas_qs = ventas_qs.filter(saldo_pendiente__gt=0)

    # Buscador textual
    if q:
        if q.isdigit():
            ventas_qs = ventas_qs.filter(
                Q(codigo_venta=int(q)) |
                Q(caja_id=int(q)) |
                Q(cliente_nombre__icontains=q) |
                Q(observacion__icontains=q)
            )
        else:
            ventas_qs = ventas_qs.filter(
                Q(cliente_nombre__icontains=q) |
                Q(observacion__icontains=q) |
                Q(metodo_pago__icontains=q)
            )

    ventas_raw = list(ventas_qs)

    total_ventas_monto = Decimal('0')
    total_efectivo_ventas = Decimal('0')
    total_nequi_ventas = Decimal('0')
    total_daviplata_ventas = Decimal('0')
    total_tarjeta_ventas = Decimal('0')
    total_transferencia_ventas = Decimal('0')
    total_pendiente_ventas = Decimal('0')

    cant_efectivo = 0
    cant_nequi = 0
    cant_daviplata = 0
    cant_tarjeta = 0
    cant_transferencia = 0
    cant_pendiente = 0

    ventas_procesadas = []
    for v in ventas_raw:
        monto_total = Decimal(str(v.total_con_descuento if (v.total_con_descuento and v.total_con_descuento > 0) else (v.total_venta or 0)))
        pe = Decimal(str(v.pago_efectivo or 0))
        pt = Decimal(str(v.pago_tarjeta or 0))
        ptr = Decimal(str(v.pago_transferencia or 0))
        pn = Decimal(str(v.pago_nequi or 0))
        pd = Decimal(str(v.pago_daviplata or 0))
        sp = Decimal(str(v.saldo_pendiente or 0))

        # Si no se ingresaron desgloses explícitos, deducir con precisión según metodo_pago
        if pe == 0 and pt == 0 and ptr == 0 and pn == 0 and pd == 0:
            mp_str = (v.metodo_pago or '').lower()
            cobrado_v = max(Decimal('0'), monto_total - sp)
            if 'efectivo' in mp_str:
                pe = cobrado_v
            elif 'nequi' in mp_str:
                pn = cobrado_v
            elif 'daviplata' in mp_str:
                pd = cobrado_v
            elif 'tarjeta' in mp_str:
                pt = cobrado_v
            elif 'transferencia' in mp_str or 'banco' in mp_str:
                ptr = cobrado_v
            elif 'pendiente' in mp_str:
                pass  # Deuda pura, no entra a los recaudos cobrados
            else:
                pe = cobrado_v

        total_ventas_monto += monto_total
        total_efectivo_ventas += pe
        total_nequi_ventas += pn
        total_daviplata_ventas += pd
        total_tarjeta_ventas += pt
        total_transferencia_ventas += ptr
        total_pendiente_ventas += sp

        if pe > 0: cant_efectivo += 1
        if pn > 0: cant_nequi += 1
        if pd > 0: cant_daviplata += 1
        if pt > 0: cant_tarjeta += 1
        if ptr > 0: cant_transferencia += 1
        if sp > 0: cant_pendiente += 1

        desglose_badges = []
        if pe > 0:
            desglose_badges.append({'tipo': 'Efectivo', 'monto': pe, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-cash-stack'})
        if pn > 0:
            desglose_badges.append({'tipo': 'Nequi', 'monto': pn, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-phone'})
        if pd > 0:
            desglose_badges.append({'tipo': 'Daviplata', 'monto': pd, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-phone-fill'})
        if pt > 0:
            desglose_badges.append({'tipo': 'Tarjeta', 'monto': pt, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-credit-card'})
        if ptr > 0:
            desglose_badges.append({'tipo': 'Transferencia', 'monto': ptr, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-bank'})
        if sp > 0:
            desglose_badges.append({'tipo': 'Pendiente', 'monto': sp, 'color': '#dc2626', 'bg': 'rgba(220,38,38,0.12)', 'icon': 'bi-clock-history'})

        # Determinar estado de la caja asignada
        caja_info = None
        if v.caja:
            obs_caja = v.caja.observacion or ''
            es_cerrada = '[CERRADO]' in obs_caja
            caja_info = {
                'id': v.caja.codigo_caja,
                'es_cerrada': es_cerrada,
                'label': f"Turno #{v.caja.codigo_caja}",
                'estado': 'CERRADO' if es_cerrada else 'ACTIVO'
            }

        ventas_procesadas.append({
            'venta': v,
            'monto_total': monto_total,
            'total_cobrado': max(Decimal('0'), monto_total - sp),
            'saldo_pendiente': sp,
            'observacion': v.observacion,
            'pago_efectivo': pe,
            'pago_nequi': pn,
            'pago_daviplata': pd,
            'pago_tarjeta': pt,
            'pago_transferencia': ptr,
            'desglose_badges': desglose_badges,
            'caja_info': caja_info,
        })

    total_digital_ventas = total_nequi_ventas + total_daviplata_ventas + total_tarjeta_ventas + total_transferencia_ventas

    # Datos de la caja seleccionada (o activa) para cuadre exacto con Caja
    caja_seleccionada_obj = None
    if caja_id and caja_id.isdigit():
        caja_seleccionada_obj = Caja.objects.filter(pk=int(caja_id)).first()
    elif not caja_id and caja_abierta:
        caja_seleccionada_obj = caja_abierta

    monto_base_caja = Decimal(str(caja_seleccionada_obj.monto_base or 0)) if caja_seleccionada_obj else Decimal('0')
    total_retirado_caja = Decimal(str(caja_seleccionada_obj.total_retirado or 0)) if caja_seleccionada_obj else Decimal('0')
    total_fisico_en_caja = max(Decimal('0'), monto_base_caja + total_efectivo_ventas - total_retirado_caja)

    # Lista de turnos/cajas disponibles para el filtro
    cajas_disponibles = []
    cajas_disponibles.append({
        'id': 'todos',
        'label': 'Todos los turnos (Consolidado histórico)',
        'es_cerrado': False,
        'es_activa': False,
    })
    for c_obj in Caja.objects.all().order_by('-codigo_caja')[:50]:
        es_c = '[CERRADO]' in (c_obj.observacion or '')
        es_act = (caja_abierta and c_obj.codigo_caja == caja_abierta.codigo_caja)
        estado_txt = 'Activo' if es_act else ('Cerrado' if es_c else 'Finalizado')
        cajas_disponibles.append({
            'id': str(c_obj.codigo_caja),
            'label': f"Turno #{c_obj.codigo_caja} ({estado_txt} - {c_obj.fecha_hora.strftime('%d/%m/%Y %I:%M %p')})",
            'es_cerrado': es_c,
            'es_activa': es_act,
        })

    # ═════════════════════════════════════════════════════════
    # 2. PESTAÑA SECUNDARIA: PAGOS A PROVEEDORES / COMPRAS
    # ═════════════════════════════════════════════════════════
    pagos_compras_qs = MetodoPago.objects.select_related('compra', 'compra__proveedor').order_by('-fecha')

    if fecha_inicio:
        try:
            fi = datetime.strptime(fecha_inicio, '%Y-%m-%d')
            pagos_compras_qs = pagos_compras_qs.filter(fecha__date__gte=fi.date())
        except ValueError:
            pass

    if fecha_fin:
        try:
            ff = datetime.strptime(fecha_fin, '%Y-%m-%d')
            pagos_compras_qs = pagos_compras_qs.filter(fecha__date__lte=ff.date())
        except ValueError:
            pass

    if q:
        if q.isdigit():
            pagos_compras_qs = pagos_compras_qs.filter(
                Q(codigo_metodo=int(q)) |
                Q(compra__codigo_compra=int(q)) |
                Q(referencia__icontains=q)
            )
        else:
            pagos_compras_qs = pagos_compras_qs.filter(
                Q(referencia__icontains=q) |
                Q(observacion__icontains=q) |
                Q(compra__proveedor__nombre_empresa__icontains=q)
            )

    pagos_compras_list = list(pagos_compras_qs)
    total_recaudado_compras = sum((p.valor or Decimal('0.00')) for p in pagos_compras_list)
    total_efectivo_compras = sum((p.efectivo or Decimal('0.00')) for p in pagos_compras_list)
    total_transaccion_compras = sum((p.transaccion or Decimal('0.00')) for p in pagos_compras_list)
    total_registros_compras = len(pagos_compras_list)

    compras_disponibles = Compra.objects.filter(estado__in=['pendiente', 'confirmada', 'recibida']).order_by('-fecha')[:30]

    total_cobrado_dia = total_efectivo_ventas + total_digital_ventas
    total_pendiente_dia = total_pendiente_ventas
    badge_ventas = Venta.objects.count()
    badge_compras = MetodoPago.objects.count()
    context = {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
            {'nombre': 'Métodos de pago', 'url': reverse('lista_metodos_pago')},
        ],
        'tab': tab,
        'badge_ventas': badge_ventas,
        'badge_compras': badge_compras,
        # Estado de caja sincronizado
        'caja_abierta': caja_abierta,
        'caja_seleccionada': caja_seleccionada_obj,
        'monto_base_caja': monto_base_caja,
        'total_retirado_caja': total_retirado_caja,
        'total_fisico_en_caja': total_fisico_en_caja,
        'total_cobrado_dia': total_cobrado_dia,
        'total_pendiente_dia': total_pendiente_dia,
        # Ventas & Caja
        'ventas': ventas_procesadas,
        'total_ventas_monto': total_ventas_monto,
        'total_efectivo_ventas': total_efectivo_ventas,
        'total_digital_ventas': total_digital_ventas,
        'total_nequi_ventas': total_nequi_ventas,
        'total_daviplata_ventas': total_daviplata_ventas,
        'total_tarjeta_ventas': total_tarjeta_ventas,
        'total_transferencia_ventas': total_transferencia_ventas,
        'total_pendiente_ventas': total_pendiente_ventas,
        'ventas_count': len(ventas_procesadas),
        'cant_efectivo': cant_efectivo,
        'cant_nequi': cant_nequi,
        'cant_daviplata': cant_daviplata,
        'cant_tarjeta': cant_tarjeta,
        'cant_transferencia': cant_transferencia,
        'cant_pendiente': cant_pendiente,
        'cajas_disponibles': cajas_disponibles,
        'selected_caja': caja_id,
        'selected_metodo': metodo,
        # Compras
        'pagos_compras': pagos_compras_list,
        'total_recaudado_compras': total_recaudado_compras,
        'total_efectivo_compras': total_efectivo_compras,
        'total_transaccion_compras': total_transaccion_compras,
        'total_registros_compras': total_registros_compras,
        'compras_disponibles': compras_disponibles,
        # Filtros comunes
        'q': q,
        'fecha_inicio': fecha_inicio,
        'fecha_fin': fecha_fin,
    }
    return render(request, 'metodo_de_pago/lista.html', context)


@session_required
def crear_metodo_pago(request):
    """Crea un nuevo registro en la tabla metodo_pago (compras/proveedores)."""
    if request.method == 'POST':
        monto_raw = request.POST.get('valor', '0').replace(',', '.').strip()
        referencia = request.POST.get('referencia', '').strip()
        tipo_pago = request.POST.get('tipo_pago', 'efectivo').strip()
        compra_id = request.POST.get('compra_id', '').strip()
        observacion = request.POST.get('observacion', '').strip()

        try:
            monto = Decimal(monto_raw)
            if monto <= Decimal('0.00'):
                messages.error(request, '⚠️ El valor del pago debe ser mayor a 0.')
                return redirect('/metodos-pago/?tab=compras')
        except Exception:
            messages.error(request, '⚠️ Formato de monto inválido.')
            return redirect('/metodos-pago/?tab=compras')

        compra_obj = None
        if compra_id and compra_id.isdigit():
            compra_obj = Compra.objects.filter(pk=int(compra_id)).first()

        efectivo_val = monto if tipo_pago == 'efectivo' else Decimal('0.00')
        transaccion_val = monto if tipo_pago == 'transaccion' else Decimal('0.00')

        pago = MetodoPago.objects.create(
            fecha=timezone.now(),
            valor=monto,
            referencia=referencia or f"Pago Manual #{timezone.now().strftime('%Y%m%d%H%M')}",
            efectivo=efectivo_val,
            transaccion=transaccion_val,
            observacion=observacion,
            compra=compra_obj,
        )

        if compra_obj:
            compra_obj.saldo = max(Decimal('0.00'), (compra_obj.saldo or Decimal('0.00')) - monto)
            compra_obj.save(update_fields=['saldo'])

        messages.success(request, f'✅ Registro de Pago #{pago.codigo_metodo} por ${monto:,.0f} guardado con éxito.')
        return redirect('/metodos-pago/?tab=compras')

    return redirect('/metodos-pago/?tab=compras')


@session_required
def eliminar_metodo_pago(request, pk):
    """Elimina un registro de método de pago de compras."""
    pago = get_object_or_404(MetodoPago, pk=pk)
    if request.method == 'POST':
        codigo = pago.codigo_metodo
        monto = pago.valor
        pago.delete()
        messages.success(request, f'🗑️ Registro de Pago #{codigo} (${monto:,.0f}) eliminado.')
    return redirect('/metodos-pago/?tab=compras')


@session_required
def editar_metodo_pago(request, pk):
    """Edita un registro existente en la tabla metodo_pago."""
    pago = get_object_or_404(MetodoPago, pk=pk)
    if request.method == 'POST':
        monto_raw = request.POST.get('valor', '0').replace(',', '.').strip()
        referencia = request.POST.get('referencia', '').strip()
        tipo_pago = request.POST.get('tipo_pago', 'efectivo').strip()
        observacion = request.POST.get('observacion', '').strip()

        try:
            monto = Decimal(monto_raw)
            if monto <= Decimal('0.00'):
                messages.error(request, '⚠️ El valor del pago debe ser mayor a 0.')
                return redirect('/metodos-pago/?tab=compras')
        except Exception:
            messages.error(request, '⚠️ Formato de monto inválido.')
            return redirect('/metodos-pago/?tab=compras')

        pago.valor = monto
        pago.referencia = referencia
        pago.observacion = observacion
        if tipo_pago == 'efectivo':
            pago.efectivo = monto
            pago.transaccion = Decimal('0.00')
        else:
            pago.efectivo = Decimal('0.00')
            pago.transaccion = monto

        pago.save()
        messages.success(request, f'✏️ Registro de Pago #{pago.codigo_metodo} actualizado con éxito.')
        return redirect('/metodos-pago/?tab=compras')

    return redirect('/metodos-pago/?tab=compras')


# ═══════════════════════════════════════════════════════════════════════════
# EXPORTACIÓN CORPORATIVA — MÉTODOS DE PAGO (EXCEL / PDF / WORD / IMPRIMIR)
# Mismo diseño corporativo CYS Ltda que el Reporte de Productos
# ═══════════════════════════════════════════════════════════════════════════

MP_NAVY = "061B3A"
MP_GOLD = "E8A317"
MP_ZEBRA = "EDF0F5"
MP_BORDE = "AEB9CC"
MP_ROJO = "9B1C1C"
MP_FUENTE = "Calibri"
MP_LOGO_ARCHIVO = "logo.20.png"
_MP_LOGO_CACHE = {}


def _fmt_cop(valor):
    try:
        n = Decimal(str(valor or 0))
    except Exception:
        n = Decimal("0")
    return "$" + f"{n:,.0f}".replace(",", ".")


def _fmt_fecha_mp(dt):
    if not dt:
        return "—"
    try:
        if timezone.is_aware(dt):
            dt = timezone.localtime(dt)
    except Exception:
        pass
    return dt.strftime("%d/%m/%Y %I:%M %p")


def _reportlab_soporta_esquinas_redondeadas():
    try:
        import reportlab
        partes = tuple(int(x) for x in re.findall(r"\d+", reportlab.Version)[:2])
        return partes >= (3, 5)
    except Exception:
        return False


def _ruta_logo_mp():
    if "ruta" in _MP_LOGO_CACHE:
        return _MP_LOGO_CACHE["ruta"]

    from django.contrib.staticfiles import finders

    ruta = None
    for candidato in (
        MP_LOGO_ARCHIVO,
        f"img/{MP_LOGO_ARCHIVO}",
        f"images/{MP_LOGO_ARCHIVO}",
        f"imagenes/{MP_LOGO_ARCHIVO}",
        f"img/logo/{MP_LOGO_ARCHIVO}",
    ):
        try:
            ruta = finders.find(candidato)
        except Exception:
            ruta = None
        if ruta:
            break

    if not ruta:
        base = getattr(settings, "BASE_DIR", ".")
        carpetas = [str(d) for d in getattr(settings, "STATICFILES_DIRS", [])]
        carpetas += [os.path.join(str(base), "static"), os.path.join(str(base), "app", "static")]
        for carpeta in carpetas:
            if not os.path.isdir(carpeta):
                continue
            for raiz, _dirs, archivos in os.walk(carpeta):
                if MP_LOGO_ARCHIVO in archivos:
                    ruta = os.path.join(raiz, MP_LOGO_ARCHIVO)
                    break
            if ruta:
                break

    _MP_LOGO_CACHE["ruta"] = ruta
    return ruta


def _logo_png_mp(px=300):
    """Logo redondo redimensionado con fondo transparente (bytes PNG o None)."""
    clave = ("png", px)
    if clave in _MP_LOGO_CACHE:
        return _MP_LOGO_CACHE[clave]

    datos = None
    ruta = _ruta_logo_mp()
    if ruta:
        try:
            from PIL import Image, ImageDraw
            img = Image.open(ruta).convert("RGBA")
            mascara = Image.new("L", img.size, 0)
            ImageDraw.Draw(mascara).ellipse((0, 0, img.size[0] - 1, img.size[1] - 1), fill=255)
            img.putalpha(mascara)
            img = img.resize((px, px), Image.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            datos = buf.getvalue()
        except Exception:
            datos = None

    _MP_LOGO_CACHE[clave] = datos
    return datos


def _barra_dorada_mp(ancho, alto):
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return None
    img = Image.new("RGBA", (ancho, alto), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    r = alto // 2
    draw.rounded_rectangle((0, 0, ancho - 1, alto - 1), radius=r, fill="#" + MP_GOLD)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def _filtrar_datos_export_mp(request):
    """
    Construye exactamente las mismas filas y resumen que se muestran en pantalla
    para la pestaña activa ('ventas' o 'compras'), respetando todos los filtros.
    """
    tab = request.GET.get("tab", "ventas").strip().lower()
    q = request.GET.get("q", "").strip()
    metodo = request.GET.get("metodo", "").strip().lower()
    caja_id = request.GET.get("caja_id", "").strip()
    fecha_inicio = request.GET.get("fecha_inicio", "").strip()
    fecha_fin = request.GET.get("fecha_fin", "").strip()

    if tab == "compras":
        pagos_qs = MetodoPago.objects.select_related("compra", "compra__proveedor").order_by("-fecha")

        if fecha_inicio:
            try:
                fi = datetime.strptime(fecha_inicio, "%Y-%m-%d")
                pagos_qs = pagos_qs.filter(fecha__date__gte=fi.date())
            except ValueError:
                pass

        if fecha_fin:
            try:
                ff = datetime.strptime(fecha_fin, "%Y-%m-%d")
                pagos_qs = pagos_qs.filter(fecha__date__lte=ff.date())
            except ValueError:
                pass

        if q:
            if q.isdigit():
                pagos_qs = pagos_qs.filter(
                    Q(codigo_metodo=int(q))
                    | Q(compra__codigo_compra=int(q))
                    | Q(referencia__icontains=q)
                )
            else:
                pagos_qs = pagos_qs.filter(
                    Q(referencia__icontains=q)
                    | Q(observacion__icontains=q)
                    | Q(compra__proveedor__nombre_empresa__icontains=q)
                )

        pagos = list(pagos_qs)
        total_valor = Decimal("0")
        total_ef = Decimal("0")
        total_tr = Decimal("0")
        filas = []
        for p in pagos:
            val = Decimal(str(p.valor or 0))
            ef = Decimal(str(p.efectivo or 0))
            tr = Decimal(str(p.transaccion or 0))
            total_valor += val
            total_ef += ef
            total_tr += tr

            if p.compra:
                prov = getattr(p.compra, "proveedor", None)
                prov_nom = getattr(prov, "nombre_empresa", "") if prov else ""
                compra_txt = f"Compra #{p.compra.codigo_compra}" + (f" · {prov_nom}" if prov_nom else "")
            else:
                compra_txt = "Pago independiente"

            if ef > 0 and tr > 0:
                metodo_txt = f"Efectivo ({_fmt_cop(ef)}) / Transf. ({_fmt_cop(tr)})"
            elif ef > 0:
                metodo_txt = "Efectivo"
            else:
                metodo_txt = "Transferencia"

            filas.append({
                "celdas": [
                    f"#{p.codigo_metodo}",
                    _fmt_fecha_mp(p.fecha),
                    p.referencia or "—",
                    compra_txt,
                    metodo_txt,
                    _fmt_cop(val),
                ],
                "estado_ok": True,
                "col_estado": 4,
                "col_bold": 2,
                "cols_izq": (2, 3),
                "col_num": 5,
            })

        resumen = (
            f"Total: {len(filas)} pagos   ·   "
            f"Efectivo: {_fmt_cop(total_ef)}   ·   "
            f"Transferencia: {_fmt_cop(total_tr)}   ·   "
            f"Total pagado: {_fmt_cop(total_valor)}"
        )
        return {
            "tab": "compras",
            "titulo": "Reporte de Pagos a Proveedores",
            "hoja": "Pagos a Proveedores",
            "prefijo": "pagos_proveedores",
            "encabezados": ["# Pago", "Fecha", "Referencia", "Compra", "Método", "Valor"],
            "anchos_xl": [12, 22, 30, 34, 22, 18],
            "anchos_pdf": [62, 125, 165, 195, 125, 108],
            "anchos_word": [1100, 2100, 2900, 3400, 2200, 1900],
            "filas": filas,
            "resumen": resumen,
            "vacio": "No hay pagos a proveedores para mostrar con los filtros seleccionados.",
        }

    # Pestaña por defecto: Ventas y Caja
    caja_ultima = Caja.objects.order_by("-codigo_caja").first()
    caja_abierta = caja_ultima if (caja_ultima and "[CERRADO]" not in (caja_ultima.observacion or "")) else None

    if not caja_id and not fecha_inicio and not fecha_fin:
        if caja_abierta:
            caja_id = str(caja_abierta.codigo_caja)
        elif caja_ultima:
            caja_id = str(caja_ultima.codigo_caja)

    ventas_qs = Venta.objects.select_related("caja", "vendedor").order_by("-fecha")

    if caja_id and caja_id.isdigit():
        ventas_qs = ventas_qs.filter(caja_id=int(caja_id))

    if fecha_inicio:
        try:
            fi = datetime.strptime(fecha_inicio, "%Y-%m-%d")
            ventas_qs = ventas_qs.filter(fecha__date__gte=fi.date())
        except ValueError:
            pass

    if fecha_fin:
        try:
            ff = datetime.strptime(fecha_fin, "%Y-%m-%d")
            ventas_qs = ventas_qs.filter(fecha__date__lte=ff.date())
        except ValueError:
            pass

    if metodo == "efectivo":
        ventas_qs = ventas_qs.filter(Q(pago_efectivo__gt=0) | Q(metodo_pago__icontains="efectivo"))
    elif metodo == "nequi":
        ventas_qs = ventas_qs.filter(Q(pago_nequi__gt=0) | Q(metodo_pago__icontains="nequi"))
    elif metodo == "daviplata":
        ventas_qs = ventas_qs.filter(Q(pago_daviplata__gt=0) | Q(metodo_pago__icontains="daviplata"))
    elif metodo == "tarjeta":
        ventas_qs = ventas_qs.filter(Q(pago_tarjeta__gt=0) | Q(metodo_pago__icontains="tarjeta"))
    elif metodo == "transferencia":
        ventas_qs = ventas_qs.filter(Q(pago_transferencia__gt=0) | Q(metodo_pago__icontains="transferencia"))
    elif metodo == "pendiente":
        ventas_qs = ventas_qs.filter(saldo_pendiente__gt=0)

    if q:
        if q.isdigit():
            ventas_qs = ventas_qs.filter(
                Q(codigo_venta=int(q))
                | Q(caja_id=int(q))
                | Q(cliente_nombre__icontains=q)
                | Q(observacion__icontains=q)
            )
        else:
            ventas_qs = ventas_qs.filter(
                Q(cliente_nombre__icontains=q)
                | Q(observacion__icontains=q)
                | Q(metodo_pago__icontains=q)
            )

    total_ventas = Decimal("0")
    total_recaudado = Decimal("0")
    total_pendiente = Decimal("0")
    filas = []

    for v in ventas_qs:
        monto_total = Decimal(
            str(v.total_con_descuento if (v.total_con_descuento and v.total_con_descuento > 0) else (v.total_venta or 0))
        )
        pe = Decimal(str(v.pago_efectivo or 0))
        pt = Decimal(str(v.pago_tarjeta or 0))
        ptr = Decimal(str(v.pago_transferencia or 0))
        pn = Decimal(str(v.pago_nequi or 0))
        pd = Decimal(str(v.pago_daviplata or 0))
        sp = Decimal(str(v.saldo_pendiente or 0))

        if pe == 0 and pt == 0 and ptr == 0 and pn == 0 and pd == 0:
            mp_str = (v.metodo_pago or "").lower()
            cobrado_v = max(Decimal("0"), monto_total - sp)
            if "efectivo" in mp_str:
                pe = cobrado_v
            elif "nequi" in mp_str:
                pn = cobrado_v
            elif "daviplata" in mp_str:
                pd = cobrado_v
            elif "tarjeta" in mp_str:
                pt = cobrado_v
            elif "transferencia" in mp_str or "banco" in mp_str:
                ptr = cobrado_v
            elif "pendiente" in mp_str:
                pass
            else:
                pe = cobrado_v

        partes_mp = []
        pares = [
            ("Efectivo", pe),
            ("Nequi", pn),
            ("Daviplata", pd),
            ("Tarjeta", pt),
            ("Transferencia", ptr),
            ("Pendiente", sp),
        ]
        activos = [(nom, val) for nom, val in pares if val > 0]
        if len(activos) > 1:
            partes_mp = [f"{nom}: {_fmt_cop(val)}" for nom, val in activos]
        elif len(activos) == 1:
            partes_mp = [activos[0][0]]
        else:
            partes_mp = [(v.metodo_pago or "Efectivo").capitalize()]

        metodo_txt = " · ".join(partes_mp)
        turno_txt = f"Turno #{v.caja.codigo_caja}" if v.caja else "—"
        estado_ok = sp <= 0
        estado_txt = "Pagado" if estado_ok else f"Debe {_fmt_cop(sp)}"

        total_ventas += monto_total
        total_recaudado += max(Decimal("0"), monto_total - sp)
        total_pendiente += sp

        filas.append({
            "celdas": [
                f"#{v.codigo_venta}",
                _fmt_fecha_mp(v.fecha),
                v.cliente_nombre or "Consumidor final",
                turno_txt,
                metodo_txt,
                estado_txt,
                _fmt_cop(monto_total),
            ],
            "estado_ok": estado_ok,
            "col_estado": 5,
            "col_bold": 2,
            "cols_izq": (2, 4),
            "col_num": 6,
        })

    resumen = (
        f"Total: {len(filas)} registros   ·   "
        f"Recaudado: {_fmt_cop(total_recaudado)}   ·   "
        f"Pendiente: {_fmt_cop(total_pendiente)}   ·   "
        f"Total ventas: {_fmt_cop(total_ventas)}"
    )
    return {
        "tab": "ventas",
        "titulo": "Reporte de Métodos de Pago",
        "hoja": "Métodos de Pago",
        "prefijo": "metodos_pago",
        "encabezados": ["# Venta", "Fecha", "Cliente", "Turno", "Método de Pago", "Estado", "Total"],
        "anchos_xl": [12, 22, 28, 14, 34, 18, 16],
        "anchos_pdf": [55, 115, 145, 72, 185, 108, 100],
        "anchos_word": [1000, 1950, 2500, 1300, 3250, 1950, 1650],
        "filas": filas,
        "resumen": resumen,
        "vacio": "No hay registros de pago para mostrar con los filtros seleccionados.",
    }


def _nombre_archivo_mp(prefijo, extension):
    return f"{prefijo}_{timezone.localtime():%Y%m%d_%H%M}.{extension}"


# ---------- EXCEL ----------
def _render_excel_corporativo(datos):
    from openpyxl import Workbook
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
    from openpyxl.drawing.xdr import XDRPositiveSize2D
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.utils.units import pixels_to_EMU
    from openpyxl.worksheet.properties import PageSetupProperties

    encabezados = datos["encabezados"]
    filas = datos["filas"]
    anchos = datos["anchos_xl"]
    n = len(encabezados)
    ultima = get_column_letter(n)

    def _xl_fill(hex_color):
        return PatternFill("solid", start_color=hex_color, end_color=hex_color)

    def _poner_imagen(ws, datos_png, col, fila, ancho, alto, off_x=0, off_y=0):
        img = XLImage(io.BytesIO(datos_png))
        img.width, img.height = ancho, alto
        marcador = AnchorMarker(
            col=col,
            row=fila,
            colOff=pixels_to_EMU(off_x),
            rowOff=pixels_to_EMU(off_y),
        )
        img.anchor = OneCellAnchor(
            _from=marcador,
            ext=XDRPositiveSize2D(pixels_to_EMU(ancho), pixels_to_EMU(alto)),
        )
        ws.add_image(img)

    wb = Workbook()
    ws = wb.active
    ws.title = datos["hoja"]
    ws.sheet_properties.tabColor = MP_NAVY
    ws.sheet_view.showGridLines = False

    for idx, ancho in enumerate(anchos, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = ancho

    # Banner corporativo (logo circular | divisor dorado | título | lema | barrita dorada)
    for r, h in {1: 30, 2: 34, 3: 30}.items():
        ws.row_dimensions[r].height = h

    logo = _logo_png_mp(300)
    if logo:
        tam = 112
        ancho_ab = int((anchos[0] + anchos[1]) * 7 + 10)
        _poner_imagen(ws, logo, 0, 0, tam, tam, off_x=max((ancho_ab - tam) // 2, 0), off_y=6)
    else:
        ws.merge_cells("A1:B3")
        ws["A1"] = "CYS LTDA"
        ws["A1"].font = Font(name=MP_FUENTE, size=30, bold=True, color=MP_NAVY)
        ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    lado_oro = Side(style="medium", color=MP_GOLD)
    for r in (1, 2, 3):
        ws.cell(r, 3).border = Border(left=lado_oro)

    ws.merge_cells(f"C1:{ultima}2")
    ws["C1"] = datos["titulo"]
    ws["C1"].font = Font(name=MP_FUENTE, size=28, bold=True, color=MP_NAVY)
    ws["C1"].alignment = Alignment(horizontal="left", vertical="center", indent=2)

    ws.merge_cells(f"C3:{ultima}3")
    ws["C3"] = "Calidad que llega más lejos"
    ws["C3"].font = Font(name=MP_FUENTE, size=15, italic=True, color=MP_NAVY)
    ws["C3"].alignment = Alignment(horizontal="left", vertical="top", indent=2)

    ws.row_dimensions[4].height = 10
    barra = _barra_dorada_mp(140, 5)
    if barra:
        _poner_imagen(ws, barra, 2, 3, 140, 5, off_x=22, off_y=2)
    ws.row_dimensions[5].height = 16

    # Encabezado de tabla
    fila_enc = 6
    ws.row_dimensions[fila_enc].height = 34
    sep_header = Side(style="thin", color="3B4F6B")
    borde_navy = Side(style="thin", color=MP_NAVY)
    for i, texto in enumerate(encabezados, start=1):
        c = ws.cell(fila_enc, i, texto)
        c.font = Font(name=MP_FUENTE, size=14, bold=True, color="FFFFFF")
        c.fill = _xl_fill(MP_NAVY)
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = Border(
            left=sep_header if i > 1 else borde_navy,
            right=borde_navy if i == n else None,
            top=borde_navy,
        )

    # Filas de datos
    vertical = Side(style="thin", color=MP_BORDE)
    if filas:
        for k, item in enumerate(filas):
            r = fila_enc + 1 + k
            ws.row_dimensions[r].height = 26
            bg = "FFFFFF" if k % 2 == 0 else MP_ZEBRA
            ultima_fila = (k == len(filas) - 1)
            col_estado = item["col_estado"]
            col_bold = item["col_bold"]
            cols_izq = item["cols_izq"]
            col_num = item["col_num"]
            cols_num = item.get("cols_num", (col_num,))

            for idx_c, valor in enumerate(item["celdas"]):
                col_xl = idx_c + 1
                texto_celda = ("●  " + valor) if idx_c == col_estado else valor
                c = ws.cell(r, col_xl, texto_celda)
                c.fill = _xl_fill(bg)
                c.border = Border(
                    left=borde_navy if col_xl == 1 else vertical,
                    right=borde_navy if col_xl == n else None,
                    bottom=borde_navy if ultima_fila else None,
                )
                if idx_c == col_estado:
                    c.font = Font(
                        name=MP_FUENTE,
                        size=12,
                        bold=True,
                        color=MP_NAVY if item["estado_ok"] else MP_ROJO,
                    )
                elif idx_c in (col_bold, col_num):
                    c.font = Font(name=MP_FUENTE, size=12, bold=True, color=MP_NAVY)
                else:
                    c.font = Font(name=MP_FUENTE, size=12, color="1F2937")

                if idx_c in cols_izq:
                    horiz = "left"
                elif idx_c in cols_num:
                    horiz = "right"
                else:
                    horiz = "center"
                c.alignment = Alignment(
                    horizontal=horiz,
                    vertical="center",
                    indent=1 if horiz == "left" else 0,
                    wrap_text=True,
                )
    else:
        r_vacio = fila_enc + 1
        ws.row_dimensions[r_vacio].height = 28
        ws.merge_cells(start_row=r_vacio, start_column=1, end_row=r_vacio, end_column=n)
        c = ws.cell(r_vacio, 1, datos["vacio"])
        c.font = Font(name=MP_FUENTE, size=12, italic=True, color="6B7280")
        c.alignment = Alignment(horizontal="center", vertical="center")
        for col_xl in range(1, n + 1):
            ws.cell(r_vacio, col_xl).border = Border(
                left=borde_navy if col_xl == 1 else None,
                right=borde_navy if col_xl == n else None,
                bottom=borde_navy,
            )

    # Pie y resumen
    r_pie = fila_enc + max(len(filas), 1) + 1
    ws.row_dimensions[r_pie].height = 10
    textos_pie = [
        datos["resumen"],
        f"Generado el {timezone.localtime():%d/%m/%Y %H:%M}",
    ]
    for j, texto in enumerate(textos_pie, start=1):
        rr = r_pie + j
        ws.row_dimensions[rr].height = 22
        ws.merge_cells(start_row=rr, start_column=1, end_row=rr, end_column=n)
        p = ws.cell(rr, 1, texto)
        p.font = Font(
            name=MP_FUENTE,
            size=11 if j == 1 else 10,
            bold=(j == 1),
            color=MP_NAVY if j == 1 else "6B7280",
        )
        p.alignment = Alignment(horizontal="left", vertical="center", indent=1)

    if filas:
        ws.auto_filter.ref = f"A{fila_enc}:{ultima}{fila_enc + len(filas)}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.print_title_rows = f"{fila_enc}:{fila_enc}"
    ws.print_options.horizontalCentered = True

    buffer = BytesIO()
    wb.save(buffer)
    response = HttpResponse(
        buffer.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = f'attachment; filename="{_nombre_archivo_mp(datos["prefijo"], "xlsx")}"'
    return response


@session_required
def exportar_metodos_pago_excel(request):
    return _render_excel_corporativo(_filtrar_datos_export_mp(request))


# ---------- PDF ----------
def _render_pdf_corporativo(datos):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_RIGHT
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.utils import ImageReader
    from reportlab.platypus import Flowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    class _BannerMPPDF(Flowable):
        """Banner: logo circular | divisor dorado | título | lema | barrita dorada."""

        def __init__(self, ancho, titulo, logo_bytes=None):
            super().__init__()
            self.width = ancho
            self.height = 96
            self.titulo = titulo
            self.logo_bytes = logo_bytes

        def wrap(self, aw, ah):
            return self.width, self.height

        def draw(self):
            c = self.canv
            navy = colors.HexColor("#" + MP_NAVY)
            oro = colors.HexColor("#" + MP_GOLD)

            diam = 84
            x_logo, y_logo = 14, (self.height - diam) / 2
            if self.logo_bytes:
                c.drawImage(
                    ImageReader(io.BytesIO(self.logo_bytes)),
                    x_logo,
                    y_logo,
                    width=diam,
                    height=diam,
                    mask="auto",
                )
            else:
                c.setFillColor(navy)
                c.circle(x_logo + diam / 2, y_logo + diam / 2, diam / 2, stroke=0, fill=1)
                c.setFillColor(colors.white)
                c.setFont("Helvetica-Bold", 20)
                c.drawCentredString(x_logo + diam / 2, y_logo + diam / 2 - 6, "CYS")

            x_div = x_logo + diam + 26
            c.setStrokeColor(oro)
            c.setLineWidth(2.5)
            c.line(x_div, 8, x_div, self.height - 8)

            x_txt = x_div + 26
            c.setFillColor(navy)
            tam_titulo = 30 if len(self.titulo) > 26 else 34
            c.setFont("Helvetica-Bold", tam_titulo)
            c.drawString(x_txt, self.height - 46, self.titulo)

            c.setFont("Helvetica-Oblique", 15)
            c.drawString(x_txt, self.height - 70, "Calidad que llega más lejos")

            c.setFillColor(oro)
            c.roundRect(x_txt, 8, 72, 4.5, 2, stroke=0, fill=1)

    encabezados = datos["encabezados"]
    filas = datos["filas"]

    c_navy = colors.HexColor("#" + MP_NAVY)
    c_zebra = colors.HexColor("#" + MP_ZEBRA)
    c_borde = colors.HexColor("#" + MP_BORDE)
    c_rojo = "#" + MP_ROJO
    c_texto = colors.HexColor("#1F2937")

    pagina = landscape(A4)
    margen = 30
    ancho_util = pagina[0] - 2 * margen

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=pagina,
        leftMargin=margen,
        rightMargin=margen,
        topMargin=22,
        bottomMargin=40,
        title=f"{datos['titulo']} — CYS Ltda",
    )

    estilos = getSampleStyleSheet()
    st_base = ParagraphStyle(
        "mp_base", parent=estilos["BodyText"], fontName="Helvetica",
        fontSize=9.5, leading=12, textColor=c_texto,
    )
    st_bold = ParagraphStyle(
        "mp_bold", parent=st_base, fontName="Helvetica-Bold",
        textColor=c_navy, leftIndent=6,
    )
    st_izq = ParagraphStyle("mp_izq", parent=st_base, leftIndent=6)
    st_centro = ParagraphStyle("mp_centro", parent=st_base, alignment=TA_CENTER)
    st_der = ParagraphStyle(
        "mp_der", parent=st_base, alignment=TA_RIGHT,
        fontName="Helvetica-Bold", textColor=c_navy, rightIndent=6,
    )
    st_der_norm = ParagraphStyle(
        "mp_der_norm", parent=st_base, alignment=TA_RIGHT, rightIndent=6,
    )
    st_estado = ParagraphStyle(
        "mp_estado", parent=st_base, alignment=TA_CENTER, fontName="Helvetica-Bold",
    )
    st_head = ParagraphStyle(
        "mp_head", parent=st_base, fontName="Helvetica-Bold", fontSize=10.5,
        textColor=colors.white, alignment=TA_CENTER, leading=13,
    )
    st_meta = ParagraphStyle(
        "mp_meta", parent=st_base, fontSize=8.5,
        textColor=colors.HexColor("#6B7280"), leading=12,
    )
    st_tot = ParagraphStyle(
        "mp_tot", parent=st_base, fontName="Helvetica-Bold",
        textColor=c_navy, fontSize=10.5,
    )

    elementos = [
        _BannerMPPDF(ancho_util, datos["titulo"], _logo_png_mp(300)),
        Spacer(1, 14),
    ]

    data = [[Paragraph(xml_escape(h), st_head) for h in encabezados]]
    for item in filas:
        fila_pdf = []
        col_estado = item["col_estado"]
        col_bold = item["col_bold"]
        cols_izq = item["cols_izq"]
        col_num = item["col_num"]
        cols_num = item.get("cols_num", (col_num,))

        for idx_c, valor in enumerate(item["celdas"]):
            if idx_c == col_estado:
                color = "#" + MP_NAVY if item["estado_ok"] else c_rojo
                estado_html = (
                    f'<font color="{color}"><font name="ZapfDingbats" size="8.5">n</font>'
                    f'&nbsp;&nbsp;{xml_escape(valor)}</font>'
                )
                fila_pdf.append(Paragraph(estado_html, st_estado))
            elif idx_c == col_bold:
                fila_pdf.append(Paragraph(xml_escape(valor), st_bold))
            elif idx_c == col_num:
                fila_pdf.append(Paragraph(xml_escape(valor), st_der))
            elif idx_c in cols_num:
                fila_pdf.append(Paragraph(xml_escape(valor), st_der_norm))
            elif idx_c in cols_izq:
                fila_pdf.append(Paragraph(xml_escape(valor), st_izq))
            else:
                fila_pdf.append(Paragraph(xml_escape(valor), st_centro))
        data.append(fila_pdf)

    if not filas:
        data.append([Paragraph(xml_escape(datos["vacio"]), st_centro)] + [""] * (len(encabezados) - 1))

    anchos = datos["anchos_pdf"]
    escala = ancho_util / sum(anchos)
    tabla = Table(data, colWidths=[a * escala for a in anchos], repeatRows=1)

    estilo = [
        ("BACKGROUND", (0, 0), (-1, 0), c_navy),
        ("LINEBEFORE", (1, 0), (-1, 0), 0.6, colors.HexColor("#3B4F6B")),
        ("TOPPADDING", (0, 0), (-1, 0), 10),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 10),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, c_zebra]),
        ("LINEBEFORE", (1, 1), (-1, -1), 0.6, c_borde),
        ("TOPPADDING", (0, 1), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 1), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("BOX", (0, 0), (-1, -1), 1, c_navy),
    ]
    if _reportlab_soporta_esquinas_redondeadas():
        estilo.append(("ROUNDEDCORNERS", [10, 10, 10, 10]))
    if not filas:
        estilo.append(("SPAN", (0, 1), (-1, 1)))
    tabla.setStyle(TableStyle(estilo))
    elementos.append(tabla)

    resumen_html = xml_escape(datos["resumen"]).replace("   ·   ", " &nbsp;·&nbsp; ")
    elementos += [
        Spacer(1, 10),
        Paragraph(resumen_html, st_tot),
        Spacer(1, 2),
        Paragraph("Generado el " + timezone.localtime().strftime("%d/%m/%Y %H:%M"), st_meta),
    ]

    def pie(canvas, documento):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6B7280"))
        canvas.drawString(margen, 20, "CYS Ltda · Distribuciones")
        canvas.drawRightString(pagina[0] - margen, 20, f"Página {documento.page}")
        canvas.restoreState()

    doc.build(elementos, onFirstPage=pie, onLaterPages=pie)

    response = HttpResponse(buffer.getvalue(), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{_nombre_archivo_mp(datos["prefijo"], "pdf")}"'
    return response


@session_required
def exportar_metodos_pago_pdf(request):
    return _render_pdf_corporativo(_filtrar_datos_export_mp(request))


# ---------- WORD (.docx) ----------
def _docx_drawing_inline(rid, cx_emu, cy_emu, doc_id, nombre):
    return (
        '<w:drawing>'
        '<wp:inline distT="0" distB="0" distL="0" distR="0">'
        f'<wp:extent cx="{cx_emu}" cy="{cy_emu}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>'
        f'<wp:docPr id="{doc_id}" name="{xml_escape(nombre)}"/>'
        '<wp:cNvGraphicFramePr>'
        '<a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>'
        '</wp:cNvGraphicFramePr>'
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        '<pic:nvPicPr>'
        f'<pic:cNvPr id="{doc_id}" name="{xml_escape(nombre)}"/>'
        '<pic:cNvPicPr/>'
        '</pic:nvPicPr>'
        '<pic:blipFill>'
        f'<a:blip r:embed="{rid}"/>'
        '<a:stretch><a:fillRect/></a:stretch>'
        '</pic:blipFill>'
        '<pic:spPr>'
        f'<a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx_emu}" cy="{cy_emu}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
        '</pic:spPr>'
        '</pic:pic>'
        '</a:graphicData>'
        '</a:graphic>'
        '</wp:inline>'
        '</w:drawing>'
    )


def _docx_p_mp(texto, bold=False, italic=False, size_pt=10, color="1F2937", align="left", space_before=0, space_after=40):
    sz = int(size_pt * 2)
    rpr = (
        f'<w:rPr><w:rFonts w:ascii="{MP_FUENTE}" w:hAnsi="{MP_FUENTE}" w:cs="{MP_FUENTE}"/>'
        f'{"<w:b/>" if bold else ""}{"<w:i/>" if italic else ""}'
        f'<w:color w:val="{color}"/><w:sz w:val="{sz}"/><w:szCs w:val="{sz}"/></w:rPr>'
    )
    ppr = (
        f'<w:pPr><w:jc w:val="{align}"/>'
        f'<w:spacing w:before="{space_before}" w:after="{space_after}"/></w:pPr>'
    )
    return f'<w:p>{ppr}<w:r>{rpr}<w:t xml:space="preserve">{xml_escape(str(texto))}</w:t></w:r></w:p>'


def _render_word_corporativo(datos):
    encabezados = datos["encabezados"]
    filas = datos["filas"]
    anchos = datos["anchos_word"]
    n = len(encabezados)

    logo_bytes = _logo_png_mp(300)
    barra_bytes = _barra_dorada_mp(180, 10)

    media_files = {}
    rels_xml = []
    logo_rid = None
    barra_rid = None
    rid_counter = 1

    if logo_bytes:
        logo_rid = f"rId{rid_counter}"
        rid_counter += 1
        media_files["word/media/logo.png"] = logo_bytes
        rels_xml.append(
            f'<Relationship Id="{logo_rid}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
            'Target="media/logo.png"/>'
        )
    if barra_bytes:
        barra_rid = f"rId{rid_counter}"
        rid_counter += 1
        media_files["word/media/barra.png"] = barra_bytes
        rels_xml.append(
            f'<Relationship Id="{barra_rid}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
            'Target="media/barra.png"/>'
        )

    # 1. Banner corporativo (logo circular | divisor dorado | título | lema | barrita dorada)
    if logo_rid:
        celda_logo_contenido = (
            '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>'
            '<w:r>' + _docx_drawing_inline(logo_rid, 920000, 920000, 1, "logo.png") + '</w:r></w:p>'
        )
    else:
        celda_logo_contenido = _docx_p_mp("CYS LTDA", bold=True, size_pt=18, color=MP_NAVY, align="center", space_after=0)

    celda_titulo_partes = [
        _docx_p_mp(datos["titulo"], bold=True, size_pt=24, color=MP_NAVY, align="left", space_before=40, space_after=40),
        _docx_p_mp("Calidad que llega más lejos", italic=True, size_pt=12, color=MP_NAVY, align="left", space_before=0, space_after=80),
    ]
    if barra_rid:
        celda_titulo_partes.append(
            '<w:p><w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="0"/></w:pPr>'
            '<w:r>' + _docx_drawing_inline(barra_rid, 820000, 50000, 2, "barra.png") + '</w:r></w:p>'
        )

    banner_xml = (
        '<w:tbl>'
        '<w:tblPr>'
        '<w:tblW w:w="13600" w:type="dxa"/>'
        '<w:tblBorders>'
        '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>'
        '<w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>'
        '</w:tblBorders>'
        '</w:tblPr>'
        '<w:tblGrid><w:gridCol w:w="2100"/><w:gridCol w:w="11500"/></w:tblGrid>'
        '<w:tr>'
        '<w:tc><w:tcPr><w:tcW w:w="2100" w:type="dxa"/><w:vAlign w:val="center"/>'
        '<w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/>'
        '<w:left w:w="60" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tcMar>'
        '</w:tcPr>' + celda_logo_contenido + '</w:tc>'
        '<w:tc><w:tcPr><w:tcW w:w="11500" w:type="dxa"/><w:vAlign w:val="center"/>'
        f'<w:tcBorders><w:left w:val="single" w:sz="20" w:space="0" w:color="{MP_GOLD}"/></w:tcBorders>'
        '<w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/>'
        '<w:left w:w="260" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>'
        '</w:tcPr>' + "".join(celda_titulo_partes) + '</w:tc>'
        '</w:tr>'
        '</w:tbl>'
        '<w:p><w:pPr><w:spacing w:before="80" w:after="120"/></w:pPr></w:p>'
    )

    # 2. Tabla de datos con encabezado azul marino y filas cebra
    grid_xml = "".join(f'<w:gridCol w:w="{w}"/>' for w in anchos)
    filas_xml = []

    # Encabezado
    celdas_head = []
    for idx_h, h in enumerate(encabezados):
        borde_izq = f'<w:left w:val="single" w:sz="4" w:space="0" w:color="3B4F6B"/>' if idx_h > 0 else ""
        celdas_head.append(
            f'<w:tc><w:tcPr><w:tcW w:w="{anchos[idx_h]}" w:type="dxa"/>'
            f'<w:shd w:val="clear" w:color="auto" w:fill="{MP_NAVY}"/>'
            f'<w:tcBorders>{borde_izq}</w:tcBorders>'
            '<w:vAlign w:val="center"/>'
            '<w:tcMar><w:top w:w="120" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/>'
            '<w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>'
            '</w:tcPr>'
            + _docx_p_mp(h, bold=True, size_pt=10.5, color="FFFFFF", align="center", space_after=0)
            + '</w:tc>'
        )
    filas_xml.append('<w:tr><w:trPr><w:tblHeader/></w:trPr>' + "".join(celdas_head) + '</w:tr>')

    # Filas
    if filas:
        for k, item in enumerate(filas):
            bg = "FFFFFF" if k % 2 == 0 else MP_ZEBRA
            col_estado = item["col_estado"]
            col_bold = item["col_bold"]
            cols_izq = item["cols_izq"]
            col_num = item["col_num"]
            cols_num = item.get("cols_num", (col_num,))

            celdas_row = []
            for idx_c, valor in enumerate(item["celdas"]):
                if idx_c == col_estado:
                    txt = "■  " + valor
                    col_color = MP_NAVY if item["estado_ok"] else MP_ROJO
                    is_bold = True
                    al = "center"
                elif idx_c == col_bold:
                    txt = valor
                    col_color = MP_NAVY
                    is_bold = True
                    al = "left"
                elif idx_c == col_num:
                    txt = valor
                    col_color = MP_NAVY
                    is_bold = True
                    al = "right"
                elif idx_c in cols_num:
                    txt = valor
                    col_color = "1F2937"
                    is_bold = False
                    al = "right"
                elif idx_c in cols_izq:
                    txt = valor
                    col_color = "1F2937"
                    is_bold = False
                    al = "left"
                else:
                    txt = valor
                    col_color = "1F2937"
                    is_bold = False
                    al = "center"

                borde_izq = f'<w:left w:val="single" w:sz="4" w:space="0" w:color="{MP_BORDE}"/>' if idx_c > 0 else ""
                celdas_row.append(
                    f'<w:tc><w:tcPr><w:tcW w:w="{anchos[idx_c]}" w:type="dxa"/>'
                    f'<w:shd w:val="clear" w:color="auto" w:fill="{bg}"/>'
                    f'<w:tcBorders>{borde_izq}<w:top w:val="none"/><w:bottom w:val="none"/></w:tcBorders>'
                    '<w:vAlign w:val="center"/>'
                    '<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/>'
                    '<w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>'
                    '</w:tcPr>'
                    + _docx_p_mp(txt, bold=is_bold, size_pt=9.5, color=col_color, align=al, space_after=0)
                    + '</w:tc>'
                )
            filas_xml.append('<w:tr>' + "".join(celdas_row) + '</w:tr>')
    else:
        filas_xml.append(
            f'<w:tr><w:tc><w:tcPr><w:gridSpan w:val="{n}"/><w:tcW w:w="{sum(anchos)}" w:type="dxa"/>'
            '<w:tcMar><w:top w:w="140" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/></w:tcMar></w:tcPr>'
            + _docx_p_mp(datos["vacio"], italic=True, size_pt=10, color="6B7280", align="center", space_after=0)
            + '</w:tc></w:tr>'
        )

    tabla_xml = (
        '<w:tbl>'
        '<w:tblPr>'
        f'<w:tblW w:w="{sum(anchos)}" w:type="dxa"/>'
        '<w:tblBorders>'
        f'<w:top w:val="single" w:sz="8" w:space="0" w:color="{MP_NAVY}"/>'
        f'<w:left w:val="single" w:sz="8" w:space="0" w:color="{MP_NAVY}"/>'
        f'<w:bottom w:val="single" w:sz="8" w:space="0" w:color="{MP_NAVY}"/>'
        f'<w:right w:val="single" w:sz="8" w:space="0" w:color="{MP_NAVY}"/>'
        '<w:insideH w:val="none"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{MP_BORDE}"/>'
        '</w:tblBorders>'
        '</w:tblPr>'
        f'<w:tblGrid>{grid_xml}</w:tblGrid>'
        + "".join(filas_xml)
        + '</w:tbl>'
    )

    pie_xml = (
        _docx_p_mp(datos["resumen"], bold=True, size_pt=10.5, color=MP_NAVY, align="left", space_before=180, space_after=40)
        + _docx_p_mp(
            f"Generado el {timezone.localtime():%d/%m/%Y %H:%M}",
            size_pt=8.5,
            color="6B7280",
            align="left",
            space_before=0,
            space_after=40,
        )
    )

    body_xml = banner_xml + tabla_xml + pie_xml

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document '
        'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
        f'<w:body>{body_xml}'
        '<w:sectPr>'
        '<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>'
        '<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="450" w:footer="450" w:gutter="0"/>'
        '</w:sectPr>'
        '</w:body></w:document>'
    )

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="png" ContentType="image/png"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        '</Relationships>'
    )
    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(rels_xml)
        + '</Relationships>'
    )

    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        zf.writestr("word/document.xml", document_xml)
        for path_media, content_media in media_files.items():
            zf.writestr(path_media, content_media)

    response = HttpResponse(
        buf.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    response["Content-Disposition"] = f'attachment; filename="{_nombre_archivo_mp(datos["prefijo"], "docx")}"'
    return response


@session_required
def exportar_metodos_pago_word(request):
    return _render_word_corporativo(_filtrar_datos_export_mp(request))


# ---------- IMPRIMIR ----------
def _render_imprimir_corporativo(datos):
    encabezados = datos["encabezados"]
    filas = datos["filas"]

    logo_bytes = _logo_png_mp(300)
    if logo_bytes:
        logo_b64 = base64.b64encode(logo_bytes).decode("ascii")
        logo_html = f'<img src="data:image/png;base64,{logo_b64}" alt="CYS Ltda" class="banner-logo">'
    else:
        logo_html = '<div class="banner-logo-fallback">CYS</div>'

    encabezados_html = "".join(f"<th>{escape(h)}</th>" for h in encabezados)

    filas_html = []
    if filas:
        for item in filas:
            col_estado = item["col_estado"]
            col_bold = item["col_bold"]
            cols_izq = item["cols_izq"]
            col_num = item["col_num"]
            cols_num = item.get("cols_num", (col_num,))
            celdas = []
            for idx_c, valor in enumerate(item["celdas"]):
                if idx_c == col_estado:
                    cls = "estado-ok" if item["estado_ok"] else "estado-debe"
                    celdas.append(f'<td class="center {cls}"><span class="dot">■</span> {escape(valor)}</td>')
                elif idx_c == col_bold:
                    celdas.append(f'<td class="left bold-navy">{escape(valor)}</td>')
                elif idx_c == col_num:
                    celdas.append(f'<td class="right bold-navy">{escape(valor)}</td>')
                elif idx_c in cols_num:
                    celdas.append(f'<td class="right">{escape(valor)}</td>')
                elif idx_c in cols_izq:
                    celdas.append(f'<td class="left">{escape(valor)}</td>')
                else:
                    celdas.append(f'<td class="center">{escape(valor)}</td>')
            filas_html.append("<tr>" + "".join(celdas) + "</tr>")
    else:
        filas_html.append(f'<tr><td colspan="{len(encabezados)}" class="center empty-row">{escape(datos["vacio"])}</td></tr>')

    resumen_html = escape(datos["resumen"]).replace("   ·   ", " &nbsp;·&nbsp; ")
    generado_html = f"Generado el {timezone.localtime():%d/%m/%Y %H:%M}"

    html = f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>{escape(datos["titulo"])} — CYS Ltda</title>
  <style>
    @page {{ size: landscape; margin: 14mm; }}
    * {{ box-sizing: border-box; }}
    body {{
      font-family: "Segoe UI", Calibri, Arial, sans-serif;
      color: #1F2937;
      background: #FFFFFF;
      margin: 24px 32px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }}
    .banner {{
      display: flex;
      align-items: center;
      gap: 24px;
      margin-bottom: 22px;
    }}
    .banner-logo {{
      width: 96px;
      height: 96px;
      border-radius: 50%;
      object-fit: cover;
      flex-shrink: 0;
    }}
    .banner-logo-fallback {{
      width: 96px;
      height: 96px;
      border-radius: 50%;
      background: #{MP_NAVY};
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 24px;
      flex-shrink: 0;
    }}
    .banner-divider {{
      width: 3px;
      height: 86px;
      background: #{MP_GOLD};
      border-radius: 2px;
      flex-shrink: 0;
    }}
    .banner-text h1 {{
      margin: 0 0 4px 0;
      font-size: 32px;
      font-weight: 800;
      color: #{MP_NAVY};
      line-height: 1.1;
    }}
    .banner-motto {{
      font-size: 16px;
      font-style: italic;
      color: #{MP_NAVY};
      margin: 0 0 10px 0;
    }}
    .banner-gold-bar {{
      width: 82px;
      height: 5px;
      border-radius: 999px;
      background: #{MP_GOLD};
    }}
    .table-wrap {{
      border: 1.5px solid #{MP_NAVY};
      border-radius: 12px;
      overflow: hidden;
    }}
    table {{
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }}
    thead th {{
      background: #{MP_NAVY};
      color: #FFFFFF;
      font-weight: 700;
      padding: 12px 10px;
      text-align: center;
      border-left: 1px solid #3B4F6B;
    }}
    thead th:first-child {{ border-left: none; }}
    tbody tr {{ background: #FFFFFF; }}
    tbody tr:nth-child(even) {{ background: #{MP_ZEBRA}; }}
    tbody td {{
      padding: 9px 10px;
      border-left: 1px solid #{MP_BORDE};
      vertical-align: middle;
    }}
    tbody td:first-child {{ border-left: none; }}
    .left {{ text-align: left; }}
    .center {{ text-align: center; }}
    .right {{ text-align: right; }}
    .bold-navy {{ font-weight: 700; color: #{MP_NAVY}; }}
    .estado-ok {{ font-weight: 700; color: #{MP_NAVY}; white-space: nowrap; }}
    .estado-debe {{ font-weight: 700; color: #{MP_ROJO}; white-space: nowrap; }}
    .dot {{ font-size: 10px; margin-right: 4px; vertical-align: 1px; }}
    .empty-row {{ padding: 20px; color: #6B7280; font-style: italic; }}
    .summary {{
      margin-top: 14px;
      font-size: 13.5px;
      font-weight: 700;
      color: #{MP_NAVY};
    }}
    .meta {{
      margin-top: 4px;
      font-size: 11.5px;
      color: #6B7280;
    }}
    .print-footer {{
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #E5E7EB;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #6B7280;
    }}
    @media print {{
      body {{ margin: 0; }}
    }}
  </style>
</head>
<body>
  <div class="banner">
    {logo_html}
    <div class="banner-divider"></div>
    <div class="banner-text">
      <h1>{escape(datos["titulo"])}</h1>
      <p class="banner-motto">Calidad que llega más lejos</p>
      <div class="banner-gold-bar"></div>
    </div>
  </div>

  <div class="table-wrap">
    <table>
      <thead><tr>{encabezados_html}</tr></thead>
      <tbody>{"".join(filas_html)}</tbody>
    </table>
  </div>

  <div class="summary">{resumen_html}</div>
  <div class="meta">{generado_html}</div>
  <div class="print-footer">
    <span>CYS Ltda · Distribuciones</span>
    <span>{escape(datos["titulo"])}</span>
  </div>

  <script>
    window.addEventListener("load", function () {{
      setTimeout(function () {{ window.print(); }}, 180);
    }});
  </script>
</body>
</html>"""
    return HttpResponse(html)


@session_required
def exportar_metodos_pago_imprimir(request):
    return _render_imprimir_corporativo(_filtrar_datos_export_mp(request))
