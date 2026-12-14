from django.views.decorators.http import require_POST
from django.contrib.auth import get_user_model
from django.http import JsonResponse
from django.shortcuts import redirect

def _guardar(request, valor):
    if request.user.is_authenticated:
        get_user_model().objects.filter(pk=request.user.pk).update(ocultar_guia_inicio=valor)
    return redirect("principal")


@require_POST
def guia_ocultar(request):
    return _guardar(request, True)


@require_POST
def guia_mostrar(request):
    return _guardar(request, False)

@require_POST
def guia_minimizar(request):
    request.session["guia_minimizada"] = request.POST.get("estado") == "1"
    return JsonResponse({"ok": True})
