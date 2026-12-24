# Informe: qué entra, qué sale, qué toca y qué no

Diciembre de 2026. Cubre la versión con comunidad, administración e informes. Los diagramas
se editan abriendo los `.excalidraw` de [diagramas/](diagramas/) en <https://excalidraw.com>.

| Diagrama | Archivo |
|---|---|
| Flujo de los recorridos principales | [flujo.png](diagramas/flujo.png) · [flujo.excalidraw](diagramas/flujo.excalidraw) |
| Arquitectura | [arquitectura.png](diagramas/arquitectura.png) · [arquitectura.excalidraw](diagramas/arquitectura.excalidraw) |
| Clases (UML) | [uml.png](diagramas/uml.png) · [uml.excalidraw](diagramas/uml.excalidraw) |
| Casos de uso | [casos.png](diagramas/casos.png) · [casos.excalidraw](diagramas/casos.excalidraw) |

![Diagramas de flujo](diagramas/flujo.png)

## 1. Qué hace cada parte nueva

| Función | Entra | Sale | Guarda en | No toca |
|---|---|---|---|---|
| Datos de la copia | estado, fecha (2006 a hoy), nota de hasta 500 caracteres | se ven en la edición, en Gastos y en el respaldo | dispositivo y `collection_items` | ediciones que no tenés |
| Horas jugadas | horas, a mano | ranking y total | dispositivo y `game_playtime` | trofeos y progreso de PSN |
| Informes | colección, precios, horas y PSN | listas, barras, CSV y PDF | nada: se calculan al abrir | ningún dato |
| Link público | prender, cambiar o apagar | página de solo lectura con nombre, ediciones y estado | `users.share_token` | precios, fechas, notas, email |
| Códigos de la comunidad | un código que tu cuenta no conoce | edición, cuántas cuentas coinciden y si es confiable | tu propio vínculo, si se acepta | los vínculos de los demás |
| Reseñas | puntaje de 1 a 10 y texto; respuestas | foro de cada juego y últimas reseñas | `forum_posts` | tu colección |
| Reportes y moderación | motivo; decisión del administrador | publicación oculta o visible | `forum_reports`, `forum_posts.hidden_at`, `admin_log` | el texto ajeno: se oculta, no se edita |
| Usuarios (admin) | rol, suspender o reactivar | sesiones cerradas y reseñas ocultas | `users`, `admin_log` | colección y contraseña de esa cuenta |
| Catálogo (admin) | alta, baja y modificación | el cambio llega a todas las apps al abrirlas | `games`, `editions`, `admin_log` | `catalog.json`; ediciones en uso no se dan de baja |
| Mejora diaria | el código de `dev` | un PR a `main` | rama `dev` | `main`, workflows, migraciones, dependencias, Functions, catálogo |

## 2. Quién puede hacer qué

| | Visita con link | Cuenta demo | Usuario | Administrador |
|---|---|---|---|---|
| Ver una colección compartida | sí | sí | sí | sí |
| Leer reseñas | no | sí | sí | sí |
| Escribir, responder, reportar | no | no | sí | sí |
| Compartir su colección | no | no | sí | sí |
| Moderar, administrar cuentas y catálogo | no | no | no | sí |

La pantalla esconde lo que no corresponde, pero quien decide es la API en cada pedido. Quitar el rol
o suspender una cuenta vale desde el pedido siguiente.

## 3. Qué cambia en lo que ya existía

- **Base:** una migración (`0005_comunidad_admin`) que solo agrega tablas y columnas. No borra ni
  convierte datos. Se aplica sola al arrancar la API.
- **Dispositivo:** los datos guardados conservan su formato; se suman los de copias y horas. Los
  respaldos viejos se siguen pudiendo importar.
- **Navegación:** una pestaña más (Comunidad), una tarjeta más en la ficha (Reseñas), Informes
  desde el Dashboard, y Compartir y Administración desde Ajustes.
- **Sin cambios:** login, sesiones, PSN, wishlist, carátulas y proceso de publicación.

## 4. Cómo se probó

| Prueba | Cantidad |
|---|---|
| Unitarias del front | 208 |
| API contra Postgres real | 85 |
| Punta a punta en Chrome, con app y API reales | 10 |
| Traducciones al inglés | sin faltantes |

Además se revisaron capturas de las pantallas nuevas en 1280 px y 390 px en modo oscuro, y las principales en modo
claro a 1280 px. Ahí apareció, y se corrigió, un error anterior: en claro los diálogos quedaban con
fondo negro y el título no se leía.

## 5. Límites conocidos

- Las sagas se agrupan por el título: una con nombres distintos no se detecta.
- «Para jugar» depende de haber importado PSN o anotado horas.
- El foro y el panel necesitan conexión. No hay avisos cuando alguien responde una reseña.
- Un juego nuevo del panel aparece sin carátula propia hasta la próxima revisión del catálogo.
- La vista previa de `dev` usa la API y la base de producción.
- El PDF se genera con la impresión del navegador; en Android queda el CSV.
