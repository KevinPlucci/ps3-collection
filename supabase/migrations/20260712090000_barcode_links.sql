-- Vínculos código de barras -> edición, por usuario.
-- Cada usuario construye su mapeo escaneando; a futuro se puede derivar un
-- consenso global hacia editions.barcode_ean.
create table barcode_links (
  user_id    uuid not null references auth.users(id) on delete cascade,
  ean        text not null check (char_length(ean) between 6 and 20),
  edition_id bigint not null references editions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, ean)
);
create index barcode_links_edition_idx on barcode_links (edition_id);

alter table barcode_links enable row level security;

create policy "barcodes propios select" on barcode_links for select using (auth.uid() = user_id);
create policy "barcodes propios insert" on barcode_links for insert with check (auth.uid() = user_id);
create policy "barcodes propios update" on barcode_links for update using (auth.uid() = user_id);
create policy "barcodes propios delete" on barcode_links for delete using (auth.uid() = user_id);
