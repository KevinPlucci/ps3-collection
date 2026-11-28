-- «Borrar mi cuenta» desde Ajustes: cada usuario puede borrar solo la suya.
-- Sus filas (colección, wishlist, códigos, checklist, PSN) se van con ella:
-- todas las tablas de usuario tienen user_id ... on delete cascade.
-- La cuenta demo la comparte todo el que prueba la app: esa no se borra.
create or replace function borrar_mi_cuenta() returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  correo text;
begin
  if uid is null then
    raise exception 'hay que iniciar sesión' using errcode = '42501';
  end if;
  select email into correo from auth.users where id = uid;
  if correo = 'kmplucci9911+demo@gmail.com' then
    raise exception 'la cuenta demo no se puede borrar' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function borrar_mi_cuenta() from public, anon;
grant execute on function borrar_mi_cuenta() to authenticated;
