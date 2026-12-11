create table if not exists public.shopper_cart_items (
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  color text not null,
  size text not null,
  quantity integer not null default 0 check (quantity between 0 and 99),
  updated_at timestamptz not null default now(),
  primary key (owner_id, product_id, color, size)
);

create index if not exists shopper_cart_items_owner_updated_idx
  on public.shopper_cart_items (owner_id, updated_at desc);

alter table public.shopper_cart_items enable row level security;
revoke all on public.shopper_cart_items from anon, authenticated;
grant select, insert, update on public.shopper_cart_items to authenticated;

create policy "Shopper reads own cart lines"
  on public.shopper_cart_items for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Shopper inserts own cart lines"
  on public.shopper_cart_items for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Shopper updates own cart lines"
  on public.shopper_cart_items for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'commerce_orders'
  ) then
    alter publication supabase_realtime add table public.commerce_orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shopper_cart_items'
  ) then
    alter publication supabase_realtime add table public.shopper_cart_items;
  end if;
end
$$;
