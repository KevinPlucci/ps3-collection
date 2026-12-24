// Panel de administración: permisos, usuarios, moderación y ABM del catálogo.
import { auth, crearEntorno, cuentaNueva, Entorno } from './entorno';

describe('administración', () => {
  let e: Entorno;
  let admin: Awaited<ReturnType<typeof cuentaNueva>>;
  const api = () => e.api();
  const get = (ruta: string) => api().get(`/admin/${ruta}`).set(auth(admin.token));
  const patch = (ruta: string, cuerpo: object) => api().patch(`/admin/${ruta}`).set(auth(admin.token)).send(cuerpo);
  const post = (ruta: string, cuerpo: object) => api().post(`/admin/${ruta}`).set(auth(admin.token)).send(cuerpo);

  beforeAll(async () => {
    e = await crearEntorno({ ADMIN_EMAILS: 'Jefe@ps3.test' });
    admin = await cuentaNueva(e);
    await e.db.query(`update users set role = 'admin' where id = $1`, [admin.id]);
  });
  afterAll(() => e.cerrar());

  it('ninguna ruta de admin responde a un usuario común, y perder el rol vale al instante', async () => {
    const u = await cuentaNueva(e);
    for (const ruta of ['resumen', 'registro', 'usuarios', 'publicaciones', 'juegos']) {
      await api().get(`/admin/${ruta}`).expect(401);
      await api().get(`/admin/${ruta}`).set(auth(u.token)).expect(403);
      await get(ruta).expect(200);
    }
    await api().patch(`/admin/usuarios/${u.id}`).set(auth(u.token)).send({ rol: 'admin' }).expect(403);
    await api().post('/admin/juegos').set(auth(u.token)).send({ titulo: 'x' }).expect(403);
    // tampoco por la puerta de atrás
    await api().patch('/cuenta').set(auth(u.token)).send({ role: 'admin' }).expect(400);

    await patch(`usuarios/${u.id}`, { rol: 'admin' }).expect(204);
    await api().get('/admin/resumen').set(auth(u.token)).expect(200);
    expect((await api().get('/cuenta').set(auth(u.token))).body.esAdmin).toBe(true);
    await patch(`usuarios/${u.id}`, { rol: 'usuario' }).expect(204);
    await api().get('/admin/resumen').set(auth(u.token)).expect(403);
  });

  it('suspender corta las sesiones y el login; reactivar lo devuelve', async () => {
    const u = await cuentaNueva(e);
    await patch(`usuarios/${u.id}`, { suspendido: true }).expect(204);
    await api().get('/coleccion').set(auth(u.token)).expect(401);
    await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    const login = () => api().post('/auth/login').send({ email: u.email, password: u.password });
    expect((await login().expect(403)).body.code).toBe('cuenta_suspendida');
    await patch(`usuarios/${u.id}`, { suspendido: false }).expect(204);
    await login().expect(200);
  });

  it('no se puede tocar la propia cuenta ni a un admin fijo; el listado no filtra secretos', async () => {
    expect((await patch(`usuarios/${admin.id}`, { rol: 'usuario' }).expect(400)).body.code).toBe('es_tu_cuenta');
    const jefe = await cuentaNueva(e);
    await e.db.query(`update users set email = 'jefe@ps3.test' where id = $1`, [jefe.id]);
    await api().get('/admin/resumen').set(auth(jefe.token)).expect(200);
    await patch(`usuarios/${jefe.id}`, { suspendido: true }).expect(403);
    const { body } = await get('usuarios?buscar=jefe@').expect(200);
    expect(body.usuarios).toHaveLength(1);
    expect(body.usuarios[0]).toMatchObject({ rol: 'admin', fijo: true });
    expect(JSON.stringify(body)).not.toMatch(/hash|npsso|token/i);
    // los comodines de SQL se buscan como texto
    expect((await get('usuarios?buscar=%25').expect(200)).body.total).toBe(0);
  });

  it('modera: una denuncia aparece, se oculta para todos y se puede volver a mostrar', async () => {
    const [a, b] = [await cuentaNueva(e), await cuentaNueva(e)];
    const juego = 'the last of us';
    const { body: r } = await api().post('/foro/resenas').set(auth(a.token)).send({ juego, puntaje: 1, texto: 'spam' }).expect(201);
    const reportar = (t: string) => api().post(`/foro/publicaciones/${r.id}/reportar`).set(auth(t)).send({ motivo: 'es spam' });
    await reportar(a.token).expect(400);
    await reportar(b.token).expect(204);
    const lista = (await get('publicaciones').expect(200)).body.publicaciones;
    expect(lista).toEqual([expect.objectContaining({ id: r.id, denuncias: ['es spam'], oculta: false })]);
    const cantidad = async (t: string) => (await api().get('/foro').query({ juego }).set(auth(t))).body;
    await patch(`publicaciones/${r.id}`, { oculta: true }).expect(204);
    expect((await cantidad(b.token)).cantidad).toBe(0);
    expect((await cantidad(a.token)).mia).toMatchObject({ oculta: true });
    await patch(`publicaciones/${r.id}`, { oculta: false }).expect(204);
    expect((await cantidad(b.token)).cantidad).toBe(1);
    expect((await get('publicaciones')).body.total).toBe(0);
  });

  it('ABM del catálogo: lo nuevo se puede tener enseguida y viaja en /catalogo/cambios', async () => {
    const u = await cuentaNueva(e);
    const cambios = async () => (await api().get('/catalogo/cambios').expect(200)).body;
    const { body: j } = await post('juegos', { titulo: 'Juego de Prueba: Edición' }).expect(201);
    expect(j.clave).toBe('juego de prueba edicion');
    await post('juegos', { titulo: 'juego de prueba   EDICIÓN' }).expect(409);
    await post('juegos', { titulo: '***' }).expect(400);
    const { body: ed } = await post(`juegos/${j.id}/ediciones`, { serial: 'blus-99901', region: 'NTSC-U', anio: 2010, ean: '7000000000028' }).expect(201);
    await post(`juegos/${j.id}/ediciones`, { serial: 'BLUS30443', region: 'NTSC-U' }).expect(409);
    await post(`juegos/${j.id}/ediciones`, { serial: 'X1', region: 'NTSC-U' }).expect(400);
    expect(await cambios()).toMatchObject({
      juegos: [{ k: j.clave, t: 'Juego de Prueba: Edición' }], ediciones: [{ k: j.clave, id: 'BLUS99901', r: 'NTSC-U', y: 2010, ft: null }], bajas: [],
    });
    // verificado por un admin: confiable sin que nadie lo haya vinculado
    expect((await api().get('/codigos/comunidad/7000000000028').set(auth(u.token))).body).toMatchObject({ serial: 'BLUS99901', confiable: true });

    // en uso no se da de baja; libre, sí, y se puede restaurar
    const tengo = (cuerpo: object) => api().patch('/coleccion').set(auth(u.token)).send(cuerpo).expect(200);
    expect((await tengo({ upsert: ['BLUS99901'] })).body.ignorados).toEqual([]);
    expect((await patch(`ediciones/${ed.id}/baja`, { baja: true }).expect(409)).body.code).toBe('edicion_en_uso');
    await tengo({ remove: ['BLUS99901'] });
    await patch(`ediciones/${ed.id}/baja`, { baja: true }).expect(204);
    expect(await cambios()).toMatchObject({ ediciones: [], bajas: ['BLUS99901'] });
    await patch(`ediciones/${ed.id}/baja`, { baja: false }).expect(204);
    await patch(`ediciones/${ed.id}`, { region: 'PAL', titulo: 'Otra' }).expect(204);
    await patch(`juegos/${j.id}`, { titulo: 'Título corregido' }).expect(204);
    expect(await cambios()).toMatchObject({ juegos: [{ k: j.clave, t: 'Título corregido' }], ediciones: [{ r: 'PAL', y: 0, ft: 'Otra' }] });

    const registro = (await get('registro')).body as { accion: string; admin: string }[];
    expect(registro[0]).toMatchObject({ accion: 'juego.editar', admin: admin.email });
    await e.db.query(`delete from games where norm_key = $1`, [j.clave]);
  });
});
