from decimal import Decimal
from django import forms
from django.utils import timezone
from app.validators import validar_nombre_producto, validar_nombre_presentacion, validar_numero_lote, validar_producto_unico, validar_presentacion_unica
from app.models import (
    Proveedor, Compra, Producto, Lote, Categoria, PresentacionProducto,
    AgendaInventario,
)
from app.models import Proveedor, Compra, Producto, Lote, Categoria, PresentacionProducto
from app.models import DetalleProducto


#-----DETALLE PRODUCTO-----#
class DetalleProductoForm(forms.ModelForm):
    class Meta:
        model = DetalleProducto
        fields = ['codigo_barras', 'marca', 'fecha_vencimiento', 'descripcion']
        widgets = {
            'codigo_barras': forms.TextInput(attrs={
                'class': 'form-control',
                'placeholder': 'Ej: 7702001234567',
            }),
            'marca': forms.Select(attrs={
                'class': 'form-select',
            }),
            'fecha_vencimiento': forms.DateInput(attrs={
                'class': 'form-control',
                'type': 'date',
            }),
            'descripcion': forms.Textarea(attrs={
                'class': 'form-control',
                'rows': 2,
                'placeholder': 'Descripción del detalle (opcional)…',
            }),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Solo marcas activas para elegir
        if 'marca' in self.fields:
            self.fields['marca'].queryset = self.fields['marca'].queryset.model.objects.filter(estado='activo')

    def clean_fecha_vencimiento(self):
        fecha = self.cleaned_data.get('fecha_vencimiento')
        if fecha and fecha < timezone.now().date():
            raise forms.ValidationError('La fecha de vencimiento no puede estar en el pasado.')
        return fecha

    def clean_codigo_barras(self):
        codigo = self.cleaned_data.get('codigo_barras', '').strip()
        if not codigo:
            raise forms.ValidationError('El código de barras es obligatorio.')
        qs = DetalleProducto.objects.filter(codigo_barras=codigo)
        if self.instance.pk:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise forms.ValidationError('Ese código de barras ya está registrado.')
        return codigo

#-----PROVEEDOR-----#
class ProveedorForm(forms.ModelForm):
    class Meta:
        model = Proveedor
        fields = [
            'nombre_empresa',
            'nit_proveedores',
            'correo',
            'telefono',
            'tipo_proveedor',
            'observacion'
        ]
        widgets = {
            'nombre_empresa': forms.TextInput(attrs={'class': 'form-control prod-input', 'required': True}),
            'nit_proveedores': forms.TextInput(attrs={'class': 'form-control prod-input', 'required': True}),
            'correo': forms.EmailInput(attrs={'class': 'form-control prod-input'}),
            'telefono': forms.TextInput(attrs={'class': 'form-control prod-input'}),
            'tipo_proveedor': forms.Select(attrs={'class': 'form-select prod-input'}),
            'observacion': forms.Textarea(attrs={'class': 'form-control prod-input', 'rows': 3}),
        }

    def clean_nit_proveedores(self):
        nit = (self.cleaned_data.get('nit_proveedores') or '').strip()
        qs = Proveedor.objects.filter(pk=nit)
        if self.instance and self.instance.pk:
            qs = qs.exclude(pk=self.instance.pk)
        if nit and qs.exists():
            raise forms.ValidationError('Ya existe un proveedor registrado con ese NIT.')
        return nit

    def clean_telefono(self):
        telefono = (self.cleaned_data.get('telefono') or '').strip()
        if telefono:
            qs = Proveedor.objects.filter(telefono=telefono)
            if self.instance and self.instance.pk:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise forms.ValidationError('Ya existe un proveedor registrado con ese teléfono.')
        return telefono

#-----COMPRA-----#
class NuevaCompraForm(forms.Form):
    proveedor = forms.ModelChoiceField(
        queryset=Proveedor.objects.all(),
        required=False,
        widget=forms.Select(attrs={'class': 'form-select form-select-lg', 'id': 'formCompraProveedor'}),
        label="Proveedor"
    )
    producto = forms.ModelChoiceField(
        queryset=Producto.objects.filter(activo=True),
        widget=forms.Select(attrs={'class': 'form-select form-select-lg', 'required': True, 'id': 'formCompraProducto'}),
        label="Producto"
    )
    lote = forms.ModelChoiceField(
        queryset=Lote.objects.all(),
        required=False,
        widget=forms.Select(attrs={'class': 'form-select form-select-lg', 'id': 'formCompraLote'}),
        label="Lote (Opcional)"
    )
    cantidad = forms.IntegerField(
        min_value=1,
        max_value=1_000_000,
        initial=1,
        widget=forms.NumberInput(attrs={'class': 'form-control form-control-lg', 'placeholder': 'Ej: 10', 'required': True, 'id': 'formCompraCantidad', 'inputmode': 'numeric', 'pattern': '[0-9]*', 'step': '1'}),
        label="Cantidad"
    )
    precio_unitario = forms.DecimalField(
        min_value=Decimal('0.01'),
        max_value=Decimal('999999999.99'),
        max_digits=12,
        decimal_places=2,
        widget=forms.NumberInput(attrs={'class': 'form-control form-control-lg', 'step': '1', 'inputmode': 'numeric', 'pattern': '[0-9]*', 'placeholder': 'Ej: 25000', 'required': True, 'id': 'formCompraPrecio'}),
        label="Precio Unitario ($)"
    )
    estado = forms.ChoiceField(
        choices=[
            ('pendiente', 'Pendiente de entrega'),
            ('confirmada', 'Confirmada'),
            ('recibida', 'Recibida (Ingresar a inventario)'),
        ],
        initial='recibida',
        required=False,
        widget=forms.Select(attrs={'class': 'form-select form-select-lg', 'id': 'formCompraEstado'}),
        label="Estado de Compra"
    )
    numero_factura = forms.CharField(
        max_length=100,
        required=False,
        widget=forms.TextInput(attrs={'class': 'form-control form-control-lg', 'placeholder': 'Ej: FAC-2026-001', 'id': 'formCompraFactura'}),
        label="N° Factura / Referencia (Opcional)"
    )
    monto_pagado = forms.DecimalField(
        min_value=Decimal('0.00'),
        max_value=Decimal('9999999999.99'),
        max_digits=12,
        decimal_places=2,
        required=False,
        initial=0,
        widget=forms.NumberInput(attrs={'class': 'form-control form-control-lg', 'step': '1', 'inputmode': 'numeric', 'pattern': '[0-9]*', 'placeholder': '0 para crédito total', 'id': 'formCompraPago'}),
        label="Abono Inicial ($)"
    )
    metodo_pago = forms.ChoiceField(
        choices=[
            ('efectivo', 'Efectivo'),
            ('nequi', 'Nequi'),
            ('daviplata', 'Daviplata'),
            ('bancolombia', 'Bancolombia'),
            ('breb', 'Bre-B'),
        ],
        initial='efectivo',
        required=False,
        widget=forms.Select(attrs={'class': 'form-select form-select-lg', 'id': 'formCompraMetodoPago'}),
        label="Método de Pago"
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if 'producto' in self.fields:
            self.fields['producto'].queryset = (
                Producto.objects.filter(activo=True)
                .select_related('categoria')
                .prefetch_related('presentaciones', 'lotes')
                .order_by('nombre')
            )
        if 'proveedor' in self.fields:
            self.fields['proveedor'].queryset = Proveedor.objects.order_by('nombre_empresa')
        if 'lote' in self.fields:
            self.fields['lote'].queryset = Lote.objects.all().order_by('numero_lote')

    def _solo_digitos(self, campo, obligatorio):
        from app.validators import solo_digitos, MSG_SOLO_DIGITOS
        if not solo_digitos(self.data.get(campo), vacio_ok=not obligatorio):
            raise forms.ValidationError(MSG_SOLO_DIGITOS)

    def clean_cantidad(self):
        self._solo_digitos('cantidad', True)
        return self.cleaned_data['cantidad']

    def clean_precio_unitario(self):
        self._solo_digitos('precio_unitario', True)
        return self.cleaned_data['precio_unitario']

    def clean_monto_pagado(self):
        self._solo_digitos('monto_pagado', False)
        return self.cleaned_data.get('monto_pagado')

    def clean_numero_factura(self):
        from app.validators import limpiar_texto, validar_referencia
        valor = limpiar_texto(self.cleaned_data.get('numero_factura'))
        error = validar_referencia(valor)
        if error:
            raise forms.ValidationError(error)
        return valor

    def clean(self):
        cleaned_data = super().clean()
        cantidad = cleaned_data.get('cantidad') or 0
        precio = cleaned_data.get('precio_unitario') or Decimal('0.00')
        monto_pagado = cleaned_data.get('monto_pagado')

        if monto_pagado is None:
            monto_pagado = Decimal('0.00')
            cleaned_data['monto_pagado'] = monto_pagado

        if monto_pagado < Decimal('0.00'):
            self.add_error('monto_pagado', 'El abono inicial no puede ser negativo.')

        total = Decimal(cantidad) * Decimal(precio)
        if total > Decimal('9999999999.99'):
            self.add_error('precio_unitario', 'El total de la compra no puede superar $9.999.999.999.')
        if total > Decimal('0.00') and monto_pagado > total:
            self.add_error(
                'monto_pagado',
                f'El abono inicial (${monto_pagado:,.2f}) no puede superar el total de la compra (${total:,.2f}).'
            )

        lote = cleaned_data.get('lote')
        producto = cleaned_data.get('producto')
        if lote and producto and lote.producto_id != producto.pk:
            self.add_error('lote', 'El lote seleccionado no pertenece al producto elegido.')

        return cleaned_data
#-----PRODUCTO-----#

class ProductoRegistroForm(forms.ModelForm):
    class Meta:
        
        model  = Producto
        fields = ['nombre', 'descripcion', 'categoria']
        widgets = {
            'nombre': forms.TextInput(attrs={
                'class':       'np-input',
                'placeholder': 'Ej: Cerveza Club Colombia',
            }),
            'descripcion': forms.Textarea(attrs={
                'class': 'np-input',
                'rows':  2,
            }),
            'categoria': forms.Select(attrs={
                'class': 'np-input',
            }),
        }
    def clean_nombre(self):
        nombre = validar_nombre_producto(self.cleaned_data.get('nombre'))
        if not (self.instance.pk and nombre == self.instance.nombre):
            validar_producto_unico(nombre, excluir_pk=self.instance.pk)
        return nombre

class ProductoForm(forms.ModelForm):
    class Meta:
        model  = Producto
        fields = ['nombre', 'descripcion','categoria']
        widgets = {
            'nombre': forms.TextInput(attrs={
                'class':       'gp-input',
                'placeholder': 'Ej: Cerveza Club Colombia',
            }),
            'descripcion': forms.Textarea(attrs={
                'class':       'gp-input',
                'rows':        2,
                'placeholder': 'Descripción opcional…',
            }),
            'categoria': forms.Select(attrs={
                'class': 'gp-input',
            }),
        }
    def clean_nombre(self):
        nombre = validar_nombre_producto(self.cleaned_data.get('nombre'))
        if not (self.instance.pk and nombre == self.instance.nombre):
            validar_producto_unico(nombre, excluir_pk=self.instance.pk)
        return nombre
#-----PRESENTACION-----#

class PresentacionForm(forms.ModelForm):
    class Meta:
        model  = PresentacionProducto
        fields = ['nombre', 'cantidad', 'precio_venta', 'observaciones']
        widgets = {
            'nombre':        forms.TextInput(attrs={'class': 'gp-input', 'placeholder': 'Ej: Six-pack'}),
            'cantidad':      forms.NumberInput(attrs={'class': 'gp-input', 'min': '1'}),
            'precio_venta':  forms.NumberInput(attrs={'class': 'gp-input', 'min': '0.01', 'step': '0.01'}),
            'observaciones': forms.Textarea(attrs={'class': 'gp-input', 'rows': 2}),
        }

    def __init__(self, *args, producto=None, **kwargs):
        super().__init__(*args, **kwargs)
        # Producto dueño de la presentación: se pasa al crear; al editar sale de la instancia
        if producto is None and self.instance.pk:
            producto = self.instance.producto
        self.producto = producto

    def clean_nombre(self):
        nombre = validar_nombre_presentacion(self.cleaned_data.get('nombre'))
        # Al editar, si el nombre no cambió no se revalida (no bloquea presentaciones viejas)
        if self.producto is not None and not (self.instance.pk and nombre == self.instance.nombre):
            validar_presentacion_unica(self.producto, nombre, excluir_pk=self.instance.pk)
        return nombre

    def clean_cantidad(self):
        cantidad = self.cleaned_data.get('cantidad')
        if cantidad is None or cantidad < 1:
            raise forms.ValidationError('La cantidad debe ser 1 o más.')
        return cantidad

    def clean_precio_venta(self):
        precio = self.cleaned_data.get('precio_venta')
        if precio is None or precio <= 0:
            raise forms.ValidationError('El precio debe ser mayor a 0.')
        return precio


#-----LOTE-----#

class LoteForm(forms.ModelForm):
    class Meta:
        model = Lote
        fields = [
            'numero_lote',
            'producto',
            'presentacion',
            'bodega',
            'cantidad_inicial',
            'costo_unitario',
        ]
        widgets = {
            'numero_lote': forms.TextInput(attrs={'class': 'form-control'}),
            'producto': forms.Select(attrs={'class': 'form-select'}),
            'presentacion': forms.Select(attrs={'class': 'form-select'}),
            'bodega': forms.Select(attrs={'class': 'form-select'}),
            'cantidad_inicial': forms.NumberInput(attrs={'class': 'form-control', 'min': '1'}),
            'costo_unitario': forms.NumberInput(attrs={'class': 'form-control', 'step': '0.01', 'min': '0.01'}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['bodega'].required = False
    
    def clean_numero_lote(self):
        valor = (self.cleaned_data.get('numero_lote') or '').strip()

        # Al editar, si el número no cambió no se revalida (no bloquea lotes viejos)
        if self.instance.pk and valor == self.instance.numero_lote:
            return valor

        codigo = validar_numero_lote(valor)

        repetido = Lote.objects.filter(numero_lote__iexact=codigo)
        if self.instance.pk:
            repetido = repetido.exclude(pk=self.instance.pk)
        if repetido.exists():
            raise forms.ValidationError(f'Ya existe un lote con el número "{codigo}".')
        return codigo
        
    def clean_cantidad_inicial(self):
        cantidad = self.cleaned_data.get('cantidad_inicial')
        if cantidad is None or cantidad < 1:
            raise forms.ValidationError('La cantidad inicial debe ser 1 o más.')
        return cantidad

    def clean_costo_unitario(self):
        costo = self.cleaned_data.get('costo_unitario')
        if costo is None or costo <= 0:
            raise forms.ValidationError('El costo unitario debe ser mayor a 0.')
        return costo

    def clean(self):
        cleaned = super().clean()
        producto = cleaned.get('producto')
        presentacion = cleaned.get('presentacion')
        if producto and presentacion and presentacion.producto_id != producto.pk:
            self.add_error('presentacion', 'Esta presentación no pertenece al producto seleccionado.')
        return cleaned
#-----BODEGA-----#

class AgendaInventarioForm(forms.ModelForm):
    class Meta:
        model = AgendaInventario
        # Solo los campos que el usuario llena en el formulario.
        # documento_usuario, estado y completado_por los asigna la vista, no van aquí.
        fields = ['titulo', 'fecha', 'descripcion']
        widgets = {
            'titulo': forms.TextInput(attrs={'class': 'form-control inv-input', 'placeholder': 'Ej: Inventario mensual Junio'}),
            'fecha': forms.DateTimeInput(attrs={'class': 'form-control inv-input', 'type': 'datetime-local'}),
            'descripcion': forms.Textarea(attrs={'class': 'form-control inv-input', 'rows': 3}),
        }


   
        
#-----CATEGORIA-----#
class CategoriaForm(forms.ModelForm):
    class Meta:
        model = Categoria
        fields = ['codigo', 'nombre', 'descripcion', 'subcategoria']
        widgets = {
            'codigo': forms.TextInput(attrs={
                'class': 'form-control',
                'placeholder': 'Ej: CAT-001',
            }),
            'nombre': forms.TextInput(attrs={
                'class': 'form-control',
                'placeholder': 'Ej: Cervezas',
            }),
            'descripcion': forms.Textarea(attrs={
                'class': 'form-control',
                'rows': 2,
                'placeholder': 'Descripción opcional…',
            }),
            'subcategoria': forms.Select(attrs={
                'class': 'form-select',
            }),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Al editar, una categoría no puede aparecer como su propia opción de subcategoria
        if self.instance and self.instance.pk:
            self.fields['subcategoria'].queryset = Categoria.objects.exclude(pk=self.instance.pk)

    def clean_subcategoria(self):
        subcategoria = self.cleaned_data.get('subcategoria')
        if subcategoria and self.instance.pk and subcategoria.pk == self.instance.pk:
            raise forms.ValidationError('Una categoría no puede ser subcategoría de sí misma.')
        return subcategoria

