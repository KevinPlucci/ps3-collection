# Mi Colección PS3 — Funcional

Qué hace la app y cómo se usa. Para instalación, arquitectura y deploy, ver [TECNICO.md](TECNICO.md).

## 1. Para qué sirve

Llevar la colección de juegos **físicos** de PS3: qué ediciones tenés, cuáles te
faltan, qué querés comprar y qué jugaste según tu cuenta PSN. El catálogo cubre las
cinco regiones (América, Europa, Japón, Asia y Corea): 2.142 juegos con 5.632
ediciones, cada una identificada por su serial (por ejemplo `BLUS30490`).

Funciona sin cuenta, guardando todo en el dispositivo. Con cuenta, se sincroniza
entre dispositivos.

## 2. Pantallas

La barra de arriba imita el menú de la PS3 (XMB). Las secciones son:

### Catálogo
- Búsqueda por título o serial. Acepta las palabras en cualquier orden y sin
  apóstrofos: «assassin creed» encuentra «Assassin's Creed».
- Filtros por región, año y estado (tengo / me falta), y orden por título, año o
  cantidad de ediciones. Los filtros quedan recordados.
- Cada juego abre sus ediciones para marcar «Lo tengo».

### Míos
Dos pestañas:
- **Mi colección**: las cajas que escaneaste y lo que marcaste «Lo tengo» a mano.
  Muestra el % del catálogo, juegos, ediciones, escaneados y reparto por región.
  Las escaneadas llevan un ícono de código de barras, y las reediciones (Platinum,
  Essentials…) su etiqueta.
- **Jugados en tu PS3**: lo que trae tu cuenta PSN, con el % de trofeos, la fecha
  del último trofeo y un resumen de trofeos. Acá está «Importar juegos de mi PSN».

Un juego escaneado y jugado aparece en las dos. Cada juego abre su ficha.

### Ficha de un juego
Cuatro tarjetas:
- **Información**: descripción (Wikipedia), datos de la edición, progreso PSN, videos y
  **horas jugadas** (se anotan a mano: PSN no las informa en PS3).
- **Trofeos**: la lista de la cuenta PSN, con filtros por tipo y búsqueda. Son
  fijos: se sincronizan con PSN y no se marcan, agregan ni quitan a mano. Los juegos
  de PS3 sin soporte de trofeos (sobre todo de 2006–2008) lo dicen («Este juego no
  tiene trofeos») y en Mi colección llevan la etiqueta «sin trofeos».
- **Porcentaje**: el avance del checklist del juego.
- **Reseñas**: el foro del juego (ver Comunidad).

En «Ver ediciones», cada copia que tenés suma «Datos de la copia»: estado (sellado, completo,
sin manual, solo el disco), fecha de compra y notas de hasta 500 caracteres.

### Dashboard
Progreso de la colección según el criterio elegido, ediciones que tenés, región
más avanzada, ediciones por año,
progreso por región y últimos agregados.

Desde acá se entra a **Informes**:
- **Para jugar**: los que tenés sin trofeos ni horas, los que están entre 80 % y 99 % y los platinos.
- **Gastos**: total, promedio por copia, por año o mes, por región y las copias más caras. Se
  exporta a CSV (en dólares) y se imprime o guarda como PDF (en la web, no en Android).
- **Casi completo**: juegos a los que les falta una región o una edición, según tu criterio, y
  sagas de tres o más a las que les falta un juego (agrupadas por el título).
- **Horas jugadas**: los más jugados.

### Comunidad
- Las últimas reseñas y un buscador para abrir el foro de cualquier juego del catálogo.
- Cada cuenta escribe **una reseña por juego** (puntaje de 1 a 10 y texto) y las respuestas que
  quiera. Lo propio se edita o se borra; lo ajeno se puede reportar.
- Se firma con el nombre y la inicial del apellido. La cuenta demo solo lee. Necesita conexión.

### Wishlist
Juegos que querés, con prioridad, región preferida y precio máximo. Muestra el
presupuesto estimado, tiene buscador y se puede exportar o compartir.

### Escanear
- Cámara del celular o de la PC, o el código escrito a mano (EAN/UPC, se verifica
  el dígito de control).
- Dos modos: **Agregar a Míos** (lo escaneado se suma a la colección) o **Solo
  consultar** (dice si ya lo tenés, sin tocar nada). Agregar se puede deshacer.
- Código conocido: resultado al instante.
- Código que ya vinculó otra gente: si es confiable (dos personas o más coinciden, o lo verificó
  un administrador) se agrega solo; si no, aparece como sugerencia.
- Código nuevo: la app consulta una base pública de códigos y reconoce el juego.
  - Si la edición no deja dudas (por la región que indica el código y la
    reedición que nombra la tienda), se vincula y se agrega sola.
  - Si hay varias posibles, ofrece las de esa región para elegir con un toque
    («Ver las N ediciones» muestra todas).
  - Si la base no responde, se busca a mano.
- «¿Vínculo equivocado?» deshace un vínculo; no se vuelve a vincular solo.
- Cada código se vincula una sola vez y queda en tu cuenta.
- La app ya trae vinculadas algunas cajas PAL (la lista de variantes de Redump, con su
  Platinum o Essentials): esas se reconocen al instante y sin conexión.
- Al escanear aparece un cartel con el juego, el resultado y «Escanear otro» / «Deshacer».

### Ajustes
- **Cuenta y sincronización:** estado de la nube; cambiar nombre, cambiar contraseña
  (pide la actual) y borrar la cuenta con todos sus datos (escribiendo BORRAR). La
  cuenta demo no se puede modificar.
- **Cuenta PSN:** token NPSSO.
- **Criterio de colección.**
- **Tema del XMB:** modo oscuro, claro o según el sistema; color según el mes o fijo;
  onda animada.
- **Idioma:** español o inglés (toda la app).
- **Moneda:** dólares o pesos argentinos. La cotización se actualiza sola (DolarApi:
  blue, oficial, tarjeta o MEP) o la escribís vos. Los precios se guardan en dólares.
- **Compartir mi colección:** un link de solo lectura que se ve sin cuenta: tu nombre, tus
  ediciones y su estado. Se puede cambiar o apagar cuando quieras.
- **Administración** (solo administradores): abre el panel.
- **Respaldos** (JSON y CSV) y **Acerca de:** versión, de dónde salen los datos, con
  qué está hecha y dónde se guarda cada cosa.

### Administración
Solo para administradores (los de `ADMIN_EMAILS` o los que nombre otro administrador):
- **Moderación:** lo denunciado, con su motivo: ocultar, volver a mostrar o descartar la denuncia.
- **Usuarios:** buscar, dar o quitar el rol, suspender o reactivar. Nadie se cambia a sí mismo.
- **Catálogo:** alta, baja y modificación de juegos y ediciones, y código de barras verificado.
  Una edición que alguien usa no se puede dar de baja; las bajas se restauran.
- **Registro:** quién hizo qué y cuándo.

## 3. Cuenta PSN

- Se vincula pegando el token NPSSO en Ajustes (64 caracteres).
- Guardar un token distinto sincroniza solo.
- **Solo quedan los datos de la cuenta vinculada**: al cambiar de cuenta se borran
  el progreso y los trofeos de juegos que la nueva no tiene, y se saca de Míos lo
  que había puesto esa importación.
- Lo que agregaste a mano o escaneaste **nunca** lo saca la sincronización.
- PSN solo muestra los juegos de PS3 a través de sus trofeos (las listas de jugados y
  de compras son de PS4/PS5): un juego sin trofeos no aparece en la cuenta. Esos se
  reconocen por una lista publicada (guía de PSU, 2021).

## 4. Reglas y criterios

- **Criterio de colección** (Ajustes): un juego cuenta como completo con una
  edición cualquiera, con una por región, o con todas las ediciones.
- **PSN no sabe la región del disco.** Al importar pone la primera edición del
  juego (orden América → Europa → Japón → Asia → Corea), que va a «Jugados».
  Escanear tu caja reemplaza esa suposición por la edición real («Deshacer» la devuelve).
- **Platinum y otras reediciones.** La Platinum europea lleva el mismo serial que
  la original (con «/P» en la caja), así que el catálogo no la separa. Al escanearla
  se elige la edición de tu región y la caja queda anotada como Platinum. Lo mismo
  con Greatest Hits, Essentials y The Best. Las reediciones con serial propio
  (algunas Greatest Hits americanas, las The Best japonesas) sí son ediciones aparte.
- **Región por el código de barras.** El prefijo del código dice dónde se registró:
  EE. UU./Canadá/Latinoamérica → América; Europa, Rusia, Australia → Europa;
  Japón → Japón o Asia; Corea → Corea. Excepción: Sony usa el mismo prefijo
  americano (0711719) también en Europa, así que esos pueden ser de las dos.
- **Validación de datos**: email, nombres, contraseña (8–72), token NPSSO, códigos
  EAN/UPC, precios y respaldos se validan en la app y otra vez en la base.

## 5. Sin conexión

La app se instala como aplicación (PWA) y funciona sin red con las carátulas ya
vistas. Lo que cambies sin red se sube al volver a abrir la app con conexión. Al
abrir, manda lo que está en la nube más lo que ese dispositivo no llegó a subir.

## 6. Historial

| Fase | Qué trajo |
|---|---|
| 0 | Proyecto, esquema de base y catálogo de 5 regiones |
| 1 | Catálogo con búsqueda, filtros, ediciones, carátulas y respaldos |
| 2 | Cuentas (email y Google) y sincronización |
| 3 | Dashboard |
| 4 | Wishlist |
| 5 | Precios de mercado (se quitó en dic. 2026: PriceCharting es pago) |
| 6 | Escáner, vínculos de códigos, app de Android |
| 7 | PWA sin conexión, sync de wishlist y códigos |
| Oct–nov 2026 | Rediseño estilo XMB, validaciones, trofeos fijos según PSN, una sola cuenta PSN, reconocimiento de juegos por código de barras, Míos en dos pestañas, reediciones (Platinum) |
| Dic 2026 | Reseñas, administración, informes, datos de cada copia, horas, link público, códigos de la comunidad y mejora diaria automática |
| Nov 2026 | Años del catálogo corregidos (2006–2018), Dashboard con escaneados/PSN/tipo de caja, Wishlist con edición exacta, cartel de escaneo, modo claro, inglés, moneda y gestión de la cuenta |
