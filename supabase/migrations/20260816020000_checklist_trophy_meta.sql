-- Metadata de trofeos importados de PSN en el checklist (feedback Míos):
--   icon_url  -> ícono real del trofeo (CDN de PSN)
--   detail    -> descripción del trofeo
--   hidden    -> trofeo oculto ("?" en la consola): si no está desbloqueado,
--                no se muestra su nombre
alter table checklist_items add column detail text;
alter table checklist_items add column icon_url text;
alter table checklist_items add column hidden boolean not null default false;
