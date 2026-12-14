from pathlib import Path

from django import forms
from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.http import FileResponse, Http404
from django.shortcuts import redirect, render

# Carpeta donde están los PDFs: <raíz del proyecto>/ayuda/manuales
MANUALES_DIR = Path(settings.BASE_DIR) / "ayuda" / "manuales"

# Se busca por el INICIO del nombre del archivo
MANUALES = {
    "usuario": {"titulo": "Manual de Usuario", "prefijo": "Manual_de_Usu"},
    "administrador": {"titulo": "Manual del Administrador", "prefijo": "Manual_Admini"},
}


def _es_administrador(user):
    if not user.is_authenticated:
        return False
    if user.is_superuser or user.is_staff:
        return True
    rol = str(getattr(user, "rol", "") or "").lower()
    try:
        rol_texto = str(user.get_rol_display()).lower()
    except Exception:
        rol_texto = ""
    return "admin" in rol or "admin" in rol_texto


def _buscar_manual(tipo):
    """Devuelve la ruta del PDF cuyo nombre empieza con el prefijo del tipo."""
    config = MANUALES.get(tipo)
    if config is None or not MANUALES_DIR.exists():
        return None
    for archivo in sorted(MANUALES_DIR.glob("*.pdf")):
        if archivo.name.startswith(config["prefijo"]):
            return archivo
    return None


@login_required
def ver_manual(request, tipo):
    if tipo not in MANUALES:
        raise Http404("Manual no encontrado")

    if tipo == "administrador" and not _es_administrador(request.user):
        raise PermissionDenied

    ruta = _buscar_manual(tipo)
    if ruta is None:
        raise Http404(f"No se encontró el manual en: {MANUALES_DIR}")

    descargar = request.GET.get("descargar") == "1"
    return FileResponse(
        open(ruta, "rb"),
        content_type="application/pdf",
        as_attachment=descargar,
        filename=ruta.name,
    )


def _manuales_para(user):
    """Lista de manuales con su estado, para mostrar en la plantilla."""
    es_admin = _es_administrador(user)
    lista = []
    for clave, config in MANUALES.items():
        lista.append({
            "clave": clave,
            "titulo": config["titulo"],
            "disponible": _buscar_manual(clave) is not None,
            "permitido": clave != "administrador" or es_admin,
        })
    return lista


class SoporteForm(forms.Form):
    asunto = forms.CharField(
        max_length=150,
        widget=forms.TextInput(attrs={"class": "form-control ayd-input", "placeholder": "Asunto"}),
    )
    mensaje = forms.CharField(
        widget=forms.Textarea(attrs={"class": "form-control ayd-input", "rows": 4, "placeholder": "Cuéntanos tu duda..."}),
    )


# ── Contenido de ayuda (se edita aquí) ──
CATEGORIAS = {
    "ventas": {"nombre": "Ventas", "icono": "bi-cart-fill"},
    "compras": {"nombre": "Compras", "icono": "bi-bag-fill"},
    "inventario": {"nombre": "Inventario", "icono": "bi-box-seam-fill"},
    "devoluciones": {"nombre": "Devoluciones", "icono": "bi-arrow-return-left"},
}

GUIAS = [
    {"cat": "ventas", "titulo": "Cómo registrar una venta",
     "contenido": "Ve a Ventas, elige el cliente, agrega los productos y confirma el pago."},
    {"cat": "compras", "titulo": "Cómo crear una orden de compra",
     "contenido": "Ve a Compras, selecciona el proveedor, agrega los productos y guarda la orden."},
    {"cat": "inventario", "titulo": "Cómo consultar el stock",
     "contenido": "Entra a Inventario para ver las existencias de cada producto."},
    {"cat": "devoluciones", "titulo": "Cómo registrar una devolución",
     "contenido": "Ve a Devoluciones, busca la venta original, elige el motivo y confirma."},
]

FAQS = [
    {"cat": "ventas", "titulo": "¿Puedo anular una venta?",
     "contenido": "Sí, desde el detalle de la venta, si tienes permisos para hacerlo."},
    {"cat": "devoluciones", "titulo": "¿Se restaura el stock en una devolución?",
     "contenido": "Sí, si marcas la opción de restaurar stock al registrar la devolución."},
    {"cat": "inventario", "titulo": "¿Por qué no me aparece un producto?",
     "contenido": "Verifica que el producto esté activo y que lo estés buscando por su nombre correcto."},
    {"cat": "compras", "titulo": "¿Cómo recibo una orden de compra?",
     "contenido": "Abre la orden y confirma la recepción para que el stock se actualice."},
]


def _armar(items, inicio=1):
    lista = []
    for i, it in enumerate(items, start=inicio):
        cat = CATEGORIAS[it["cat"]]
        lista.append({
            "pk": i,
            "titulo": it["titulo"],
            "contenido": it["contenido"],
            "cat_slug": it["cat"],
            "categoria": cat["nombre"],
            "icono": cat["icono"],
        })
    return lista


def index(request):
    if request.method == "POST":
        form = SoporteForm(request.POST)
        if form.is_valid():
            messages.success(request, "Tu mensaje fue enviado. Te responderemos pronto.")
            return redirect("ayuda_index")
    else:
        form = SoporteForm()

    guias = _armar(GUIAS)
    faqs = _armar(FAQS, inicio=100)

    categorias = []
    for slug, cat in CATEGORIAS.items():
        total = sum(1 for x in GUIAS + FAQS if x["cat"] == slug)
        categorias.append({"pk": slug, "nombre": cat["nombre"], "icono": cat["icono"], "total": total})

    return render(request, "ayuda/ayuda.html", {
        "form": form,
        "categorias": categorias,
        "total_articulos": len(GUIAS) + len(FAQS),
        "guias": guias,
        "faqs": faqs,
        "manuales": _manuales_para(request.user),
    })
