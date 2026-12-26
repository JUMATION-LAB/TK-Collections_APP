create or replace function private.has_admin_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid())
      and active
      and role = any(p_roles)
  );
$$;
 
revoke all on function private.has_admin_role(text[]) from public;
grant execute on function private.has_admin_role(text[]) to authenticated;

create or replace function private.delivery_bands_valid(candidate jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  band jsonb;
  previous_meters integer := 0;
  through_meters integer;
  fee_ugx integer;
begin
  if jsonb_typeof(candidate) <> 'array' or jsonb_array_length(candidate) = 0 then return false; end if;
  for band in select value from jsonb_array_elements(candidate) loop
    if jsonb_typeof(band) <> 'object'
      or coalesce(band ->> 'throughMeters', '') !~ '^[0-9]+$'
      or coalesce(band ->> 'feeUgx', '') !~ '^[0-9]+$' then return false; end if;
    through_meters := (band ->> 'throughMeters')::integer;
    fee_ugx := (band ->> 'feeUgx')::integer;
    if through_meters <= previous_meters or fee_ugx < 0 then return false; end if;
    previous_meters := through_meters;
  end loop;
  return true;
end;
$$;

alter table public.delivery_pricing_config
  add constraint delivery_pricing_config_valid_bands
  check (private.delivery_bands_valid(fee_bands)) not valid;
alter table public.delivery_pricing_config
  validate constraint delivery_pricing_config_valid_bands;

drop policy "Admins manage products" on public.commerce_products;
create policy "Catalog managers manage products"
  on public.commerce_products for all to authenticated
  using ((select private.has_admin_role(array['owner', 'manager'])))
  with check ((select private.has_admin_role(array['owner', 'manager'])));

drop policy "Admins manage product media records" on public.product_media;
create policy "Catalog managers manage product media records"
  on public.product_media for all to authenticated
  using ((select private.has_admin_role(array['owner', 'manager'])))
  with check ((select private.has_admin_role(array['owner', 'manager'])));

drop policy "Admins manage delivery pricing" on public.delivery_pricing_config;
create policy "Pricing managers manage delivery pricing"
  on public.delivery_pricing_config for all to authenticated
  using ((select private.has_admin_role(array['owner', 'manager'])))
  with check ((select private.has_admin_role(array['owner', 'manager'])));

drop policy "Admins manage seller settings" on public.seller_settings;
create policy "Owners manage seller settings"
  on public.seller_settings for all to authenticated
  using ((select private.has_admin_role(array['owner'])))
  with check ((select private.has_admin_role(array['owner'])));

drop policy "Admins manage promotional slides" on public.promotional_slides;
create policy "Content managers manage promotional slides"
  on public.promotional_slides for all to authenticated
  using ((select private.has_admin_role(array['owner', 'manager'])))
  with check ((select private.has_admin_role(array['owner', 'manager'])));
