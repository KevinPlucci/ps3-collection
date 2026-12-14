/**
 * Ediciones de PS3 de las que se conocen copias «Not for Resale» (las que
 * traen el código genérico 0 00000 00000 0). El escáner las muestra primero
 * al leer ese código; el resto del catálogo sigue debajo.
 *
 * No hay una base completa: estas listas son parciales, hechas por
 * coleccionistas.
 * - Europa: filas «Promo» y «Review Code» de la «Sony PlayStation 3 - PAL
 *   Packaging Variant List» de la wiki de Redump. Ahí el serial es exacto.
 * - América: «Not for Resale Games» de playstation3-center.com (copias de los
 *   packs con consola o accesorios). Esa lista nombra el juego pero no la
 *   edición, así que van todas sus ediciones americanas del catálogo.
 *   Las cajas de esos packs con serial propio (BCUS-90xxx) salen del campo
 *   «productCode» de cada ficha «Not for Resale» del mismo sitio; las que no
 *   estaban en GameTDB ni en Redump se agregaron al catálogo (EDICIONES_EXTRA
 *   en scripts/build_seed.py).
 * - Latinoamérica: cajas reales «PROHIBIDA SU REVENTA» de los packs de Sony
 *   (la etiqueta tapa el código de barras; en el lomo va el número de
 *   producto de Sony, no el serial).
 */
export const NFR_CONOCIDOS: ReadonlySet<string> = new Set([
  // América
  'BCUS90162', 'BCUS90259', 'BCUS90260', 'BCUS90528', 'BCUS90640', 'BCUS90641', 'BCUS90664', 'BCUS90675', 'BCUS90769',
  'BCUS98103', 'BCUS98106', 'BCUS98107', 'BCUS98116', 'BCUS98119', 'BCUS98120', 'BCUS98123', 'BCUS98124',
  'BCUS98125', 'BCUS98127', 'BCUS98135', 'BCUS98137', 'BCUS98148', 'BCUS98152', 'BCUS98153', 'BCUS98154',
  'BCUS98167', 'BCUS98175', 'BCUS98176', 'BCUS98177', 'BCUS98180', 'BCUS98183', 'BCUS98184', 'BCUS98190',
  'BCUS98199', 'BCUS98207', 'BCUS98208', 'BCUS98229', 'BCUS98242', 'BCUS98248', 'BCUS98253', 'BCUS98254',
  'BCUS98257', 'BCUS98262', 'BCUS98266', 'BCUS98279', 'BCUS98282', 'BCUS98286', 'BCUS98289', 'BCUS98290',
  'BCUS98365', 'BCUS98366', 'BCUS98374', 'BCUS98379', 'BCUS98394', 'BCUS99069', 'BCUS99075', 'BCUS99086',
  'BCUS99089', 'BCUS99198', 'BLUS30279', 'BLUS30436', 'BLUS30483', 'BLUS30515', 'BLUS30534', 'BLUS30546',
  'BLUS30591', 'BLUS30622', 'BLUS30625', 'BLUS30638', 'BLUS30705', 'BLUS30752', 'BLUS30755', 'BLUS30757',
  'BLUS30838', 'BLUS30887', 'BLUS30962', 'BLUS30973', 'BLUS30991', 'BLUS30998', 'BLUS31003', 'BLUS31035',
  'BLUS31156', 'BLUS31179', 'BLUS31434', 'BLUS31436', 'BLUS31485', 'BLUS41019', 'BLUS90262',
  // América, cajas de packs con serial propio (fichas de playstation3-center.com)
  'BCUS90080', 'BCUS90083', 'BCUS90084', 'BCUS90085', 'BCUS90161', 'BCUS90164', 'BCUS90166', 'BCUS90167',
  'BCUS90170', 'BCUS90177', 'BCUS90258', 'BCUS90266', 'BCUS90272', 'BCUS90275', 'BCUS90527', 'BCUS90565',
  'BCUS90604', 'BCUS90605', 'BCUS90774', 'BCUS90775', 'BCUS90816', 'BCUS90817', 'BCUS90918', 'BCUS90932',
  'BCUS90947', 'BCUS91551', 'BCUS94327', 'BLUS90657', 'BCUS98111', 'BLUS41044', 'BLUS30057',
  // Latinoamérica, «PROHIBIDA SU REVENTA»
  'BLUS31181', // Destiny (pack PS3 2014; lomo «BLUS 3000472»)
  // Europa
  'BCES00001', 'BCES00002', 'BCES00004', 'BCES00005', 'BCES00216', 'BLES00308', 'BCES00351', 'BCES00366',
  'BCES00367', 'BCES00381', 'BCES00484', 'BLES00538', 'BCES00548', 'BLES00578', 'BCES00646', 'BLES00659',
  'BCES00757', 'BLES00787', 'BCES00829', 'BLES00833', 'BLES00933', 'BCES00935', 'BLES00942', 'BLES00986',
  'BLES00991', 'BCES01010', 'BLES01084', 'BCES01097', 'BCES01118', 'BCES01325', 'BCES01435', 'BCES01505',
  'BLES01532', 'BLES01731', 'BLES01807', 'BLES01857', 'BCES01908', 'BLES01911', 'BLES01941', 'BCES02044',
  'BLES02061',
]);
