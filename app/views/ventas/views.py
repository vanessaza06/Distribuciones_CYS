import io
import json
import math
import os
from decimal import Decimal, InvalidOperation
from functools import wraps
from datetime import datetime, timedelta, date

from django.conf import settings
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.contrib import messages
from django.http import JsonResponse, HttpResponse
from django.db import transaction
from django.db.models import Sum, Count, Q
from django.utils import timezone
from django.utils.html import escape
from django.views.decorators.http import require_POST
from django.views.decorators.csrf import csrf_exempt

from django.contrib.auth import get_user_model

from app.models import (
    Venta, DetalleVenta, Caja, AperturaCaja, CierreCaja, Devolucion, DetalleDevolucion, Usuario,
    Producto, Categoria, PresentacionProducto, Lote
)

BILLETES_DENOM = [100000, 50000, 20000, 10000, 5000, 2000]
MONEDAS_DENOM  = [1000, 500, 200, 100, 50]


# ════════════════════════════════════════
# DECORADOR
# ════════════════════════════════════════

def session_required(view_func):
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated and not request.session.get('usuario_id'):
            is_ajax = (
                request.headers.get('x-requested-with') == 'XMLHttpRequest' or
                'application/json' in (request.content_type or '') or
                request.path.endswith('/apertura/') or
                request.path.endswith('/cierre/')
            )
            if is_ajax:
                return JsonResponse({'ok': False, 'error': 'Sesión no iniciada o expirada. Por favor recarga e inicia sesión.'}, status=401)
            return redirect('login')
        return view_func(request, *args, **kwargs)
    return wrapper


# ════════════════════════════════════════
# VENTAS
# ════════════════════════════════════════

def _parse_fecha(txt):
    try:
        return datetime.strptime(txt, '%Y-%m-%d').date()
    except (ValueError, TypeError):
        return None


def _inicio_dia(d):
    return timezone.make_aware(datetime.combine(d, datetime.min.time()))


def _fin_dia(d):
    return timezone.make_aware(datetime.combine(d, datetime.max.time()))


def obtener_caja_abierta(hoy=None):
    caja_ultima = Caja.objects.order_by('-codigo_caja').first()
    if caja_ultima and '[CERRADO]' not in (caja_ultima.observacion or ''):
        return caja_ultima
    return None


@session_required
def ventas_lista(request):
    fecha_inicio_str = request.GET.get('fecha_inicio', '').strip()
    fecha_fin_str = request.GET.get('fecha_fin', '').strip()
    q = request.GET.get('q', '').strip()
    caja_id = request.GET.get('caja_id', '').strip()
    selected_metodo = request.GET.get('metodo', '').strip().lower()

    ventas_qs = (
        Venta.objects.all()
        .order_by('-fecha')
        .select_related('vendedor', 'caja')
        .prefetch_related('detalles__producto', 'detalles__presentacion', 'detalles__lote')
    )

    if caja_id and caja_id.isdigit():
        ventas_qs = ventas_qs.filter(caja_id=int(caja_id))

    fi = _parse_fecha(fecha_inicio_str)
    ff = _parse_fecha(fecha_fin_str)
    if fi and ff and fi > ff:
        ff = fi

    if fi:
        ventas_qs = ventas_qs.filter(fecha__gte=_inicio_dia(fi))
    if ff:
        ventas_qs = ventas_qs.filter(fecha__lte=_fin_dia(ff))

    if selected_metodo == 'efectivo':
        ventas_qs = ventas_qs.filter(Q(pago_efectivo__gt=0) | Q(metodo_pago__icontains='efectivo'))
    elif selected_metodo == 'nequi':
        ventas_qs = ventas_qs.filter(Q(pago_nequi__gt=0) | Q(metodo_pago__icontains='nequi'))
    elif selected_metodo == 'daviplata':
        ventas_qs = ventas_qs.filter(Q(pago_daviplata__gt=0) | Q(metodo_pago__icontains='daviplata'))
    elif selected_metodo == 'tarjeta':
        ventas_qs = ventas_qs.filter(Q(pago_tarjeta__gt=0) | Q(metodo_pago__icontains='tarjeta'))
    elif selected_metodo == 'transferencia':
        ventas_qs = ventas_qs.filter(Q(pago_transferencia__gt=0) | Q(metodo_pago__icontains='transferencia'))
    elif selected_metodo == 'pendiente':
        ventas_qs = ventas_qs.filter(saldo_pendiente__gt=0)

    if q:
        filtro_q = (
            Q(cliente_nombre__icontains=q) |
            Q(observacion__icontains=q) |
            Q(vendedor__first_name__icontains=q) |
            Q(vendedor__username__icontains=q) |
            Q(metodo_pago__icontains=q) |
            Q(detalles__producto__nombre__icontains=q)
        )
        if q.isdigit():
            filtro_q |= Q(pk=int(q)) | Q(caja_id=int(q))
        ventas_qs = ventas_qs.filter(filtro_q).distinct()

    if fecha_inicio_str or fecha_fin_str or q or caja_id or selected_metodo:
        ventas = list(ventas_qs[:150])
    else:
        ventas = list(ventas_qs[:80])

    total_ventas_filtradas = 0
    for v in ventas:
        monto_v = Decimal(str(v.total_con_descuento if (v.total_con_descuento and v.total_con_descuento > 0) else (v.total_venta or 0)))
        pe = Decimal(str(v.pago_efectivo or 0))
        pt = Decimal(str(v.pago_tarjeta or 0))
        ptr = Decimal(str(v.pago_transferencia or 0))
        pn = Decimal(str(v.pago_nequi or 0))
        pd = Decimal(str(v.pago_daviplata or 0))
        sp = Decimal(str(v.saldo_pendiente or 0))

        if pe == 0 and pt == 0 and ptr == 0 and pn == 0 and pd == 0:
            mp_str = (v.metodo_pago or '').lower()
            cobrado_v = max(Decimal('0'), monto_v - sp)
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
                pass
            else:
                pe = cobrado_v

        badges = []
        metodos_keys = []
        if pe > 0:
            badges.append({'tipo': 'Efectivo', 'monto': pe, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-cash-stack'})
            metodos_keys.append('efectivo')
        if pn > 0:
            badges.append({'tipo': 'Nequi', 'monto': pn, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-phone'})
            metodos_keys.append('nequi')
        if pd > 0:
            badges.append({'tipo': 'Daviplata', 'monto': pd, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-phone-fill'})
            metodos_keys.append('daviplata')
        if pt > 0:
            badges.append({'tipo': 'Tarjeta', 'monto': pt, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-credit-card'})
            metodos_keys.append('tarjeta')
        if ptr > 0:
            badges.append({'tipo': 'Transferencia', 'monto': ptr, 'color': '#16a34a', 'bg': 'rgba(22,163,74,0.12)', 'icon': 'bi-bank'})
            metodos_keys.append('transferencia')
        if sp > 0:
            badges.append({'tipo': 'Pendiente', 'monto': sp, 'color': '#dc2626', 'bg': 'rgba(220,38,38,0.12)', 'icon': 'bi-clock-history'})
            metodos_keys.append('pendiente')

        v.desglose_badges = badges
        v.metodos_keys = ' '.join(metodos_keys) if metodos_keys else (v.metodo_pago or 'efectivo').lower()
        v.monto_total_display = int(monto_v)
        v.productos_texto = ', '.join(
            f"{d.producto.nombre}{f' ({d.presentacion.nombre})' if d.presentacion else ''} x{d.cantidad}"
            for d in v.detalles.all()
        )
        total_ventas_filtradas += int(monto_v)

    categorias = (
        Categoria.objects.filter(activo=True)
        .prefetch_related('productos__presentaciones__lotes')
    )
    hoy = timezone.localdate()
    start_of_day = timezone.make_aware(datetime.combine(hoy, datetime.min.time()))
    end_of_day = timezone.make_aware(datetime.combine(hoy, datetime.max.time()))

    caja_abierta = obtener_caja_abierta(hoy)
    ultimo_cierre = Caja.objects.order_by('-fecha_hora').first()
    _tiene_prev, base_dejada_anterior = obtener_base_dejada_anterior()

    # Turnos disponibles para el selector de filtro
    cajas_disponibles = []
    for c in Caja.objects.order_by('-codigo_caja')[:30]:
        es_cerrada = '[CERRADO]' in (c.observacion or '')
        estado_lbl = 'Cerrado' if es_cerrada else 'Activo'
        fecha_lbl = timezone.localtime(c.fecha_hora).strftime('%d/%m/%Y %I:%M %p') if c.fecha_hora else ''
        cajas_disponibles.append({
            'id': c.codigo_caja,
            'label': f"Turno #{c.codigo_caja} ({estado_lbl} - {fecha_lbl})",
        })

    # Combinar ventas asociadas a la caja abierta activa y ventas del día por rango (compatible MySQL)
    if caja_abierta:
        ventas_turno = Venta.objects.filter(
            Q(caja=caja_abierta) | Q(fecha__range=(start_of_day, end_of_day))
        ).distinct()
    else:
        ventas_turno = Venta.objects.filter(fecha__range=(start_of_day, end_of_day))

    total_dia = int(sum(v.total_venta for v in ventas_turno))
    total_pendiente_dia = int(sum(v.saldo_pendiente or 0 for v in ventas_turno))
    total_cobrado_dia = max(0, total_dia - total_pendiente_dia)
    ventas_pendientes_count = sum(1 for v in ventas_turno if (v.saldo_pendiente or 0) > 0)
    total_en_caja = (int(caja_abierta.monto_base or 0) + total_cobrado_dia) if caja_abierta else total_cobrado_dia

    return render(request, 'ventas/ventas.html', {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
        ],
        'ventas': ventas,
        'fecha_inicio': fecha_inicio_str,
        'fecha_fin': fecha_fin_str,
        'q': q,
        'selected_caja': caja_id,
        'selected_metodo': selected_metodo,
        'cajas_disponibles': cajas_disponibles,
        'total_ventas_filtradas': total_ventas_filtradas,
        'categorias': categorias,
        'total_dia': total_dia,
        'total_pendiente_dia': total_pendiente_dia,
        'total_cobrado_dia': total_cobrado_dia,
        'total_en_caja': total_en_caja,
        'ventas_pendientes_count': ventas_pendientes_count,
        'hoy': hoy,
        'caja_abierta': caja_abierta,
        'ultimo_cierre': ultimo_cierre,
        'base_dejada_anterior': base_dejada_anterior,
        'billetes_denom': BILLETES_DENOM,
        'monedas_denom': MONEDAS_DENOM,
    })


# Alias para compatibilidad con urls.py y aside.html
ventas = ventas_lista


@csrf_exempt
@session_required
def nueva_venta(request):
    if request.method != 'POST':
        return redirect('ventas')

    vendedor = obtener_usuario_actual(request)

    caja_actual = obtener_caja_abierta()
    if not caja_actual:
        messages.error(
            request,
            "La caja está bloqueada o cerrada. Debes abrir la caja e iniciar un turno antes de registrar una venta."
        )
        return redirect('ventas')

    producto_ids = request.POST.getlist('producto_id[]')
    presentacion_ids = request.POST.getlist('presentacion_id[]')
    cantidades = request.POST.getlist('cantidad[]')
    precios = request.POST.getlist('precio[]')

    def to_decimal(key, default='0'):
        try:
            return Decimal(request.POST.get(key, default) or default)
        except (InvalidOperation, TypeError):
            return Decimal('0')

    descuento_pct = to_decimal('descuento_porcentaje')
    if descuento_pct < Decimal('0'):
        descuento_pct = Decimal('0')
    elif descuento_pct > Decimal('5'):
        messages.error(request, "El descuento no puede superar el 5% permitido.")
        return redirect('ventas')

    pago_efectivo = to_decimal('pago_efectivo')
    pago_tarjeta = to_decimal('pago_tarjeta')
    pago_transferencia = to_decimal('pago_transferencia')
    pago_nequi = to_decimal('pago_nequi')
    pago_daviplata = to_decimal('pago_daviplata')
    observacion_pago = (request.POST.get('observacion_pago') or '').strip()
    cliente_nombre = (request.POST.get('cliente_nombre') or '').strip() or 'Consumidor final'

    if not producto_ids:
        messages.error(request, "El carrito está vacío.")
        return redirect('ventas')

    items_validados = []
    subtotal_venta = Decimal('0')

    for i, prod_id in enumerate(producto_ids):
        try:
            cantidad = int(cantidades[i])
            precio = Decimal(precios[i])
            if cantidad <= 0 or precio < 0:
                raise ValueError
        except (ValueError, TypeError, InvalidOperation, IndexError):
            messages.error(request, f"Datos inválidos en el ítem {i+1}.")
            return redirect('ventas')

        try:
            producto = Producto.objects.get(pk=prod_id)
        except Producto.DoesNotExist:
            messages.error(request, f"Producto {i+1} no encontrado.")
            return redirect('ventas')

        pres_id = presentacion_ids[i] if i < len(presentacion_ids) else ''
        presentacion = None

        if pres_id and pres_id != 'null' and pres_id != 'None':
            try:
                presentacion = PresentacionProducto.objects.get(pk=pres_id)
            except PresentacionProducto.DoesNotExist:
                messages.error(request, f"Presentación inválida para {producto.nombre}.")
                return redirect('ventas')

        # Verificar stock disponible en lotes
        stock_disponible = presentacion.stock_real if presentacion else producto.stock_total
        if cantidad > stock_disponible:
            item_label = f"{producto.nombre} ({presentacion.nombre})" if presentacion else producto.nombre
            messages.error(
                request,
                f"Stock insuficiente para {item_label}. Stock disponible en lotes: {stock_disponible}, solicitado: {cantidad}."
            )
            return redirect('ventas')

        items_validados.append({
            'producto': producto,
            'presentacion': presentacion,
            'cantidad': cantidad,
            'precio': precio,
        })
        subtotal_venta += precio * cantidad

    monto_descuento = (subtotal_venta * descuento_pct) / Decimal('100')
    total_final = max(Decimal('0'), subtotal_venta - monto_descuento)
    total_pagado = pago_efectivo + pago_tarjeta + pago_transferencia + pago_nequi + pago_daviplata
    saldo_pendiente = Decimal('0')

    # ══ VALIDACIÓN DE MONTOS MÁXIMOS Y PAGOS EXCESIVOS ══
    if any(p < Decimal('0') for p in (pago_efectivo, pago_tarjeta, pago_transferencia, pago_nequi, pago_daviplata)):
        messages.error(request, "Los montos de pago no pueden ser negativos.")
        return redirect('ventas')

    total_electronico = pago_tarjeta + pago_transferencia + pago_nequi + pago_daviplata
    if total_electronico > total_final and total_final > 0:
        messages.error(
            request,
            f"Los pagos electrónicos (Tarjeta, Transferencia, Nequi, Daviplata) suman ${total_electronico:,.0f} y no pueden superar el total a cobrar (${total_final:,.0f}).".replace(',', '.')
        )
        return redirect('ventas')

    saldo_cubrir_efectivo = max(Decimal('0'), total_final - total_electronico)
    # Billete máximo en Colombia: $100.000 COP (ej. venta de $10.000 -> máx. $100.000; $150.000 -> máx. $200.000)
    if saldo_cubrir_efectivo == Decimal('0'):
        max_efectivo_permitido = Decimal('0')
    else:
        bloques_100k = math.ceil(saldo_cubrir_efectivo / Decimal('100000'))
        max_efectivo_permitido = Decimal(max(1, bloques_100k)) * Decimal('100000')

    if pago_efectivo > max_efectivo_permitido and total_final > 0:
        messages.error(
            request,
            f"El valor de pago en efectivo (${pago_efectivo:,.0f}) es excesivo. Para una venta de ${total_final:,.0f}, el monto máximo permitido en efectivo es ${max_efectivo_permitido:,.0f}.".replace(',', '.')
        )
        return redirect('ventas')

    if total_pagado < total_final:
        # Pago parcial o en $0 (saldo pendiente / fiado): requiere obligatoriamente motivo
        saldo_pendiente = total_final - total_pagado
        if not observacion_pago:
            if total_pagado == Decimal('0'):
                messages.error(
                    request,
                    f"No se puede registrar la venta sin pago. Ingrese el monto pagado o justifique en 'Motivo de Pago Pendiente' el saldo de ${total_final:,.0f}.".replace(',', '.')
                )
            else:
                messages.error(
                    request,
                    f"El pago ingresado (${total_pagado:,.0f}) es menor al total (${total_final:,.0f}). Debe ingresar el motivo por el cual queda un saldo pendiente de ${saldo_pendiente:,.0f}.".replace(',', '.')
                )
            return redirect('ventas')

        if pago_efectivo > 0:
            metodo_pago = 'efectivo'
        elif pago_tarjeta > 0:
            metodo_pago = 'tarjeta'
        elif pago_transferencia > 0:
            metodo_pago = 'transferencia'
        elif pago_nequi > 0:
            metodo_pago = 'nequi'
        elif pago_daviplata > 0:
            metodo_pago = 'daviplata'
        else:
            metodo_pago = 'pendiente'
    else:
        metodo_pago = 'efectivo'
        if pago_tarjeta > 0 and pago_efectivo == 0:
            metodo_pago = 'tarjeta'
        elif pago_transferencia > 0 and pago_efectivo == 0:
            metodo_pago = 'transferencia'
        elif pago_nequi > 0 and pago_efectivo == 0:
            metodo_pago = 'nequi'
        elif pago_daviplata > 0 and pago_efectivo == 0:
            metodo_pago = 'daviplata'

    with transaction.atomic():
        venta = Venta.objects.create(
            cliente_nombre=cliente_nombre,
            vendedor=vendedor,
            total_venta=total_final,
            metodo_pago=metodo_pago,
            descuento_porcentaje=descuento_pct,
            total_con_descuento=total_final,
            pago_efectivo=pago_efectivo,
            pago_tarjeta=pago_tarjeta,
            pago_transferencia=pago_transferencia,
            pago_nequi=pago_nequi,
            pago_daviplata=pago_daviplata,
            saldo_pendiente=saldo_pendiente,
            observacion=observacion_pago,
            caja=caja_actual,
        )

        for item in items_validados:
            subtotal_item = item['precio'] * item['cantidad']
            cant_a_descontar = item['cantidad']

            # Descontar de lotes (FIFO: lotes más antiguos primero)
            lotes_qs = Lote.objects.select_for_update().filter(stock_actual__gt=0)
            if item['presentacion']:
                lotes_qs = lotes_qs.filter(presentacion=item['presentacion'])
            else:
                lotes_qs = lotes_qs.filter(producto=item['producto'])
            lotes_qs = lotes_qs.order_by('fecha_registro', 'codigo_lote')

            lote_asignado = None
            for lote in lotes_qs:
                if cant_a_descontar <= 0:
                    break
                lote_asignado = lote
                if lote.stock_actual >= cant_a_descontar:
                    lote.stock_actual -= cant_a_descontar
                    lote.save(update_fields=['stock_actual'])
                    cant_a_descontar = 0
                else:
                    cant_a_descontar -= lote.stock_actual
                    lote.stock_actual = 0
                    lote.save(update_fields=['stock_actual'])

            DetalleVenta.objects.create(
                venta=venta,
                producto=item['producto'],
                presentacion=item['presentacion'],
                lote=lote_asignado,
                cantidad=item['cantidad'],
                precio_unitario=item['precio'],
                subtotal_val=subtotal_item,
                total_val=subtotal_item,
            )

        # Actualizar totales en caja únicamente con lo efectivamente recaudado (neto real ingresado a caja)
        efectivo_a_caja = min(pago_efectivo, saldo_cubrir_efectivo)
        if efectivo_a_caja > 0:
            caja_actual.total_efectivo = (caja_actual.total_efectivo or Decimal('0')) + efectivo_a_caja
        if total_electronico > 0:
            caja_actual.total_transferencias = (caja_actual.total_transferencias or Decimal('0')) + total_electronico
        caja_actual.save(update_fields=['total_efectivo', 'total_transferencias'])

    if saldo_pendiente > 0:
        messages.warning(
            request,
            f"Venta #{venta.pk} guardada con saldo pendiente de ${saldo_pendiente:,.0f} (Cobrado: ${total_pagado:,.0f}). Motivo registrado: {observacion_pago}".replace(',', '.')
        )
    else:
        messages.success(request, f"Venta #{venta.pk} registrada con éxito — Total: ${total_final:,.0f}".replace(',', '.'))
    return redirect('ventas')


@session_required
def eliminar_venta(request, pk):
    caja_actual = obtener_caja_abierta()
    if not caja_actual:
        messages.error(
            request,
            "No se puede eliminar la venta: la caja está bloqueada o cerrada. Debe haber un turno activo para realizar modificaciones."
        )
        return redirect('ventas')

    venta = get_object_or_404(Venta, pk=pk)
    if request.method == 'POST':
        motivo = request.POST.get('motivo_eliminacion', '').strip()
        if not motivo:
            messages.error(
                request,
                "No se puede eliminar la venta: debes ingresar obligatoriamente la razón o motivo de la eliminación."
            )
            return redirect('ventas')

        with transaction.atomic():
            # Restaurar stock a los lotes asociados
            for det in venta.detalles.all():
                if det.lote:
                    det.lote.stock_actual += det.cantidad
                    det.lote.save(update_fields=['stock_actual'])

            # Descontar de la caja activa si la venta correspondía a este turno
            if venta.caja == caja_actual:
                if venta.pago_efectivo:
                    caja_actual.total_efectivo = max(Decimal('0'), (caja_actual.total_efectivo or Decimal('0')) - venta.pago_efectivo)
                monto_digital = (venta.pago_tarjeta or Decimal('0')) + (venta.pago_transferencia or Decimal('0')) + (venta.pago_nequi or Decimal('0')) + (venta.pago_daviplata or Decimal('0'))
                if monto_digital > Decimal('0'):
                    caja_actual.total_transferencias = max(Decimal('0'), (caja_actual.total_transferencias or Decimal('0')) - monto_digital)
                caja_actual.save(update_fields=['total_efectivo', 'total_transferencias'])

            venta.delete()
            messages.success(request, f"Venta #{pk} eliminada exitosamente. Motivo registrado: \"{motivo}\". Stock restituido a bodega.")
    return redirect('ventas')


@session_required
@require_POST
def cobrar_saldo_pendiente(request, pk):
    caja_actual = obtener_caja_abierta()
    redirect_url = request.META.get('HTTP_REFERER') or 'ventas'
    if not caja_actual:
        messages.error(
            request,
            "No se puede registrar el cobro: la caja está bloqueada o cerrada. Debe haber un turno activo para ingresar dinero."
        )
        return redirect(redirect_url)

    venta = get_object_or_404(Venta, pk=pk)
    redirect_url = request.META.get('HTTP_REFERER') or 'ventas'

    if (venta.saldo_pendiente or Decimal('0')) <= Decimal('0'):
        messages.info(request, f"La venta #{venta.pk} ya no tiene saldo pendiente por cobrar.")
        return redirect(redirect_url)

    raw_monto = str(request.POST.get('monto_pago', '0') or '0').strip().replace('$', '').replace('.', '').replace(',', '').strip()
    try:
        monto_pago = Decimal(raw_monto or '0')
    except (InvalidOperation, TypeError, ValueError):
        messages.error(request, "Monto de cobro inválido.")
        return redirect(redirect_url)

    if monto_pago <= Decimal('0'):
        messages.error(request, "El monto a cobrar debe ser mayor a cero.")
        return redirect(redirect_url)

    if monto_pago > (venta.saldo_pendiente or Decimal('0')):
        messages.error(
            request,
            f"El monto ingresado (${monto_pago:,.0f}) supera el saldo pendiente de la venta (${venta.saldo_pendiente:,.0f}).".replace(',', '.')
        )
        return redirect(redirect_url)

    metodo_pago = (request.POST.get('metodo_pago') or 'efectivo').strip().lower()
    if metodo_pago not in ['efectivo', 'transferencia', 'nequi', 'daviplata', 'tarjeta']:
        metodo_pago = 'efectivo'

    nota = (request.POST.get('observacion_cobro') or '').strip()

    with transaction.atomic():
        # Descontar del saldo pendiente
        venta.saldo_pendiente = max(Decimal('0'), (venta.saldo_pendiente or Decimal('0')) - monto_pago)

        # Sumar al método de pago respectivo en la venta
        if metodo_pago == 'efectivo':
            venta.pago_efectivo = (venta.pago_efectivo or Decimal('0')) + monto_pago
        elif metodo_pago == 'transferencia':
            venta.pago_transferencia = (venta.pago_transferencia or Decimal('0')) + monto_pago
        elif metodo_pago == 'nequi':
            venta.pago_nequi = (venta.pago_nequi or Decimal('0')) + monto_pago
        elif metodo_pago == 'daviplata':
            venta.pago_daviplata = (venta.pago_daviplata or Decimal('0')) + monto_pago
        elif metodo_pago == 'tarjeta':
            venta.pago_tarjeta = (venta.pago_tarjeta or Decimal('0')) + monto_pago

        # Si ya pagó todo y el método registrado era "pendiente", actualizar al método recibido
        if venta.saldo_pendiente == Decimal('0') and venta.metodo_pago == 'pendiente':
            venta.metodo_pago = metodo_pago

        # Registrar historial en la observación
        hora_str = timezone.localtime(timezone.now()).strftime('%d/%m/%Y %I:%M %p')
        detalle_cobro = f"[COBRO {hora_str}: ${monto_pago:,.0f} en {metodo_pago.upper()}"
        if nota:
            detalle_cobro += f" — {nota}"
        detalle_cobro += "]"
        if venta.saldo_pendiente == Decimal('0'):
            detalle_cobro += " [PAGADA TOTALMENTE]"

        if venta.observacion:
            venta.observacion = f"{venta.observacion} | {detalle_cobro}"
        else:
            venta.observacion = detalle_cobro

        # Actualizar la caja registradora activa para que el dinero entre al turno actual sin descuadre
        caja_actual = obtener_caja_abierta() or venta.caja
        if caja_actual:
            if venta.caja != caja_actual:
                venta.caja = caja_actual
            if metodo_pago == 'efectivo':
                caja_actual.total_efectivo = (caja_actual.total_efectivo or Decimal('0')) + monto_pago
                caja_actual.save(update_fields=['total_efectivo'])
            else:
                caja_actual.total_transferencias = (caja_actual.total_transferencias or Decimal('0')) + monto_pago
                caja_actual.save(update_fields=['total_transferencias'])

        venta.save()

    if venta.saldo_pendiente == Decimal('0'):
        messages.success(
            request,
            f"Venta #{venta.pk} cambiada a PAGADA exitosamente. Se ingresaron ${monto_pago:,.0f} ({metodo_pago.capitalize()}) a la caja del turno activo para el cuadre final.".replace(',', '.')
        )
    else:
        messages.success(
            request,
            f"Abono de ${monto_pago:,.0f} registrado para la Venta #{venta.pk}. Saldo pendiente restante: ${venta.saldo_pendiente:,.0f}.".replace(',', '.')
        )

    return redirect(redirect_url)


def producto_stock_json(request, pk):
    producto = get_object_or_404(Producto, pk=pk)
    presentaciones = []
    for p in producto.presentaciones.filter(activo=True):
        presentaciones.append({
            'id': p.pk,
            'nombre': p.nombre,
            'unidades': p.cantidad,
            'stock': p.stock_real,
            'precio': float(p.precio_venta or 0)
        })
    precio_base_val = producto.precio_base()
    return JsonResponse({
        'id': producto.pk,
        'nombre': producto.nombre,
        'stock': producto.stock_total,
        'precio': float(precio_base_val) if precio_base_val is not None else 0.0,
        'unidad': 'Und',
        'presentaciones': presentaciones,
    })


# ════════════════════════════════════════
# VENTAS DEL DÍA
# ════════════════════════════════════════

@session_required
def ventas_dia(request):
    hoy = timezone.localdate()
    fecha_inicio_str = request.GET.get('fecha_inicio', '').strip()
    fecha_fin_str = request.GET.get('fecha_fin', '').strip()
    q = request.GET.get('q', '').strip()
    estado = request.GET.get('estado', '').strip().lower()
    metodo = request.GET.get('metodo', '').strip().lower()

    fecha_inicio = hoy
    fecha_fin = hoy

    if fecha_inicio_str:
        try:
            fecha_inicio = datetime.strptime(fecha_inicio_str, '%Y-%m-%d').date()
        except ValueError:
            pass

    if fecha_fin_str:
        try:
            fecha_fin = datetime.strptime(fecha_fin_str, '%Y-%m-%d').date()
        except ValueError:
            pass

    if fecha_inicio_str or fecha_fin_str:
        if fecha_inicio > fecha_fin:
            fecha_fin = fecha_inicio
        start_dt = timezone.make_aware(datetime.combine(fecha_inicio, datetime.min.time()))
        end_dt = timezone.make_aware(datetime.combine(fecha_fin, datetime.max.time()))
        ventas_qs = Venta.objects.filter(fecha__range=(start_dt, end_dt)).order_by('-fecha')
    else:
        start_dt = timezone.make_aware(datetime.combine(hoy, datetime.min.time()))
        end_dt = timezone.make_aware(datetime.combine(hoy, datetime.max.time()))
        caja_abierta = obtener_caja_abierta(hoy)
        if caja_abierta:
            ventas_qs = Venta.objects.filter(
                Q(caja=caja_abierta) | Q(fecha__range=(start_dt, end_dt))
            ).distinct().order_by('-fecha')
        else:
            ventas_qs = Venta.objects.filter(fecha__range=(start_dt, end_dt)).order_by('-fecha')

    if estado == 'pendiente':
        ventas_qs = ventas_qs.filter(saldo_pendiente__gt=0)
    elif estado == 'pagada':
        ventas_qs = ventas_qs.filter(Q(saldo_pendiente__lte=0) | Q(saldo_pendiente__isnull=True))

    if metodo:
        ventas_qs = ventas_qs.filter(metodo_pago__icontains=metodo)

    if q:
        filtro_q = (
            Q(cliente_nombre__icontains=q) |
            Q(vendedor__first_name__icontains=q) |
            Q(vendedor__username__icontains=q) |
            Q(metodo_pago__icontains=q) |
            Q(detalles__producto__nombre__icontains=q)
        )
        if q.isdigit():
            filtro_q |= Q(pk=int(q))
        ventas_qs = ventas_qs.filter(filtro_q).distinct()

    ventas_list = list(ventas_qs.select_related('vendedor').prefetch_related('detalles__producto', 'detalles__presentacion'))
    total_dia = float(sum(v.total_venta for v in ventas_list))
    total_pendiente_dia = float(sum(v.saldo_pendiente or 0 for v in ventas_list))
    total_cobrado_dia = max(0.0, total_dia - total_pendiente_dia)
    ventas_pendientes_count = sum(1 for v in ventas_list if (v.saldo_pendiente or 0) > 0)
    total_productos = sum(det.cantidad for v in ventas_list for det in v.detalles.all())

    # Rendimiento por Franjas Horarias (Mañana 8:00 AM - 12:00 PM, Tarde 12:00 PM - 4:30 PM, Noche 4:30 PM - 6:30 PM)
    total_acumulado_franjas = max(total_dia, 1.0)
    franjas_config = [
        ('manana', 'Mañana', '8:00 AM - 12:00 PM', 'bi-sun-fill', '#ffab00', 'rgba(255,171,0,0.15)', 0, 720),
        ('tarde', 'Tarde', '12:00 PM - 4:30 PM', 'bi-brightness-high-fill', '#4DA8DA', 'rgba(77,168,218,0.15)', 720, 990),
        ('noche', 'Noche', '4:30 PM - 6:30 PM', 'bi-cloud-moon-fill', '#2ed573', 'rgba(46,213,115,0.15)', 990, 1440),
    ]

    franjas_horarias_resumen = []
    max_monto_franja = -1.0
    hora_pico_nombre = 'Sin ventas'

    for key, label, sublabel, icon, color, bg, m_ini, m_fin in franjas_config:
        ventas_franja = [
            v for v in ventas_list 
            if v.fecha and m_ini <= (timezone.localtime(v.fecha).hour * 60 + timezone.localtime(v.fecha).minute) < m_fin
        ]
        monto_f = sum(
            float(v.total_venta or 0) for v in ventas_list 
            if v.fecha and m_ini <= (timezone.localtime(v.fecha).hour * 60 + timezone.localtime(v.fecha).minute) < m_fin
        )
        cant_f = len(ventas_franja)
        pct_f = round((monto_f / total_acumulado_franjas * 100), 1) if total_dia > 0 else 0.0

        if monto_f > max_monto_franja and monto_f > 0:
            max_monto_franja = monto_f
            hora_pico_nombre = f"{label} ({sublabel})"

        franjas_horarias_resumen.append({
            'key': key,
            'label': label,
            'sublabel': sublabel,
            'icon': icon,
            'color': color,
            'badge_bg': bg,
            'monto': monto_f,
            'cantidad': cant_f,
            'porcentaje': pct_f,
            'porcentaje_css': f"{pct_f:.1f}".replace(',', '.'),
        })

    # Ranking de productos más vendidos
    prods_map = {}
    for v in ventas_list:
        for det in v.detalles.all():
            p_id = None
            p_nombre = 'Producto'
            if det.producto:
                p_id = f"p_{det.producto.pk}"
                p_nombre = det.producto.nombre
            elif det.presentacion:
                p_id = f"pres_{det.presentacion.pk}"
                p_nombre = det.presentacion.nombre
            else:
                continue

            if p_id not in prods_map:
                prods_map[p_id] = {
                    'nombre': p_nombre,
                    'cantidad': 0,
                    'recaudo': 0.0,
                }
            cant_item = det.cantidad or 0
            subt_val = float(det.subtotal_val or (det.subtotal() if callable(getattr(det, 'subtotal', None)) else (cant_item * float(det.precio_unitario or 0))))
            prods_map[p_id]['cantidad'] += cant_item
            prods_map[p_id]['recaudo'] += subt_val

    productos_top = sorted(prods_map.values(), key=lambda x: x['cantidad'], reverse=True)[:8]

    max_cant_top = productos_top[0]['cantidad'] if productos_top else 1
    for i, p in enumerate(productos_top, start=1):
        p['posicion'] = i
        p['porcentaje'] = round((p['cantidad'] / total_productos * 100), 1) if total_productos > 0 else 0
        p['relativo'] = round((p['cantidad'] / max_cant_top * 100), 1) if max_cant_top > 0 else 0
        p['porcentaje_css'] = f"{p['porcentaje']:.1f}".replace(',', '.')
        p['relativo_css'] = f"{p['relativo']:.1f}".replace(',', '.')

    caja_abierta = obtener_caja_abierta(hoy)
    ultimo_cierre = Caja.objects.order_by('-fecha_hora').first()
    _tiene_prev, base_dejada_anterior = obtener_base_dejada_anterior()

    # Ventas Tope del Día (Mayores transacciones individuales del día)
    ventas_sorted = sorted(ventas_list, key=lambda v: float(v.total_venta or 0), reverse=True)[:4]
    colores_top = ['#38bdf8', '#2ed573', '#a855f7', '#fbbf24']
    ventas_tope_data = []
    total_base_dia = max(total_dia, 1.0)
    for idx, v in enumerate(ventas_sorted):
        monto_v = float(v.total_venta or 0)
        pct_v = round((monto_v / total_base_dia * 100), 1) if total_dia > 0 else 0.0
        r_val = 38 - (idx * 11)  # concentric rings: 38, 27, 16, ...
        c_val = 2 * 3.14159265 * r_val
        dash_offset = c_val - (c_val * (pct_v / 100.0))
        
        cliente_nombre = 'Consumidor final'
        if getattr(v, 'cliente_nombre', None):
            cliente_nombre = v.cliente_nombre
        elif getattr(v, 'cliente', None) and getattr(v.cliente, 'nombre', None):
            cliente_nombre = v.cliente.nombre
        elif getattr(v, 'usuario', None) and getattr(v.usuario, 'nombre', None):
            cliente_nombre = f"{v.usuario.nombre} {getattr(v.usuario, 'apellido', '')}".strip()

        ventas_tope_data.append({
            'codigo': getattr(v, 'codigo_venta', v.pk),
            'monto': monto_v,
            'porcentaje': pct_v,
            'color': colores_top[idx % len(colores_top)],
            'r': r_val,
            'c': round(c_val, 2),
            'dash_offset': round(dash_offset, 2),
            'cliente': cliente_nombre,
            'metodo_pago': getattr(v, 'metodo_pago', 'Efectivo') or 'Efectivo',
        })

    return render(request, 'ventas/ventas_dia.html', {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
            {'nombre': 'Ventas del día', 'url': reverse('ventas_dia')},
        ],
        'ventas': ventas_list,
        'total_dia': total_dia,
        'total_pendiente_dia': total_pendiente_dia,
        'total_cobrado_dia': total_cobrado_dia,
        'ventas_pendientes_count': ventas_pendientes_count,
        'total_productos': total_productos,
        'hoy': hoy,
        'fecha_inicio': fecha_inicio.strftime('%Y-%m-%d'),
        'fecha_fin': fecha_fin.strftime('%Y-%m-%d'),
        'q': q,
        'estado': estado,
        'metodo': metodo,
        'franjas_horarias_resumen': franjas_horarias_resumen,
        'hora_pico_nombre': hora_pico_nombre,
        'productos_top': productos_top,
        'ventas_tope_data': ventas_tope_data,
        'caja_abierta': caja_abierta,
        'ultimo_cierre': ultimo_cierre,
        'base_dejada_anterior': base_dejada_anterior,
    })


# ════════════════════════════════════════
# CAJA — APERTURA Y CIERRE
# ════════════════════════════════════════

def _construir_turnos_caja():
    cajas_asc = list(Caja.objects.all().order_by('fecha_hora'))
    turnos = []
    turnos_dict_for_js = {}

    for i, item in enumerate(cajas_asc):
        inicio_turno = item.fecha_hora
        if i < len(cajas_asc) - 1:
            fin_turno = cajas_asc[i+1].fecha_hora
        else:
            fin_turno = timezone.now()

        # Obtener ventas asociadas al turno (por FK o por intervalo de fecha)
        ventas_turno = Venta.objects.filter(
            Q(caja=item) | (Q(fecha__gte=inicio_turno) & Q(fecha__lte=fin_turno))
        ).distinct()

        total_ventas_turno = Decimal('0')
        cant_ventas = ventas_turno.count()

        pago_efectivo = Decimal('0')
        pago_tarjeta = Decimal('0')
        pago_transferencia = Decimal('0')
        pago_nequi = Decimal('0')
        pago_daviplata = Decimal('0')

        for v in ventas_turno:
            monto_v = Decimal(str(v.total_con_descuento if (v.total_con_descuento and v.total_con_descuento > 0) else (v.total_venta or 0)))
            total_ventas_turno += monto_v

            pe = Decimal(str(v.pago_efectivo or 0))
            pt = Decimal(str(v.pago_tarjeta or 0))
            ptr = Decimal(str(v.pago_transferencia or 0))
            pn = Decimal(str(v.pago_nequi or 0))
            pd = Decimal(str(v.pago_daviplata or 0))

            if pe > 0 or pt > 0 or ptr > 0 or pn > 0 or pd > 0:
                pago_efectivo += pe
                pago_tarjeta += pt
                pago_transferencia += ptr
                pago_nequi += pn
                pago_daviplata += pd
            else:
                mp = (v.metodo_pago or 'efectivo').lower()
                if 'efectivo' in mp:
                    pago_efectivo += monto_v
                elif 'tarjeta' in mp:
                    pago_tarjeta += monto_v
                elif 'nequi' in mp:
                    pago_nequi += monto_v
                elif 'daviplata' in mp:
                    pago_daviplata += monto_v
                else:
                    pago_transferencia += monto_v

        # Productos top en este turno
        detalles_turno = DetalleVenta.objects.filter(venta__in=ventas_turno).select_related('producto', 'presentacion')
        productos_dict = {}
        for d in detalles_turno:
            p_nombre = d.producto.nombre if d.producto else (d.presentacion.nombre if d.presentacion else 'Producto Sin Nombre')
            cant = d.cantidad or 0
            subt = float((d.cantidad or 0) * (d.precio_unitario or 0)) if hasattr(d, 'precio_unitario') else float(d.subtotal() if callable(getattr(d, 'subtotal', None)) else 0)

            if p_nombre not in productos_dict:
                productos_dict[p_nombre] = {'nombre': p_nombre, 'cantidad': 0, 'total': 0.0}
            productos_dict[p_nombre]['cantidad'] += cant
            productos_dict[p_nombre]['total'] += subt

        total_cant_prods = sum(p['cantidad'] for p in productos_dict.values())
        productos_top_turno = sorted(productos_dict.values(), key=lambda x: x['cantidad'], reverse=True)[:5]

        max_cant_prod = productos_top_turno[0]['cantidad'] if productos_top_turno else 1
        for pos, p in enumerate(productos_top_turno, start=1):
            p['posicion'] = pos
            p['porcentaje_total'] = round((p['cantidad'] / total_cant_prods * 100), 1) if total_cant_prods > 0 else 0
            p['porcentaje_relativo'] = round((p['cantidad'] / max_cant_prod * 100), 1) if max_cant_prod > 0 else 0

        # Estado del turno
        es_cerrado = '[CERRADO]' in (item.observacion or '')
        es_ultimo = (i == len(cajas_asc) - 1)
        estado_label = 'CERRADO' if es_cerrado else ('ACTIVO' if es_ultimo else 'FINALIZADO')

        # Operador
        operador_nombre = None
        if isinstance(item.denominaciones, dict):
            operador_nombre = item.denominaciones.get('operador')
        if not operador_nombre and item.usuario:
            operador_nombre = getattr(item.usuario, 'nombre', None) or item.usuario.get_full_name() or item.usuario.username or str(item.usuario.documento_usuario or '')
        if not operador_nombre:
            operador_nombre = 'Administrador / Sistema'

        monto_base_val = float(item.monto_base or 0)
        total_ventas_val = float(total_ventas_turno)
        monto_total_acumulado = monto_base_val + total_ventas_val

        pct_base = round((monto_base_val / monto_total_acumulado * 100), 1) if monto_total_acumulado > 0 else (100.0 if monto_base_val > 0 else 0.0)
        pct_generado = round((total_ventas_val / monto_total_acumulado * 100), 1) if monto_total_acumulado > 0 else 0.0

        pct_efectivo = round((float(pago_efectivo) / total_ventas_val * 100), 1) if total_ventas_val > 0 else 0.0
        pct_nequi = round((float(pago_nequi) / total_ventas_val * 100), 1) if total_ventas_val > 0 else 0.0
        pct_daviplata = round((float(pago_daviplata) / total_ventas_val * 100), 1) if total_ventas_val > 0 else 0.0
        pct_tarjeta = round((float(pago_tarjeta) / total_ventas_val * 100), 1) if total_ventas_val > 0 else 0.0
        pct_transferencia = round((float(pago_transferencia) / total_ventas_val * 100), 1) if total_ventas_val > 0 else 0.0

        ventas_turno_list = list(
            ventas_turno.select_related('vendedor').prefetch_related('detalles__producto', 'detalles__presentacion').order_by('-fecha')[:100]
        )

        total_pendiente_turno = Decimal(str(sum(v.saldo_pendiente or 0 for v in ventas_turno_list)))
        total_cobrado_turno = max(Decimal('0'), total_ventas_turno - total_pendiente_turno)
        ventas_pendientes_turno_count = sum(1 for v in ventas_turno_list if (v.saldo_pendiente or 0) > 0)

        # Base dejada para el siguiente turno
        base_siguiente = Decimal('0')
        if isinstance(item.denominaciones, dict) and item.denominaciones.get('monto_base_siguiente') is not None:
            try:
                base_siguiente = Decimal(str(item.denominaciones.get('monto_base_siguiente')))
                if base_siguiente < 0 or base_siguiente > MAX_MONTO_CAJA:
                    base_siguiente = Decimal('0')
            except Exception:
                base_siguiente = Decimal('0')
        elif es_cerrado and item.total_efectivo is not None and item.total_retirado is not None:
            base_siguiente = max(Decimal('0'), (item.total_efectivo or Decimal('0')) - (item.total_retirado or Decimal('0')))
        elif i < len(cajas_asc) - 1:
            base_siguiente = cajas_asc[i+1].monto_base or Decimal('0')

        turno_dict = {
            'id': item.codigo_caja,
            'caja_obj': item,
            'fecha_inicio': inicio_turno,
            'fecha_fin': fin_turno if es_cerrado or not es_ultimo else None,
            'monto_base': item.monto_base or Decimal('0'),
            'total_ventas': total_ventas_turno,
            'total_pendiente': total_pendiente_turno,
            'total_cobrado': total_cobrado_turno,
            'ventas_pendientes_count': ventas_pendientes_turno_count,
            'monto_total_acumulado': Decimal(str(monto_total_acumulado)),
            'pct_base': pct_base,
            'pct_generado': pct_generado,
            'cant_ventas': cant_ventas,
            'total_efectivo_arqueo': item.total_efectivo or Decimal('0'),
            'total_transferencias_arqueo': item.total_transferencias or Decimal('0'),
            'total_retirado': item.total_retirado or Decimal('0'),
            'base_siguiente': base_siguiente,
            'total_contado_cierre': item.total_efectivo or Decimal('0'),
            'pago_efectivo': pago_efectivo,
            'pago_tarjeta': pago_tarjeta,
            'pago_transferencia': pago_transferencia,
            'pago_nequi': pago_nequi,
            'pago_daviplata': pago_daviplata,
            'pct_efectivo': pct_efectivo,
            'pct_nequi': pct_nequi,
            'pct_daviplata': pct_daviplata,
            'pct_tarjeta': pct_tarjeta,
            'pct_transferencia': pct_transferencia,
            'productos_top': productos_top_turno,
            'ventas': ventas_turno_list,
            'denominaciones': item.denominaciones or {},
            'observacion': (item.observacion or '').replace('[CERRADO]', '').strip(),
            'operador': operador_nombre,
            'estado': estado_label,
            'es_cerrado': es_cerrado,
        }

        turnos.append(turno_dict)

        # Copia JSON para el modal interactivo
        turnos_dict_for_js[str(item.codigo_caja)] = {
            'id': item.codigo_caja,
            'fecha_inicio': inicio_turno.strftime('%d/%m/%Y %I:%M %p') if inicio_turno else '',
            'fecha_fin': fin_turno.strftime('%d/%m/%Y %I:%M %p') if (es_cerrado or not es_ultimo) and fin_turno else ('En Curso' if es_ultimo and not es_cerrado else ''),
            'monto_base': float(item.monto_base or 0),
            'total_ventas': float(total_ventas_turno),
            'total_pendiente': float(total_pendiente_turno),
            'total_cobrado': float(total_cobrado_turno),
            'ventas_pendientes_count': ventas_pendientes_turno_count,
            'monto_total_acumulado': float(monto_total_acumulado),
            'pct_base': pct_base,
            'pct_generado': pct_generado,
            'cant_ventas': cant_ventas,
            'total_efectivo_arqueo': float(item.total_efectivo or 0),
            'total_transferencias_arqueo': float(item.total_transferencias or 0),
            'total_retirado': float(item.total_retirado or 0),
            'base_siguiente': float(base_siguiente),
            'total_contado_cierre': float(item.total_efectivo or 0),
            'pago_efectivo': float(pago_efectivo),
            'pago_tarjeta': float(pago_tarjeta),
            'pago_transferencia': float(pago_transferencia),
            'pago_nequi': float(pago_nequi),
            'pago_daviplata': float(pago_daviplata),
            'pct_efectivo': pct_efectivo,
            'pct_nequi': pct_nequi,
            'pct_daviplata': pct_daviplata,
            'pct_tarjeta': pct_tarjeta,
            'pct_transferencia': pct_transferencia,
            'productos_top': productos_top_turno,
            'denominaciones': item.denominaciones or {},
            'observacion': (item.observacion or '').replace('[CERRADO]', '').strip(),
            'operador': operador_nombre,
            'estado': estado_label
        }

    turnos.reverse()
    return turnos, turnos_dict_for_js


def _filtrar_turnos_caja(turnos, request):
    q = (request.GET.get('q') or '').strip().lower()
    estado = (request.GET.get('estado') or '').strip().upper()
    fecha_inicio = (request.GET.get('fecha_inicio') or '').strip()
    fecha_fin = (request.GET.get('fecha_fin') or '').strip()

    fi_date = None
    ff_date = None
    if fecha_inicio:
        try:
            fi_date = datetime.strptime(fecha_inicio, '%Y-%m-%d').date()
        except ValueError:
            fi_date = None
    if fecha_fin:
        try:
            ff_date = datetime.strptime(fecha_fin, '%Y-%m-%d').date()
        except ValueError:
            ff_date = None

    filtrados = []
    for t in turnos:
        if estado and (t.get('estado') or '').upper() != estado:
            continue

        dt_ini = t.get('fecha_inicio')
        if dt_ini:
            try:
                d_ini = timezone.localtime(dt_ini).date() if timezone.is_aware(dt_ini) else dt_ini.date()
            except Exception:
                d_ini = dt_ini.date()
            if fi_date and d_ini < fi_date:
                continue
            if ff_date and d_ini > ff_date:
                continue

        if q:
            fecha_txt = dt_ini.strftime('%d/%m/%Y %I:%M %p') if dt_ini else ''
            haystack = f"#{t['id']} {t['id']} {t['operador']} {t['estado']} {t.get('observacion', '')} {fecha_txt}".lower()
            if q not in haystack:
                continue

        filtrados.append(t)

    return filtrados, {
        'q': (request.GET.get('q') or '').strip(),
        'estado_filtro': (request.GET.get('estado') or '').strip().upper(),
        'fecha_inicio': fecha_inicio,
        'fecha_fin': fecha_fin,
    }


def _datos_export_caja(request):
    from app.views.metodo_de_pago.views import _fmt_cop, _fmt_fecha_mp

    turnos_todos, _ = _construir_turnos_caja()
    turnos_filtrados, _filtros = _filtrar_turnos_caja(turnos_todos, request)

    total_vendido = Decimal('0')
    total_en_caja = Decimal('0')
    total_base_sig = Decimal('0')
    filas = []

    for t in turnos_filtrados:
        est = (t.get('estado') or '').upper()
        est_label = 'Activo' if est == 'ACTIVO' else ('Cerrado' if est == 'CERRADO' else 'Finalizado')
        cierre_txt = _fmt_fecha_mp(t['fecha_fin']) if t.get('fecha_fin') else 'En curso'

        vendido = Decimal(str(t.get('total_ventas') or 0))
        acumulado = Decimal(str(t.get('monto_total_acumulado') or 0))
        base_ini = Decimal(str(t.get('monto_base') or 0))
        base_sig = Decimal(str(t.get('base_siguiente') or 0))

        total_vendido += vendido
        total_en_caja += acumulado
        total_base_sig += base_sig

        filas.append({
            'celdas': [
                f"#{t['id']}",
                est_label,
                _fmt_fecha_mp(t.get('fecha_inicio')),
                cierre_txt,
                t.get('operador') or 'Administrador / Sistema',
                _fmt_cop(base_ini),
                f"{_fmt_cop(vendido)} ({t.get('cant_ventas', 0)}v)",
                _fmt_cop(acumulado),
                _fmt_cop(base_sig),
            ],
            'estado_ok': est == 'ACTIVO',
            'col_estado': 1,
            'col_bold': 4,
            'cols_izq': (4,),
            'col_num': 7,
            'cols_num': (5, 6, 7, 8),
        })

    resumen = (
        f"Total: {len(filas)} turnos   ·   "
        f"Vendido: {_fmt_cop(total_vendido)}   ·   "
        f"Total en caja: {_fmt_cop(total_en_caja)}   ·   "
        f"Base siguiente: {_fmt_cop(total_base_sig)}"
    )
    return {
        'titulo': 'Reporte de Control de Caja',
        'hoja': 'Control de Caja',
        'prefijo': 'control_caja',
        'encabezados': [
            '# Turno', 'Estado', 'Apertura', 'Cierre', 'Operador',
            'Base Inicial', 'Vendido', 'Total en Caja', 'Base Siguiente',
        ],
        'anchos_xl': [11, 14, 21, 21, 24, 16, 20, 17, 16],
        'anchos_pdf': [48, 72, 102, 102, 118, 78, 96, 84, 80],
        'anchos_word': [900, 1250, 1750, 1750, 2150, 1400, 1650, 1450, 1300],
        'filas': filas,
        'resumen': resumen,
        'vacio': 'No hay turnos de caja para mostrar con los filtros seleccionados.',
    }


@session_required
def exportar_caja_excel(request):
    from app.views.metodo_de_pago.views import _render_excel_corporativo
    return _render_excel_corporativo(_datos_export_caja(request))


@session_required
def exportar_caja_pdf(request):
    from app.views.metodo_de_pago.views import _render_pdf_corporativo
    return _render_pdf_corporativo(_datos_export_caja(request))


@session_required
def exportar_caja_word(request):
    from app.views.metodo_de_pago.views import _render_word_corporativo
    return _render_word_corporativo(_datos_export_caja(request))


@session_required
def exportar_caja_imprimir(request):
    from app.views.metodo_de_pago.views import _render_imprimir_corporativo
    return _render_imprimir_corporativo(_datos_export_caja(request))


@session_required
def caja(request):
    turnos_todos, turnos_dict_for_js = _construir_turnos_caja()
    turnos, filtros_caja = _filtrar_turnos_caja(turnos_todos, request)

    total_turnos = len(turnos)
    turno_activo = next((t for t in turnos_todos if t['estado'] == 'ACTIVO'), None)
    caja_abierta = obtener_caja_abierta()
    ultimo_cierre = Caja.objects.order_by('-fecha_hora').first()
    ventas_totales_historicas = sum(t['total_ventas'] for t in turnos_todos)
    total_vendido_filtrado = sum((t['total_ventas'] for t in turnos), Decimal('0'))
    promedio_base = (sum(t['monto_base'] for t in turnos_todos) / len(turnos_todos)) if turnos_todos else 0

    _tiene_prev_caja, base_dejada_anterior = obtener_base_dejada_anterior()

    # Total que hay en caja activo: lo que se dejó de base + lo que se ha vendido
    total_en_caja_activo = Decimal('0')
    total_efectivo_caja_activo = Decimal('0')
    if turno_activo:
        total_en_caja_activo = Decimal(str(turno_activo['monto_total_acumulado']))
        total_efectivo_caja_activo = (turno_activo['monto_base'] or Decimal('0')) + (turno_activo['pago_efectivo'] or Decimal('0'))

    # Totales del día para la barra de estado superior unificada
    hoy = timezone.localdate()
    ventas_hoy = Venta.objects.filter(fecha__date=hoy)
    total_dia = sum(Decimal(str(v.total_con_descuento if (v.total_con_descuento and v.total_con_descuento > 0) else (v.total_venta or 0))) for v in ventas_hoy)
    total_pendiente_dia = sum(Decimal(str(v.saldo_pendiente or 0)) for v in ventas_hoy)
    total_cobrado_dia = max(Decimal('0'), total_dia - total_pendiente_dia)

    return render(request, 'ventas/caja.html', {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
            {'nombre': 'Control de caja', 'url': reverse('caja')},
        ],
        'turnos': turnos,
        'turnos_js': json.dumps(turnos_dict_for_js),
        'total_turnos': total_turnos,
        'turno_activo': turno_activo,
        'caja_abierta': caja_abierta,
        'ultimo_cierre': ultimo_cierre,
        'base_dejada_anterior': base_dejada_anterior,
        'total_en_caja_activo': total_en_caja_activo,
        'total_efectivo_caja_activo': total_efectivo_caja_activo,
        'total_dia': total_dia,
        'total_pendiente_dia': total_pendiente_dia,
        'total_cobrado_dia': total_cobrado_dia,
        'ventas_totales_historicas': ventas_totales_historicas,
        'total_vendido_filtrado': total_vendido_filtrado,
        'promedio_base': promedio_base,
        'q': filtros_caja['q'],
        'estado_filtro': filtros_caja['estado_filtro'],
        'fecha_inicio': filtros_caja['fecha_inicio'],
        'fecha_fin': filtros_caja['fecha_fin'],
        'billetes_denom': BILLETES_DENOM,
        'monedas_denom': MONEDAS_DENOM,
    })


def obtener_usuario_actual(request):
    UserModel = get_user_model()
    vendedor = None
    if hasattr(request, 'user') and request.user and request.user.is_authenticated:
        if isinstance(request.user, UserModel):
            vendedor = request.user
        else:
            try:
                vendedor = UserModel.objects.get(pk=request.user.pk)
            except Exception:
                pass

    if not vendedor and request.session.get('usuario_id'):
        vendedor = UserModel.objects.filter(pk=request.session.get('usuario_id')).first()

    if not vendedor:
        vendedor = UserModel.objects.first()

    return vendedor


def obtener_usuario_caja(request):
    """
    Retorna la instancia de app.models.Usuario requerida por la FK 'documento_usuario' del modelo Caja.
    Busca por identificación, documento, correo o toma/crea el primer registro disponible.
    """
    u_auth = obtener_usuario_actual(request)
    ident = (
        getattr(u_auth, 'identificacion', None)
        or getattr(u_auth, 'documento', None)
        or getattr(u_auth, 'username', None)
        or (str(request.session.get('usuario_id')) if request.session.get('usuario_id') else None)
    )
    correo = getattr(u_auth, 'email', None) or getattr(u_auth, 'correo', None)

    app_user = None
    if ident:
        app_user = Usuario.objects.filter(documento=ident).first()
    if not app_user and correo:
        app_user = Usuario.objects.filter(correo=correo).first()
    if not app_user and ident:
        app_user = Usuario.objects.filter(nombre__iexact=ident).first()
    if not app_user:
        app_user = Usuario.objects.first()

    if not app_user:
        doc_default = str(ident or '1')
        app_user, _ = Usuario.objects.get_or_create(
            documento=doc_default,
            defaults={
                'nombre': getattr(u_auth, 'first_name', '') or getattr(u_auth, 'username', 'Admin') or 'Admin',
                'apellido': getattr(u_auth, 'last_name', '') or 'Sistema',
                'correo': correo or 'admin@cys.com',
                'tipo_identificacion': 'CC',
                'rol': 'admin',
                'estado': 'activo',
            }
        )
    return app_user


MAX_BASE_APERTURA_SIN_ANTERIOR = Decimal('5000000')


MAX_MONTO_CAJA = Decimal('999999999')


def obtener_base_dejada_anterior():
    """
    Retorna (tiene_cierre_anterior, base_dejada) del último turno cerrado.
    Se usa para exigir que la apertura del siguiente turno coincida exactamente
    con la base que se reservó al cerrar el turno anterior.
    """
    ultimo_cerrado = Caja.objects.filter(observacion__icontains='[CERRADO]').order_by('-codigo_caja').first()
    if not ultimo_cerrado:
        return False, Decimal('0')

    if isinstance(ultimo_cerrado.denominaciones, dict) and ultimo_cerrado.denominaciones.get('monto_base_siguiente') is not None:
        try:
            val = Decimal(str(ultimo_cerrado.denominaciones.get('monto_base_siguiente')))
            if val < 0 or val > MAX_MONTO_CAJA:
                return False, Decimal('0')
            return True, val
        except Exception:
            return False, Decimal('0')

    if ultimo_cerrado.total_efectivo is not None and ultimo_cerrado.total_retirado is not None:
        val = max(
            Decimal('0'),
            (ultimo_cerrado.total_efectivo or Decimal('0')) - (ultimo_cerrado.total_retirado or Decimal('0')),
        )
        if val > MAX_MONTO_CAJA:
            return False, Decimal('0')
        return True, val

    val = max(Decimal('0'), ultimo_cerrado.monto_base or Decimal('0'))
    if val > MAX_MONTO_CAJA:
        return False, Decimal('0')
    return True, val


@csrf_exempt
@session_required
def apertura_caja(request):
    if request.method != 'POST':
        return JsonResponse({'ok': False, 'error': 'Método no permitido.'}, status=405)

    try:
        data = json.loads(request.body.decode('utf-8'))
    except Exception as e:
        return JsonResponse({'ok': False, 'error': f'JSON inválido: {str(e)}'}, status=400)

    # 1. Validar formato y valores de las denominaciones contadas
    denoms = data.get('denominaciones', {}) or {}
    if not isinstance(denoms, dict):
        return JsonResponse({'ok': False, 'error': 'El formato de denominaciones es erróneo.'}, status=400)

    suma_denoms = Decimal('0')
    for k, v in denoms.items():
        if k == 'operador':
            continue
        try:
            denom_int = int(k)
            val_int = int(v)
            if val_int < 0:
                return JsonResponse({'ok': False, 'error': f'No se permiten cantidades negativas en el conteo (denominación ${k}).'}, status=400)
            if val_int > 5000:
                return JsonResponse({'ok': False, 'error': f'Cantidad demasiado alta en la denominación ${k}.'}, status=400)
            if denom_int > 0 and val_int > 0:
                suma_denoms += Decimal(denom_int) * Decimal(val_int)
        except (ValueError, TypeError):
            return JsonResponse({'ok': False, 'error': f'Se ingresó un dato erróneo en la denominación ${k}. Debe ser un número entero.'}, status=400)

    # 2. Validar monto base
    monto_base_raw = data.get('monto_base', None)
    if monto_base_raw is None:
        monto_base_raw = data.get('monto_contado', None)

    if monto_base_raw is None:
        return JsonResponse({'ok': False, 'error': 'No se proporcionó el monto base de apertura.'}, status=400)

    try:
        monto_base = float(monto_base_raw)
        if math.isnan(monto_base) or math.isinf(monto_base):
            return JsonResponse({'ok': False, 'error': 'El monto base contiene un valor numérico erróneo.'}, status=400)
        if monto_base < 0:
            return JsonResponse({'ok': False, 'error': 'No se permite abrir la caja con un monto base negativo. Corrija los valores ingresados.'}, status=400)
    except (TypeError, ValueError):
        return JsonResponse({'ok': False, 'error': 'El monto base contiene datos erróneos no numéricos.'}, status=400)

    # 3. Validar contra la base dejada en el turno anterior (o tope máximo si es primera apertura)
    monto_base_dec = Decimal(str(round(monto_base)))
    tiene_anterior, base_anterior = obtener_base_dejada_anterior()
    if tiene_anterior and base_anterior > 0:
        base_fmt = "$" + f"{base_anterior:,.0f}".replace(",", ".")
        ing_fmt = "$" + f"{monto_base_dec:,.0f}".replace(",", ".")
        if monto_base_dec > base_anterior:
            return JsonResponse({
                'ok': False,
                'error': f'El monto ingresado ({ing_fmt}) supera la base dejada en el turno anterior ({base_fmt}). Solo puedes abrir la caja con exactamente {base_fmt}.',
            }, status=400)
        if monto_base_dec < base_anterior:
            return JsonResponse({
                'ok': False,
                'error': f'El monto ingresado ({ing_fmt}) es menor a la base dejada en el turno anterior ({base_fmt}). Debe coincidir exactamente con {base_fmt}.',
            }, status=400)
        if suma_denoms > 0 and suma_denoms != base_anterior:
            return JsonResponse({
                'ok': False,
                'error': f'La suma de billetes y monedas debe coincidir exactamente con la base dejada en el turno anterior ({base_fmt}).',
            }, status=400)
    elif monto_base_dec > MAX_BASE_APERTURA_SIN_ANTERIOR:
        max_fmt = "$" + f"{MAX_BASE_APERTURA_SIN_ANTERIOR:,.0f}".replace(",", ".")
        return JsonResponse({
            'ok': False,
            'error': f'La base inicial no puede superar el máximo permitido ({max_fmt}).',
        }, status=400)

    vendedor = obtener_usuario_actual(request)
    usuario_operador = obtener_usuario_caja(request)
    observacion_clean = (data.get('observacion', '') or '').replace('[CERRADO]', '').strip()
    if vendedor:
        denoms['operador'] = getattr(vendedor, 'nombre', None) or vendedor.get_full_name() or vendedor.username
    elif usuario_operador:
        denoms['operador'] = usuario_operador.nombre

    try:
        caja_existente = obtener_caja_abierta()
        if caja_existente:
            caja_existente.monto_base = Decimal(str(monto_base))
            caja_existente.observacion = observacion_clean
            caja_existente.denominaciones = denoms
            if not caja_existente.usuario and usuario_operador:
                caja_existente.usuario = usuario_operador
            caja_existente.save()
            codigo_caja = caja_existente.codigo_caja
        else:
            nueva_caja = Caja.objects.create(
                fecha_hora=timezone.now(),
                monto_base=Decimal(str(monto_base)),
                total_efectivo=Decimal('0'),
                total_transferencias=Decimal('0'),
                total_retirado=Decimal('0'),
                observacion=observacion_clean,
                denominaciones=denoms,
                usuario=usuario_operador,
            )
            codigo_caja = nueva_caja.codigo_caja

        # Sincronización relacional con AperturaCaja para hoy
        try:
            ap_hoy = AperturaCaja.objects.filter(fecha=timezone.localdate()).first()
            if not ap_hoy:
                AperturaCaja.objects.create(
                    fecha=timezone.localdate(),
                    monto_base=Decimal(str(monto_base)),
                    usuario=vendedor if (vendedor and hasattr(vendedor, 'pk')) else None,
                    observacion=observacion_clean,
                    denominaciones=denoms,
                )
        except Exception:
            pass

        return JsonResponse({'ok': True, 'monto_base': monto_base, 'codigo_caja': codigo_caja})
    except Exception as e:
        return JsonResponse({'ok': False, 'error': f'Error al guardar apertura: {str(e)}'}, status=500)


@csrf_exempt
@session_required
def cierre_caja(request):
    if request.method != 'POST':
        return JsonResponse({'ok': False, 'error': 'Método no permitido.'}, status=405)

    try:
        data = json.loads(request.body.decode('utf-8'))
    except Exception as e:
        return JsonResponse({'ok': False, 'error': f'JSON inválido: {str(e)}'}, status=400)

    caja_reg = obtener_caja_abierta()
    if not caja_reg:
        return JsonResponse({'ok': False, 'error': 'No hay un turno de caja abierto para cerrar.'}, status=400)

    # Validar denominaciones de cierre si vienen
    denoms = data.get('denominaciones', {}) or {}
    if isinstance(denoms, dict):
        for k, v in denoms.items():
            if k == 'operador':
                continue
            try:
                val_int = int(v)
                if val_int < 0:
                    return JsonResponse({'ok': False, 'error': f'No se permiten cantidades negativas en el conteo de cierre (${k}).'}, status=400)
                if val_int > 5000:
                    return JsonResponse({'ok': False, 'error': f'Cantidad demasiado alta en la denominación ${k} (máximo 5.000).'}, status=400)
            except (ValueError, TypeError):
                return JsonResponse({'ok': False, 'error': f'Se ingresó un dato erróneo en la denominación ${k}.'}, status=400)

    try:
        total_contado = float(data.get('total_contado', 0))
        total_retirado = float(data.get('total_retirado', 0))
        base_sig = float(data.get('monto_base_siguiente', 0))
        if (math.isnan(total_contado) or math.isnan(total_retirado) or math.isnan(base_sig) or
                math.isinf(total_contado) or math.isinf(total_retirado) or math.isinf(base_sig)):
            return JsonResponse({'ok': False, 'error': 'Los valores numéricos de cierre contienen datos erróneos.'}, status=400)
        if total_contado < 0 or total_retirado < 0 or base_sig < 0:
            return JsonResponse({'ok': False, 'error': 'No se permiten valores negativos en el arqueo o cierre de caja.'}, status=400)
        max_f = float(MAX_MONTO_CAJA)
        if total_contado > max_f or total_retirado > max_f:
            return JsonResponse({'ok': False, 'error': 'El monto ingresado supera el límite permitido ($999.999.999).'}, status=400)
        if base_sig > float(MAX_BASE_APERTURA_SIN_ANTERIOR):
            max_base_fmt = "$" + f"{MAX_BASE_APERTURA_SIN_ANTERIOR:,.0f}".replace(",", ".")
            return JsonResponse({'ok': False, 'error': f'La base para el siguiente turno no puede superar {max_base_fmt}.'}, status=400)
    except (TypeError, ValueError):
        return JsonResponse({'ok': False, 'error': 'Los montos de cierre contienen datos erróneos.'}, status=400)

    try:
        # Calcular total de transferencias / electrónico del turno
        ventas_turno = Venta.objects.filter(caja=caja_reg)
        tot_trans = Decimal('0')
        for v in ventas_turno:
            pe = Decimal(str(v.pago_efectivo or 0))
            tot_v = Decimal(str(v.total_con_descuento or v.total_venta or 0))
            if v.pago_transferencia or v.pago_nequi or v.pago_daviplata or v.pago_tarjeta:
                tot_trans += Decimal(str((v.pago_transferencia or 0) + (v.pago_nequi or 0) + (v.pago_daviplata or 0) + (v.pago_tarjeta or 0)))
            elif pe < tot_v:
                tot_trans += (tot_v - pe)

        caja_reg.total_transferencias = tot_trans
        caja_reg.total_efectivo = Decimal(str(total_contado))
        caja_reg.total_retirado = Decimal(str(total_retirado))
        obs = (caja_reg.observacion or '').strip()
        if '[CERRADO]' not in obs:
            caja_reg.observacion = (obs + ' [CERRADO]').strip()

        denoms['monto_base_siguiente'] = base_sig
        denoms['total_retirado'] = total_retirado
        denoms['total_contado'] = total_contado
        caja_reg.denominaciones = denoms
        if not caja_reg.usuario:
            caja_reg.usuario = obtener_usuario_caja(request)
        caja_reg.save()

        # Sincronización relacional con CierreCaja si existe AperturaCaja para hoy
        try:
            ap_hoy = AperturaCaja.objects.filter(fecha=caja_reg.fecha_hora.date()).first()
            if ap_hoy and not hasattr(ap_hoy, 'cierre'):
                CierreCaja.objects.get_or_create(
                    fecha=caja_reg.fecha_hora.date(),
                    defaults={
                        'apertura': ap_hoy,
                        'total_contado': Decimal(str(total_contado)),
                        'monto_base_siguiente': Decimal(str(base_sig)),
                        'total_retirado': Decimal(str(total_retirado)),
                        'denominaciones': denoms,
                    }
                )
        except Exception:
            pass

        return JsonResponse({
            'ok': True,
            'total_efectivo': total_contado,
            'total_retirado': total_retirado,
            'total_transferencias': float(tot_trans),
        })
    except Exception as e:
        return JsonResponse({'ok': False, 'error': f'Error al guardar cierre: {str(e)}'}, status=500)


@require_POST
@session_required
def registrar_conteo(request):
    return apertura_caja(request)


# ════════════════════════════════════════
# DEVOLUCIONES
# ════════════════════════════════════════

@session_required
def lista_devoluciones(request):
    devoluciones = Devolucion.objects.all().order_by('-fecha')
    return render(request, 'ventas/devoluciones.html', {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
            {'nombre': 'Devoluciones', 'url': reverse('lista_devoluciones')},
        ],
        'devoluciones': devoluciones
    })


@session_required
def buscar_venta_devolucion(request):
    q = request.GET.get('q', '').strip()
    if not q:
        return JsonResponse({'ventas': []})

    ventas_qs = Venta.objects.all().order_by('-fecha')
    if q.isdigit():
        ventas_qs = Venta.objects.filter(pk=int(q))

    return JsonResponse({'ventas': [
        {'id': v.pk, 'cliente': v.cliente_nombre or 'Consumidor final',
         'fecha': v.fecha.strftime('%d/%m/%Y %H:%M'), 'total': float(v.total_venta)}
        for v in ventas_qs[:10]
    ]})


@session_required
def detalle_venta_devolucion(request, venta_id):
    venta = get_object_or_404(Venta, pk=venta_id)
    return JsonResponse({
        'venta_id': venta.pk,
        'cliente': venta.cliente_nombre or 'Consumidor final',
        'fecha': venta.fecha.strftime('%d/%m/%Y %H:%M'),
        'total': float(venta.total_venta),
        'descuento': 0,
        'detalles': [
            {
                'detalle_id': d.pk,
                'producto_id': d.producto.pk,
                'producto': d.producto.nombre,
                'cantidad': d.cantidad,
                'precio': float(d.precio_unitario),
                'subtotal': float(d.subtotal_val or (d.cantidad * d.precio_unitario)),
            }
            for d in venta.detalles.all() if d.producto
        ],
    })


@session_required
@transaction.atomic
def registrar_devolucion(request):
    if request.method != 'POST':
        return redirect('lista_devoluciones')

    venta_id = request.POST.get('venta_id')
    tiene_comprobante = request.POST.get('tiene_comprobante') == '1'
    motivo = request.POST.get('motivo', 'otro')
    observaciones = request.POST.get('observaciones', '')
    producto_ids = request.POST.getlist('producto_id[]')
    cantidades = request.POST.getlist('cantidad[]')
    precios = request.POST.getlist('precio[]')

    if not tiene_comprobante:
        messages.warning(request, 'No se puede registrar la devolución sin comprobante de compra.')
        return redirect('lista_devoluciones')

    venta = get_object_or_404(Venta, pk=venta_id)
    total_devuelto = sum(int(cantidades[i]) * float(precios[i]) for i in range(len(producto_ids)))

    devolucion = Devolucion.objects.create(
        venta=venta,
        motivo=motivo,
        tipo_devolucion='devolucion',
        observaciones=observaciones,
        presenta_comprobante=tiene_comprobante,
        total_devuelto=total_devuelto,
        estado='completado',
        cantidad_cambio=0,
        metodo_pago_devolucion=venta.metodo_pago,
        usuario=Usuario.objects.filter(documento=getattr(request.user, 'identificacion', None) or getattr(request.user, 'username', '')).first() or Usuario.objects.first(),
    )

    for i in range(len(producto_ids)):
        producto = get_object_or_404(Producto, pk=producto_ids[i])
        cantidad = int(cantidades[i])

        DetalleDevolucion.objects.create(
            devolucion=devolucion,
            producto=producto,
            cantidad=cantidad,
            fecha_vencimiento=timezone.now().date(),
            descripcion=f"Devolución de {producto.nombre}",
        )

    messages.success(request, f'Devolución #{devolucion.codigo_devolucion} registrada correctamente.')
    return redirect('comprobante_devolucion', pk=devolucion.pk)


@session_required
def comprobante_devolucion(request, pk):
    devolucion = get_object_or_404(Devolucion, pk=pk)
    return render(request, 'ventas/comprobante_devolucion.html', {
        'breadcrumb_items': [
            {'nombre': 'Ventas', 'url': reverse('ventas')},
            {'nombre': 'Devoluciones', 'url': reverse('lista_devoluciones')},
            {'nombre': f'Comprobante #{devolucion.codigo_devolucion}', 'url': reverse('comprobante_devolucion', args=[pk])},
        ],
        'devolucion': devolucion
    })


# ════════════════════════════════════════════════════════════════
# EXPORTACIÓN EXCEL Y PDF — VENTAS y VENTAS DEL DÍA
# (mismo diseño que Marcas)
#
# Funciones públicas (úsalas en urls.py):
#   exportar_ventas_excel      /  exportar_ventas_pdf
#   exportar_ventas_dia_excel  /  exportar_ventas_dia_pdf
#
# Las de "ventas" también aceptan ?origen=dia, por si tu botón de
# Ventas del Día sigue apuntando a la URL de exportar_ventas_*.
# ════════════════════════════════════════════════════════════════

# ---------------------------------------------------------------
# Identidad visual (idéntica a Marcas)
# ---------------------------------------------------------------
XL_NAVY = "061B3A"       # títulos, encabezado de tabla y texto
XL_GOLD = "E8A317"       # divisor y barrita dorada
XL_ZEBRA = "EDF0F5"      # fila alterna
XL_BORDE = "AEB9CC"      # líneas verticales de la tabla
XL_ROJO = "9B1C1C"       # saldo pendiente
XL_FUENTE = "Calibri"

LOGO_ARCHIVO = "logo.20.png"   # nombre del logo dentro de static
_LOGO_CACHE = {}


def _ruta_logo():
    """Busca el logo en las carpetas static. Devuelve la ruta o None."""
    if "ruta" in _LOGO_CACHE:
        return _LOGO_CACHE["ruta"]

    from django.contrib.staticfiles import finders

    ruta = None
    for candidato in (LOGO_ARCHIVO, f"img/{LOGO_ARCHIVO}", f"images/{LOGO_ARCHIVO}",
                      f"imagenes/{LOGO_ARCHIVO}", f"img/logo/{LOGO_ARCHIVO}"):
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
            for raiz, _dirs, archivos in os.walk(carpeta):
                if LOGO_ARCHIVO in archivos:
                    ruta = os.path.join(raiz, LOGO_ARCHIVO)
                    break
            if ruta:
                break

    _LOGO_CACHE["ruta"] = ruta
    return ruta


def _logo_png(px):
    """Logo redondo, redimensionado, con esquinas transparentes. Devuelve bytes PNG o None."""
    clave = ("png", px)
    if clave in _LOGO_CACHE:
        return _LOGO_CACHE[clave]

    datos = None
    ruta = _ruta_logo()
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

    _LOGO_CACHE[clave] = datos
    return datos


def _barra_dorada(ancho, alto):
    try:
        from PIL import Image
    except ImportError:
        return None
    buf = io.BytesIO()
    Image.new("RGB", (ancho, alto), "#" + XL_GOLD).save(buf, "PNG")
    return buf.getvalue()


def _poner_imagen(ws, datos_png, col, fila, ancho, alto, off_x=0, off_y=0):
    """Pega una imagen PNG (bytes) en la celda (col, fila) 0-indexada, con desplazamiento en px."""
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
    from openpyxl.drawing.xdr import XDRPositiveSize2D
    from openpyxl.utils.units import pixels_to_EMU

    img = XLImage(io.BytesIO(datos_png))
    img.width, img.height = ancho, alto
    marcador = AnchorMarker(col=col, row=fila,
                            colOff=pixels_to_EMU(off_x), rowOff=pixels_to_EMU(off_y))
    img.anchor = OneCellAnchor(
        _from=marcador,
        ext=XDRPositiveSize2D(pixels_to_EMU(ancho), pixels_to_EMU(alto)),
    )
    ws.add_image(img)


def _fmt_pesos(valor):
    """$1.234.567 (formato colombiano)."""
    try:
        return f"${valor:,.0f}".replace(',', '.')
    except Exception:
        return "$0"


def _sello():
    return timezone.localtime().strftime('%Y%m%d_%H%M')


# ---------------------------------------------------------------
# Filtros compartidos (lo exportado = lo que se ve en pantalla)
# ---------------------------------------------------------------
def _modo_export(request):
    """'dia' si viene ?origen=dia o la ruta es de ventas_dia, de lo contrario 'ventas'."""
    url_name = getattr(request.resolver_match, 'url_name', '') if hasattr(request, 'resolver_match') else ''
    if 'dia' in url_name:
        return 'dia'
    return 'dia' if request.GET.get('origen', '').strip().lower() == 'dia' else 'ventas'


def _parse_fecha(txt):
    try:
        return datetime.strptime(txt, '%Y-%m-%d').date()
    except (ValueError, TypeError):
        return None


def _inicio_dia(d):
    return timezone.make_aware(datetime.combine(d, datetime.min.time()))


def _fin_dia(d):
    return timezone.make_aware(datetime.combine(d, datetime.max.time()))


def _filtrar_ventas_export(request, modo='ventas'):
    """
    modo 'ventas': todas las ventas, con rango de fechas (opcional) y búsqueda q.
    modo 'dia'   : misma lógica que la pantalla Ventas del Día
                   (sin fechas -> turno de caja abierta + ventas de hoy;
                    con fechas  -> ese rango).
    Usa rangos con make_aware (compatible con MySQL sin tablas de zonas horarias).
    """
    hoy = timezone.localdate()
    fi_str = request.GET.get('fecha_inicio', '').strip()
    ff_str = request.GET.get('fecha_fin', '').strip()
    q = request.GET.get('q', '').strip()
    estado = request.GET.get('estado', '').strip().lower()
    metodo = request.GET.get('metodo', '').strip().lower()
    caja_id = request.GET.get('caja_id', '').strip()

    fi = _parse_fecha(fi_str)
    ff = _parse_fecha(ff_str)

    ventas_qs = Venta.objects.all()

    if caja_id and caja_id.isdigit():
        ventas_qs = ventas_qs.filter(caja_id=int(caja_id))

    if modo == 'dia':
        if fi_str or ff_str:
            fi = fi or hoy
            ff = ff or hoy
            if fi > ff:
                ff = fi
            ventas_qs = ventas_qs.filter(fecha__range=(_inicio_dia(fi), _fin_dia(ff)))
        else:
            rango = (_inicio_dia(hoy), _fin_dia(hoy))
            caja_abierta = obtener_caja_abierta(hoy)
            if caja_abierta:
                ventas_qs = ventas_qs.filter(
                    Q(caja=caja_abierta) | Q(fecha__range=rango)
                ).distinct()
            else:
                ventas_qs = ventas_qs.filter(fecha__range=rango)
    else:
        if fi and ff and fi > ff:
            ff = fi
        if fi:
            ventas_qs = ventas_qs.filter(fecha__gte=_inicio_dia(fi))
        if ff:
            ventas_qs = ventas_qs.filter(fecha__lte=_fin_dia(ff))

    if estado == 'pendiente' or metodo == 'pendiente':
        ventas_qs = ventas_qs.filter(saldo_pendiente__gt=0)
    elif estado == 'pagada':
        ventas_qs = ventas_qs.filter(Q(saldo_pendiente__lte=0) | Q(saldo_pendiente__isnull=True))

    if metodo and metodo != 'pendiente':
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
        else:
            ventas_qs = ventas_qs.filter(metodo_pago__icontains=metodo)

    if q:
        filtro_q = (
            Q(cliente_nombre__icontains=q) |
            Q(vendedor__first_name__icontains=q) |
            Q(vendedor__username__icontains=q) |
            Q(metodo_pago__icontains=q) |
            Q(detalles__producto__nombre__icontains=q)
        )
        if q.isdigit():
            filtro_q |= Q(pk=int(q))
        ventas_qs = ventas_qs.filter(filtro_q).distinct()

    return ventas_qs.order_by('-fecha')


def _texto_filtros_ventas(request, modo='ventas'):
    partes = []
    q = request.GET.get('q', '').strip()
    fi = request.GET.get('fecha_inicio', '').strip()
    ff = request.GET.get('fecha_fin', '').strip()
    estado = request.GET.get('estado', '').strip().lower()
    metodo = request.GET.get('metodo', '').strip().lower()

    if q:
        partes.append(f"Búsqueda: {q}")
    if fi:
        partes.append(f"Desde: {fi}")
    if ff:
        partes.append(f"Hasta: {ff}")
    if estado:
        partes.append(f"Estado: {'Pendientes' if estado == 'pendiente' else 'Pagadas'}")
    if metodo:
        partes.append(f"Método: {metodo.capitalize()}")

    if not partes:
        if modo == 'dia':
            return f"Turno actual / Hoy {timezone.localdate():%d/%m/%Y}"
        return "Sin filtros"
    return " | ".join(partes)


# Índices de cada fila de datos
# 0 #venta | 1 fecha | 2 cliente | 3 vendedor | 4 producto | 5 cant
# 6 precio | 7 subtotal | 8 método | 9 total venta | 10 saldo | 11 índice de venta
def _filas_ventas(ventas_qs):
    """
    Devuelve (filas, total_general, cantidad_ventas, total_pendiente).
    Cada venta suma UNA sola vez a los totales.
    """
    filas = []
    total_general = Decimal('0')
    total_pendiente = Decimal('0')
    n_ventas = 0

    consulta = ventas_qs.select_related('vendedor').prefetch_related(
        'detalles__producto', 'detalles__presentacion'
    )

    for idx, v in enumerate(consulta):
        n_ventas += 1
        total_general += (v.total_venta or Decimal('0'))
        total_pendiente += (v.saldo_pendiente or Decimal('0'))

        cliente = v.cliente_nombre or "Consumidor Final"
        if v.vendedor:
            vendedor = (getattr(v.vendedor, 'nombre', None)
                        or v.vendedor.get_full_name()
                        or v.vendedor.username)
        else:
            vendedor = "Sistema"
        fecha_str = timezone.localtime(v.fecha).strftime("%d/%m/%Y %H:%M") if v.fecha else "—"
        metodo = (v.metodo_pago or 'Efectivo').capitalize()
        total_v = float(v.total_venta or 0)
        saldo_v = float(v.saldo_pendiente or 0)
        detalles = list(v.detalles.all())

        if detalles:
            for det in detalles:
                precio = float(det.precio_unitario or 0)
                subt = float(det.subtotal_val or ((det.cantidad or 0) * (det.precio_unitario or 0)))
                if det.producto:
                    nombre = det.producto.nombre
                    if det.presentacion:
                        nombre = f"{nombre} ({det.presentacion.nombre})"
                elif det.presentacion:
                    nombre = det.presentacion.nombre
                else:
                    nombre = "Ítem"
                filas.append([
                    v.pk, fecha_str, cliente, vendedor, nombre,
                    det.cantidad or 0, precio, subt, metodo, total_v, saldo_v, idx,
                ])
        else:
            filas.append([v.pk, fecha_str, cliente, vendedor, "—", 0, 0, 0,
                          metodo, total_v, saldo_v, idx])

    return filas, total_general, n_ventas, total_pendiente


_TITULOS = {
    'ventas': ("Reporte de Ventas", "Reporte_Ventas", "Reporte de ventas — CYS Ltda"),
    'dia':    ("Reporte de Ventas del Día", "Reporte_Ventas_Dia", "Reporte de ventas del día — CYS Ltda"),
}


# ---------------------------------------------------------------
# EXCEL
# ---------------------------------------------------------------
def _excel_ventas(request, modo):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    def fill(hex_):
        return PatternFill("solid", start_color=hex_, end_color=hex_)

    titulo, prefijo, _ = _TITULOS[modo]

    ventas_qs = _filtrar_ventas_export(request, modo)
    filas, total_general, n_ventas, total_pendiente = _filas_ventas(ventas_qs)
    total_cobrado = max(Decimal('0'), total_general - total_pendiente)

    encabezados = ["# Venta", "Fecha", "Cliente", "Vendedor", "Producto / Ítem",
                   "Cant.", "Precio Uni.", "Subtotal", "Método de Pago",
                   "Total Venta", "Saldo Pendiente"]
    n = len(encabezados)
    ultima = get_column_letter(n)

    wb = Workbook()
    ws = wb.active
    ws.title = "Ventas del Día" if modo == 'dia' else "Ventas"
    ws.sheet_properties.tabColor = XL_NAVY
    ws.sheet_view.showGridLines = False

    anchos = [12, 19, 28, 18, 40, 9, 17, 17, 19, 18, 18]
    for idx, ancho in enumerate(anchos, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = ancho

    # ---------- Banner (filas 1-3, fondo blanco) ----------
    for r, h in {1: 30, 2: 34, 3: 30}.items():
        ws.row_dimensions[r].height = h

    logo = _logo_png(300)
    if logo:
        tam = 112
        ancho_ab = int((anchos[0] + anchos[1]) * 7 + 10)
        _poner_imagen(ws, logo, 0, 0, tam, tam, off_x=max((ancho_ab - tam) // 2, 0), off_y=6)
    else:
        ws.merge_cells("A1:B3")
        ws["A1"] = "CYS LTDA"
        ws["A1"].font = Font(name=XL_FUENTE, size=30, bold=True, color=XL_NAVY)
        ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    # Divisor dorado vertical
    lado_oro = Side(style="medium", color=XL_GOLD)
    for r in (1, 2, 3):
        ws.cell(r, 3).border = Border(left=lado_oro)

    # Título y lema
    ws.merge_cells(f"C1:{ultima}2")
    ws["C1"] = titulo
    ws["C1"].font = Font(name=XL_FUENTE, size=30, bold=True, color=XL_NAVY)
    ws["C1"].alignment = Alignment(horizontal="left", vertical="center", indent=2)
    ws.merge_cells(f"C3:{ultima}3")
    ws["C3"] = "Calidad que llega más lejos"
    ws["C3"].font = Font(name=XL_FUENTE, size=16, italic=True, color=XL_NAVY)
    ws["C3"].alignment = Alignment(horizontal="left", vertical="top", indent=2)

    # Barrita dorada corta bajo el lema
    ws.row_dimensions[4].height = 10
    barra = _barra_dorada(140, 5)
    if barra:
        _poner_imagen(ws, barra, 2, 3, 140, 5, off_x=22, off_y=2)
    ws.row_dimensions[5].height = 16

    # ---------- Encabezado de tabla (fila 6) ----------
    fila_enc = 6
    ws.row_dimensions[fila_enc].height = 40
    blanco = Side(style="thin", color="FFFFFF")
    for i, texto in enumerate(encabezados, start=1):
        c = ws.cell(fila_enc, i, texto)
        c.font = Font(name=XL_FUENTE, size=15, bold=True, color="FFFFFF")
        c.fill = fill(XL_NAVY)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = Border(left=blanco if i > 1 else None)

    # ---------- Datos ----------
    vertical = Side(style="thin", color=XL_BORDE)
    for k, fila in enumerate(filas):
        r = fila_enc + 1 + k
        ws.row_dimensions[r].height = 28
        idx_venta = fila[11]
        bg = "FFFFFF" if idx_venta % 2 == 0 else XL_ZEBRA   # cebra por venta
        ultima_fila = (k == len(filas) - 1)

        for i, valor in enumerate(fila[:11], start=1):
            c = ws.cell(r, i, valor)
            c.fill = fill(bg)
            c.border = Border(
                left=vertical,
                right=vertical if i == n else None,
                bottom=Side(style="thin", color=XL_NAVY) if ultima_fila else None,
            )
            color = "1F2937"
            if i == 11 and (valor or 0) > 0:
                color = XL_ROJO
            c.font = Font(name=XL_FUENTE, size=13, color=color, bold=(i in (1, 3, 10, 11)))

            if i in (3, 5):            # cliente, producto -> izquierda
                c.alignment = Alignment(horizontal="left", vertical="center", indent=1, wrap_text=(i == 5))
            elif i in (7, 8, 10, 11):  # dinero -> derecha
                c.alignment = Alignment(horizontal="right", vertical="center", indent=1)
                c.number_format = '$#,##0;-$#,##0;"—"' if i == 11 else '$#,##0'
            else:
                c.alignment = Alignment(horizontal="center", vertical="center")

    # ---------- Pie ----------
    r = fila_enc + len(filas) + 1
    ws.row_dimensions[r].height = 8
    textos_pie = [
        (f"Total: {n_ventas} ventas   ·   Total vendido: {_fmt_pesos(total_general)}"
         f"   ·   Cobrado: {_fmt_pesos(total_cobrado)}   ·   Pendiente: {_fmt_pesos(total_pendiente)}"),
        f"{_texto_filtros_ventas(request, modo)}   ·   Generado el {timezone.localtime():%d/%m/%Y %H:%M}",
    ]
    for j, texto in enumerate(textos_pie, start=1):
        rr = r + j
        ws.row_dimensions[rr].height = 22
        ws.merge_cells(start_row=rr, start_column=1, end_row=rr, end_column=n)
        p = ws.cell(rr, 1, texto)
        p.font = Font(name=XL_FUENTE, size=11, bold=(j == 1), italic=(j == 2), color=XL_NAVY)
        p.alignment = Alignment(horizontal="left", vertical="center", indent=1)

    # ---------- Extras ----------
    if filas:
        ws.auto_filter.ref = f"A{fila_enc}:{ultima}{fila_enc + len(filas)}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = f"{fila_enc}:{fila_enc}"
    ws.print_options.horizontalCentered = True

    buffer = io.BytesIO()
    wb.save(buffer)

    resp = HttpResponse(
        buffer.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    resp["Content-Disposition"] = f'attachment; filename="{prefijo}_{_sello()}.xlsx"'
    return resp


@session_required
def exportar_ventas_excel(request):
    return _excel_ventas(request, _modo_export(request))


@session_required
def exportar_ventas_dia_excel(request):
    return _excel_ventas(request, 'dia')


# ---------------------------------------------------------------
# PDF
# ---------------------------------------------------------------
def _crear_banner_pdf(ancho, logo_bytes, titulo):
    """Banner: logo circular | divisor dorado | título | lema | barrita dorada."""
    from reportlab.lib import colors
    from reportlab.lib.utils import ImageReader
    from reportlab.platypus import Flowable

    class _BannerPDF(Flowable):
        def __init__(self):
            super().__init__()
            self.width = ancho
            self.height = 96

        def wrap(self, aw, ah):
            return self.width, self.height

        def draw(self):
            c = self.canv
            navy = colors.HexColor("#" + XL_NAVY)
            oro = colors.HexColor("#" + XL_GOLD)

            diam = 84
            x_logo, y_logo = 14, (self.height - diam) / 2
            if logo_bytes:
                c.drawImage(ImageReader(io.BytesIO(logo_bytes)), x_logo, y_logo,
                            width=diam, height=diam, mask="auto")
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
            c.setFont("Helvetica-Bold", 34)
            c.drawString(x_txt, self.height - 46, titulo)

            c.setFont("Helvetica-Oblique", 15)
            c.drawString(x_txt, self.height - 70, "Calidad que llega más lejos")

            c.setFillColor(oro)
            c.roundRect(x_txt, 8, 72, 4.5, 2, stroke=0, fill=1)

    return _BannerPDF()


def _pdf_ventas(request, modo):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_RIGHT
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    titulo, prefijo, titulo_doc = _TITULOS[modo]

    ventas_qs = _filtrar_ventas_export(request, modo)
    filas, total_general, n_ventas, total_pendiente = _filas_ventas(ventas_qs)
    total_cobrado = max(Decimal('0'), total_general - total_pendiente)

    encabezados = ["#", "Fecha", "Cliente", "Producto / Ítem", "Cant.",
                   "Precio Uni.", "Total Venta", "Método Pago", "Pendiente"]

    c_navy = colors.HexColor("#" + XL_NAVY)
    c_borde = colors.HexColor("#" + XL_BORDE)
    c_zebra = colors.HexColor("#" + XL_ZEBRA)
    c_texto = colors.HexColor("#1F2937")
    c_rojo = colors.HexColor("#" + XL_ROJO)

    pagina = landscape(A4)
    margen = 30
    ancho_util = pagina[0] - 2 * margen

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=pagina,
        leftMargin=margen, rightMargin=margen, topMargin=22, bottomMargin=40,
        title=titulo_doc,
    )

    estilos = getSampleStyleSheet()
    st_base = ParagraphStyle("base", parent=estilos["BodyText"], fontName="Helvetica",
                             fontSize=10, leading=12.5, textColor=c_texto)
    st_bold = ParagraphStyle("bold", parent=st_base, fontName="Helvetica-Bold",
                             textColor=c_navy, leftIndent=8)
    st_izq = ParagraphStyle("izq", parent=st_base, leftIndent=8)
    st_centro = ParagraphStyle("centro", parent=st_base, alignment=TA_CENTER)
    st_centro_b = ParagraphStyle("centro_b", parent=st_centro, fontName="Helvetica-Bold",
                                 textColor=c_navy)
    st_der = ParagraphStyle("der", parent=st_base, alignment=TA_RIGHT, rightIndent=8)
    st_der_b = ParagraphStyle("der_b", parent=st_der, fontName="Helvetica-Bold",
                              textColor=c_navy)
    st_der_rojo = ParagraphStyle("der_rojo", parent=st_der, fontName="Helvetica-Bold",
                                 textColor=c_rojo)
    st_head = ParagraphStyle("head", parent=st_base, fontName="Helvetica-Bold", fontSize=11.5,
                             textColor=colors.white, alignment=TA_CENTER, leading=14)
    st_meta = ParagraphStyle("meta", parent=st_base, fontSize=8.5,
                             textColor=colors.HexColor("#6B7280"), leading=12)
    st_tot = ParagraphStyle("tot", parent=st_base, fontName="Helvetica-Bold",
                            textColor=c_navy, fontSize=10.5)

    elementos = [
        _crear_banner_pdf(ancho_util, _logo_png(300), titulo),
        Spacer(1, 14),
    ]

    data = [[Paragraph(h, st_head) for h in encabezados]]
    zebra_filas = []   # filas de la tabla con fondo alterno (cebra por venta)

    for k, f in enumerate(filas, start=1):
        (v_pk, fecha_str, cliente, _vendedor, producto, cantidad,
         precio, _subt, metodo, total_v, saldo_v, idx_venta) = f
        data.append([
            Paragraph(str(v_pk), st_centro_b),
            Paragraph(fecha_str, st_centro),
            Paragraph(escape(cliente), st_bold),
            Paragraph(escape(producto), st_izq),
            Paragraph(str(cantidad), st_centro),
            Paragraph(_fmt_pesos(precio) if precio else "—", st_der),
            Paragraph(_fmt_pesos(total_v), st_der_b),
            Paragraph(escape(metodo), st_centro),
            Paragraph(_fmt_pesos(saldo_v) if saldo_v > 0 else "—",
                      st_der_rojo if saldo_v > 0 else st_der),
        ])
        if idx_venta % 2 == 1:
            zebra_filas.append(k)

    if not filas:
        data.append([Paragraph("No hay ventas para mostrar.", st_centro)]
                    + [""] * (len(encabezados) - 1))

    anchos = [38, 88, 125, 185, 40, 78, 88, 80, 78]
    escala = ancho_util / sum(anchos)
    tabla = Table(data, colWidths=[a * escala for a in anchos], repeatRows=1)

    estilo = [
        # Encabezado azul marino
        ("BACKGROUND", (0, 0), (-1, 0), c_navy),
        ("LINEBEFORE", (1, 0), (-1, 0), 0.6, colors.HexColor("#3B4F6B")),
        ("TOPPADDING", (0, 0), (-1, 0), 10),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 10),
        # Filas
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("LINEBEFORE", (1, 1), (-1, -1), 0.6, c_borde),
        ("TOPPADDING", (0, 1), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 1), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        # Contorno azul marino con esquinas redondeadas
        ("BOX", (0, 0), (-1, -1), 1, c_navy),
        ("ROUNDEDCORNERS", [10, 10, 10, 10]),
    ]
    for k in zebra_filas:
        estilo.append(("BACKGROUND", (0, k), (-1, k), c_zebra))
    if not filas:
        estilo.append(("SPAN", (0, 1), (-1, 1)))
    tabla.setStyle(TableStyle(estilo))
    elementos.append(tabla)

    elementos += [
        Spacer(1, 10),
        Paragraph(
            f"Total: {n_ventas} ventas &nbsp;·&nbsp; Total vendido: {_fmt_pesos(total_general)}"
            f" &nbsp;·&nbsp; Cobrado: {_fmt_pesos(total_cobrado)}"
            f" &nbsp;·&nbsp; Pendiente: {_fmt_pesos(total_pendiente)}",
            st_tot),
        Spacer(1, 2),
        Paragraph(
            escape(_texto_filtros_ventas(request, modo)) + " &nbsp;·&nbsp; Generado el "
            + timezone.localtime().strftime("%d/%m/%Y %H:%M"),
            st_meta),
    ]

    def pie(canvas, documento):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6B7280"))
        canvas.drawString(margen, 20, "CYS Ltda · Distribuciones")
        canvas.drawRightString(pagina[0] - margen, 20, f"Página {documento.page}")
        canvas.restoreState()

    doc.build(elementos, onFirstPage=pie, onLaterPages=pie)

    resp = HttpResponse(buffer.getvalue(), content_type="application/pdf")
    resp["Content-Disposition"] = f'attachment; filename="{prefijo}_{_sello()}.pdf"'
    return resp


@session_required
def exportar_ventas_pdf(request):
    return _pdf_ventas(request, _modo_export(request))


@session_required
def exportar_ventas_dia_pdf(request):
    return _pdf_ventas(request, 'dia')


# ---------------------------------------------------------------
# WORD (.docx nativo OOXML sin dependencias externas)
# ---------------------------------------------------------------
def _construir_docx_bytes(body_xml, landscape_mode=True):
    """Empaqueta un documento OOXML .docx completamente válido en memoria."""
    import zipfile

    if landscape_mode:
        sect_pr = (
            '<w:sectPr>'
            '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
            '<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="450" w:footer="450" w:gutter="0"/>'
            '</w:sectPr>'
        )
    else:
        sect_pr = (
            '<w:sectPr>'
            '<w:pgSz w:w="11906" w:h="16838"/>'
            '<w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="450" w:footer="450" w:gutter="0"/>'
            '</w:sectPr>'
        )

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body>'
        f'{body_xml}'
        f'{sect_pr}'
        '</w:body>'
        '</w:document>'
    )

    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        '</Types>'
    )

    rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>'
    )

    doc_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:docDefaults>'
        '<w:rPrDefault><w:rPr>'
        '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>'
        '<w:sz w:val="20"/><w:color w:val="1F2937"/>'
        '</w:rPr></w:rPrDefault>'
        '</w:docDefaults>'
        '</w:styles>'
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', content_types_xml)
        zf.writestr('_rels/.rels', rels_xml)
        zf.writestr('word/_rels/document.xml.rels', doc_rels_xml)
        zf.writestr('word/styles.xml', styles_xml)
        zf.writestr('word/document.xml', document_xml)
    buf.seek(0)
    return buf.getvalue()


def _docx_p(texto, bold=False, italic=False, size_pt=10, color="1F2937", align="left", space_before=0, space_after=60):
    from xml.sax.saxutils import escape as xml_escape
    b_tag = '<w:b/>' if bold else ''
    i_tag = '<w:i/>' if italic else ''
    sz = int(size_pt * 2)
    return (
        f'<w:p>'
        f'<w:pPr><w:jc w:val="{align}"/><w:spacing w:before="{space_before}" w:after="{space_after}"/></w:pPr>'
        f'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>{b_tag}{i_tag}'
        f'<w:color w:val="{color}"/><w:sz w:val="{sz}"/></w:rPr>'
        f'<w:t xml:space="preserve">{xml_escape(str(texto))}</w:t></w:r>'
        f'</w:p>'
    )


def _docx_cell(texto, width_dxa=1500, bold=False, color="1F2937", bg=None, align="left", size_pt=9.5):
    shd = f'<w:shd w:val="clear" w:color="auto" w:fill="{bg}"/>' if bg else ''
    return (
        f'<w:tc>'
        f'<w:tcPr>'
        f'<w:tcW w:w="{width_dxa}" w:type="dxa"/>'
        f'{shd}'
        f'<w:vAlign w:val="center"/>'
        f'<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/>'
        f'<w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar>'
        f'</w:tcPr>'
        f'{_docx_p(texto, bold=bold, size_pt=size_pt, color=color, align=align, space_before=0, space_after=0)}'
        f'</w:tc>'
    )


def _fmt_cop(valor):
    try:
        return f"${int(round(float(valor or 0))):,}".replace(",", ".")
    except (ValueError, TypeError):
        return "$0"


def _word_ventas(request, modo):
    titulo, prefijo, _ = _TITULOS[modo]
    ventas_qs = _filtrar_ventas_export(request, modo)
    filas, total_general, n_ventas, total_pendiente = _filas_ventas(ventas_qs)
    total_cobrado = max(Decimal('0'), total_general - total_pendiente)
    filtros_txt = _texto_filtros_ventas(request, modo)
    ahora = timezone.localtime(timezone.now())

    partes = []
    # Encabezado corporativo
    partes.append(_docx_p("DISTRIBUCIONES CYS LTDA", bold=True, size_pt=18, color=XL_NAVY, space_after=20))
    partes.append(_docx_p(titulo, bold=True, size_pt=14, color="A82315", space_after=20))
    partes.append(_docx_p(
        f"Calidad que llega más lejos  |  Generado: {ahora.strftime('%d/%m/%Y %I:%M %p')}  |  Filtros: {filtros_txt}",
        italic=True, size_pt=9.5, color="64748B", space_after=160
    ))

    # Tabla resumen KPI (4 columnas)
    kpi_widths = [3800, 3800, 3800, 3998]
    kpi_tbl = (
        '<w:tbl>'
        '<w:tblPr>'
        '<w:tblW w:w="15398" w:type="dxa"/>'
        '<w:tblBorders>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '</w:tblBorders>'
        '</w:tblPr>'
        '<w:tr>'
        + _docx_cell(f"TRANSACCIONES: {n_ventas}", kpi_widths[0], bold=True, color=XL_NAVY, bg="F8FAFC", align="center", size_pt=10)
        + _docx_cell(f"FACTURADO: {_fmt_cop(total_general)}", kpi_widths[1], bold=True, color=XL_NAVY, bg="F8FAFC", align="center", size_pt=10)
        + _docx_cell(f"COBRADO: {_fmt_cop(total_cobrado)}", kpi_widths[2], bold=True, color="15803D", bg="ECFDF5", align="center", size_pt=10)
        + _docx_cell(f"PENDIENTE: {_fmt_cop(total_pendiente)}", kpi_widths[3], bold=True, color="B91C1C" if total_pendiente > 0 else "15803D", bg="FEF2F2" if total_pendiente > 0 else "ECFDF5", align="center", size_pt=10)
        + '</w:tr>'
        '</w:tbl>'
    )
    partes.append(kpi_tbl)
    partes.append(_docx_p("", space_after=100))

    # Tabla principal de ventas
    encabezados = ["#", "Fecha", "Cliente", "Producto / Ítem", "Cant.", "Precio Uni.", "Total Venta", "Método", "Pendiente"]
    anchos = [900, 1750, 2350, 3550, 800, 1450, 1550, 1548, 1500]
    header_row = '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + ''.join(
        _docx_cell(h, w, bold=True, color="FFFFFF", bg=XL_NAVY, align="center", size_pt=9.5)
        for h, w in zip(encabezados, anchos)
    ) + '</w:tr>'

    data_rows = []
    for f in filas:
        # f: 0 #venta | 1 fecha | 2 cliente | 3 vendedor | 4 producto | 5 cant | 6 precio | 7 subtotal | 8 método | 9 total | 10 saldo | 11 idx
        bg = "F8FAFC" if (f[11] % 2 == 1) else "FFFFFF"
        pend_txt = _fmt_cop(f[10]) if f[10] > 0 else "Pagada"
        pend_color = "B91C1C" if f[10] > 0 else "15803D"
        row_xml = (
            '<w:tr>'
            + _docx_cell(f"#{f[0]}", anchos[0], bold=True, color="475569", bg=bg, align="center")
            + _docx_cell(f[1], anchos[1], color="334155", bg=bg, align="center", size_pt=8.5)
            + _docx_cell(f[2], anchos[2], bold=True, color="0F172A", bg=bg, align="left")
            + _docx_cell(f[4], anchos[3], color="1F2937", bg=bg, align="left")
            + _docx_cell(str(f[5]), anchos[4], color="1F2937", bg=bg, align="center")
            + _docx_cell(_fmt_cop(f[6]), anchos[5], color="1F2937", bg=bg, align="right")
            + _docx_cell(_fmt_cop(f[9]), anchos[6], bold=True, color="15803D", bg=bg, align="right")
            + _docx_cell(f[8], anchos[7], color="334155", bg=bg, align="center", size_pt=8.5)
            + _docx_cell(pend_txt, anchos[8], bold=True, color=pend_color, bg=bg, align="right")
            + '</w:tr>'
        )
        data_rows.append(row_xml)

    if not data_rows:
        data_rows.append(
            '<w:tr>'
            f'<w:tc><w:tcPr><w:gridSpan w:val="9"/><w:tcW w:w="15398" w:type="dxa"/></w:tcPr>'
            + _docx_p("No hay ventas registradas para los filtros seleccionados.", italic=True, color="64748B", align="center", space_before=120, space_after=120)
            + '</w:tc></w:tr>'
        )

    totals_row = (
        '<w:tr>'
        + _docx_cell("TOTAL", anchos[0], bold=True, color="FFFFFF", bg="A82315", align="center")
        + _docx_cell(f"{n_ventas} venta(s)", anchos[1], bold=True, color="FFFFFF", bg="A82315", align="center")
        + _docx_cell("Total Facturado / Cobrado / Pendiente", anchos[2], bold=True, color="FFFFFF", bg="A82315", align="left")
        + _docx_cell("", anchos[3], bg="A82315")
        + _docx_cell("", anchos[4], bg="A82315")
        + _docx_cell(_fmt_cop(total_cobrado), anchos[5], bold=True, color="DCFCE7", bg="A82315", align="right")
        + _docx_cell(_fmt_cop(total_general), anchos[6], bold=True, color="FFFFFF", bg="A82315", align="right")
        + _docx_cell("Pendiente:", anchos[7], bold=True, color="FEE2E2", bg="A82315", align="right")
        + _docx_cell(_fmt_cop(total_pendiente), anchos[8], bold=True, color="FFFFFF", bg="A82315", align="right")
        + '</w:tr>'
    )

    main_tbl = (
        '<w:tbl>'
        '<w:tblPr>'
        '<w:tblW w:w="15398" w:type="dxa"/>'
        '<w:tblBorders>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '</w:tblBorders>'
        '</w:tblPr>'
        + header_row
        + ''.join(data_rows)
        + totals_row
        + '</w:tbl>'
    )
    partes.append(main_tbl)

    docx_bytes = _construir_docx_bytes(''.join(partes), landscape_mode=True)
    nombre_archivo = f"{prefijo}_{ahora.strftime('%Y%m%d_%H%M')}.docx"
    resp = HttpResponse(
        docx_bytes,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    resp["Content-Disposition"] = f'attachment; filename="{nombre_archivo}"'
    return resp


@session_required
def exportar_ventas_word(request):
    return _word_ventas(request, _modo_export(request))


@session_required
def exportar_ventas_dia_word(request):
    return _word_ventas(request, 'dia')


@session_required
def exportar_venta_word(request, pk):
    """Exporta el comprobante individual de una venta en formato Word (.docx)."""
    venta = get_object_or_404(
        Venta.objects.select_related('vendedor').prefetch_related('detalles__producto', 'detalles__presentacion'),
        pk=pk,
    )
    fecha_str = timezone.localtime(venta.fecha).strftime("%d/%m/%Y %I:%M %p") if venta.fecha else "—"
    cliente = venta.cliente_nombre or "Consumidor Final"
    metodo = (venta.metodo_pago or "Efectivo").capitalize()
    total_v = float(venta.total_venta or 0)
    saldo_v = float(venta.saldo_pendiente or 0)
    cobrado_v = max(0.0, total_v - saldo_v)
    estado_txt = f"PENDIENTE (Debe {_fmt_cop(saldo_v)})" if saldo_v > 0 else "PAGADA"

    partes = [
        _docx_p("DISTRIBUCIONES CYS LTDA", bold=True, size_pt=18, color=XL_NAVY, align="center", space_after=20),
        _docx_p("Calidad que llega más lejos", italic=True, size_pt=10, color="64748B", align="center", space_after=120),
        _docx_p(f"COMPROBANTE DE VENTA #{venta.pk}", bold=True, size_pt=14, color="A82315", align="center", space_after=160),
        _docx_p(f"Fecha y Hora: {fecha_str}", size_pt=10.5, color="1F2937", space_after=40),
        _docx_p(f"Cliente: {cliente}", bold=True, size_pt=10.5, color="0F172A", space_after=40),
        _docx_p(f"Método de Pago: {metodo}", size_pt=10.5, color="1F2937", space_after=40),
        _docx_p(f"Estado: {estado_txt}", bold=True, size_pt=10.5, color="B91C1C" if saldo_v > 0 else "15803D", space_after=140),
    ]

    anchos = [4900, 1300, 2000, 2006]
    header_row = (
        '<w:tr><w:trPr><w:tblHeader/></w:trPr>'
        + _docx_cell("Producto / Ítem", anchos[0], bold=True, color="FFFFFF", bg=XL_NAVY, align="left")
        + _docx_cell("Cant.", anchos[1], bold=True, color="FFFFFF", bg=XL_NAVY, align="center")
        + _docx_cell("Precio Uni.", anchos[2], bold=True, color="FFFFFF", bg=XL_NAVY, align="right")
        + _docx_cell("Subtotal", anchos[3], bold=True, color="FFFFFF", bg=XL_NAVY, align="right")
        + '</w:tr>'
    )
    rows = []
    for idx, det in enumerate(venta.detalles.all()):
        bg = "F8FAFC" if idx % 2 == 1 else "FFFFFF"
        nombre = det.producto.nombre if det.producto else "Ítem General"
        if det.presentacion:
            nombre = f"{nombre} ({det.presentacion.nombre})"
        precio = float(det.precio_unitario or 0)
        subt = float(det.subtotal_val or ((det.cantidad or 0) * precio))
        rows.append(
            '<w:tr>'
            + _docx_cell(nombre, anchos[0], color="0F172A", bg=bg, align="left")
            + _docx_cell(str(det.cantidad or 0), anchos[1], color="1F2937", bg=bg, align="center")
            + _docx_cell(_fmt_cop(precio), anchos[2], color="1F2937", bg=bg, align="right")
            + _docx_cell(_fmt_cop(subt), anchos[3], bold=True, color="15803D", bg=bg, align="right")
            + '</w:tr>'
        )

    if not rows:
        rows.append(
            '<w:tr>'
            + _docx_cell(f"Venta #{venta.pk}", anchos[0], color="0F172A", align="left")
            + _docx_cell("1", anchos[1], align="center")
            + _docx_cell(_fmt_cop(total_v), anchos[2], align="right")
            + _docx_cell(_fmt_cop(total_v), anchos[3], bold=True, color="15803D", align="right")
            + '</w:tr>'
        )

    tbl = (
        '<w:tbl>'
        '<w:tblPr><w:tblW w:w="10206" w:type="dxa"/>'
        '<w:tblBorders>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '</w:tblBorders></w:tblPr>'
        + header_row + ''.join(rows) + '</w:tbl>'
    )
    partes.append(tbl)
    partes.append(_docx_p("", space_after=120))
    partes.append(_docx_p(f"TOTAL VENTA: {_fmt_cop(total_v)}", bold=True, size_pt=12.5, color="15803D", align="right", space_after=40))
    partes.append(_docx_p(f"TOTAL COBRADO: {_fmt_cop(cobrado_v)}", bold=True, size_pt=10.5, color="0F172A", align="right", space_after=40))
    if saldo_v > 0:
        partes.append(_docx_p(f"SALDO PENDIENTE: {_fmt_cop(saldo_v)}", bold=True, size_pt=11, color="B91C1C", align="right", space_after=40))
    if venta.observacion:
        partes.append(_docx_p(f"Observación: {venta.observacion}", italic=True, size_pt=9.5, color="475569", space_before=100))

    docx_bytes = _construir_docx_bytes(''.join(partes), landscape_mode=False)
    resp = HttpResponse(
        docx_bytes,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    resp["Content-Disposition"] = f'attachment; filename="Venta_{venta.pk}.docx"'
    return resp