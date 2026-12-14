from django.contrib.auth.signals import user_logged_in
from django.dispatch import receiver

from app.models import (
    Categoria, Marca, Producto, PresentacionProducto, Lote, DetalleProducto,
)
ROLES_CON_GUIA = ("admin", "empleado")

PASOS = [
    {"titulo": "Crear categorías", "ayuda": "Ej: Aguardiente, Ron, Cerveza",
     "modelo": Categoria, "filtro": {"activo": True},
     "url": "categorias_lista", "boton": "Ir a categorías"},
    {"titulo": "Crear marcas", "ayuda": "Ej: Néctar, Águila, Old Parr",
     "modelo": Marca, "filtro": {},
     "url": "lista_marcas", "boton": "Ir a marcas"},
    {"titulo": "Crear productos", "ayuda": "Nombre, descripción y categoría",
     "modelo": Producto, "filtro": {},
     "url": "lista_productos", "boton": "Ir a productos"},
    {"titulo": "Crear presentaciones", "ayuda": "Botella, media, caja x12 con su precio",
     "modelo": PresentacionProducto, "filtro": {},
     "url": "presentacion_lista", "boton": "Ir a presentaciones"},
    {"titulo": "Completar el detalle del producto", "ayuda": "Marca, código de barras y vencimiento",
     "modelo": DetalleProducto, "filtro": {},
     "url": "detalle_producto_lista", "boton": "Ir al detalle"},
    {"titulo": "Registrar lotes", "ayuda": "Entradas de stock con costo y bodega",
     "modelo": Lote, "filtro": {},
     "url": "lote_list", "boton": "Ir a lotes"},
]


def obtener_pasos_iniciales():
    pasos = []
    actual_asignado = False
    for numero, p in enumerate(PASOS, start=1):
        cantidad = p["modelo"].objects.filter(**p["filtro"]).count()
        hecho = cantidad > 0
        es_actual = not hecho and not actual_asignado
        if es_actual:
            actual_asignado = True
        pasos.append({
            "numero": numero, "titulo": p["titulo"], "ayuda": p["ayuda"],
            "url": p["url"], "boton": p["boton"],
            "cantidad": cantidad, "hecho": hecho, "es_actual": es_actual,
        })
    completados = sum(1 for p in pasos if p["hecho"])
    return {
        "pasos": pasos,
        "completados": completados,
        "total": len(pasos),
        "todo_listo": completados == len(pasos),
    }


def contexto_guia_inicio(request):
    """Admin y empleado ven la guía; si la ocultó, no se hacen consultas."""
    if request.session.get("usuario_rol") not in ROLES_CON_GUIA or not request.user.is_authenticated:
        return {"guia_inicio": None}
    if request.user.ocultar_guia_inicio:
        return {"guia_inicio": {"oculta": True}}
    guia = obtener_pasos_iniciales()
    guia["oculta"] = False
    guia["minimizada"] = request.session.get("guia_minimizada", False)
    return {"guia_inicio": guia}

@receiver(user_logged_in)
def reiniciar_guia_al_iniciar_sesion(sender, request, user, **kwargs):
    request.session.pop("guia_minimizada", None)
