create schema if not exists private;
revoke all on schema private from public;

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'fulfillment')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

create policy "Staff can read their own role"
  on public.admin_users for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function private.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid()) and active
  );
$$;

revoke all on function private.is_active_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_active_admin() to authenticated;

create or replace function private.catalog_variants_valid(candidate jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  variant jsonb;
  color_count integer;
  distinct_color_count integer;
begin
  if jsonb_typeof(candidate) <> 'array' or jsonb_array_length(candidate) = 0 then return false; end if;
  select count(*), count(distinct lower(trim(value->>'color')))
  into color_count, distinct_color_count
  from jsonb_array_elements(candidate);
  if color_count <> distinct_color_count then return false; end if;
  for variant in select value from jsonb_array_elements(candidate) loop
    if jsonb_typeof(variant) <> 'object'
      or coalesce(length(trim(variant->>'color')), 0) = 0
      or coalesce(length(trim(variant->>'swatch')), 0) = 0
      or jsonb_typeof(variant->'stock') <> 'object' then return false; end if;
    if exists (
      select 1 from jsonb_each_text(variant->'stock') as stock(size, quantity)
      where length(trim(size)) = 0 or quantity !~ '^[0-9]+$'
    ) then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.commerce_products
  add column if not exists featured boolean not null default false,
  add column if not exists archived_at timestamptz;

alter table public.commerce_products
  add constraint commerce_products_variants_valid
  check (private.catalog_variants_valid(variants)) not valid;

alter table public.commerce_products
  validate constraint commerce_products_variants_valid;

create index if not exists commerce_products_storefront_idx
  on public.commerce_products (featured desc, updated_at desc)
  where active and archived_at is null;

create table public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.commerce_products(id) on delete restrict,
  color text,
  storage_path text not null unique check (length(trim(storage_path)) > 0),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index product_media_one_primary_image
  on public.product_media (product_id) where is_primary;
create index product_media_product_color_sort_idx
  on public.product_media (product_id, color, sort_order, created_at);

alter table public.product_media enable row level security;
revoke all on public.product_media from anon, authenticated;
grant select on public.product_media to authenticated;

create policy "Shoppers read media for active products"
  on public.product_media for select to authenticated
  using (exists (
    select 1 from public.commerce_products product
    where product.id = product_id and product.active and product.archived_at is null
  ));

create policy "Admins manage product media records"
  on public.product_media for all to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

grant select, insert, update on public.commerce_products to authenticated;

create policy "Shoppers read active products"
  on public.commerce_products for select to authenticated
  using (active and archived_at is null);

create policy "Admins manage products"
  on public.commerce_products for all to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_log_entity_idx
  on public.admin_audit_log (entity_type, entity_id, created_at desc);
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

grant select on storage.objects to anon, authenticated;
create policy "Public reads storefront product images"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');
