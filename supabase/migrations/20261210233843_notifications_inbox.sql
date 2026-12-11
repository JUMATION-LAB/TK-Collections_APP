create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  event_type text not null check (event_type in (
    'sign_in', 'test_order_confirmed', 'order_confirmed', 'payment_received',
    'delivery_dispatched', 'delivery_delivered', 'order_cancelled', 'refund_confirmed'
  )),
  title text not null,
  message text not null,
  order_id text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  deleted_at timestamptz,
  unique (owner_id, event_key)
);

create index if not exists notifications_owner_created_idx
  on public.notifications (owner_id, created_at desc) where deleted_at is null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, insert on public.notifications to authenticated;
grant update (read_at, deleted_at) on public.notifications to authenticated;

create policy "Shopper reads own notifications"
  on public.notifications for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Shopper creates own sign-in and local test-order notifications"
  on public.notifications for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and event_type in ('sign_in', 'test_order_confirmed')
  );

create policy "Shopper updates own notification read and deletion state"
  on public.notifications for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, expo_push_token)
);

alter table public.device_push_tokens enable row level security;
revoke all on public.device_push_tokens from anon, authenticated;
grant select, insert, update, delete on public.device_push_tokens to authenticated;

create policy "Shopper reads own push tokens"
  on public.device_push_tokens for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Shopper registers own push tokens"
  on public.device_push_tokens for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Shopper updates own push tokens"
  on public.device_push_tokens for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Shopper detaches own push tokens"
  on public.device_push_tokens for delete to authenticated
  using ((select auth.uid()) = owner_id);
