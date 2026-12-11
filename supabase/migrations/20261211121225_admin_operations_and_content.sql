alter table public.delivery_pricing_config
  add column if not exists origin_label text not null default 'Configured delivery origin';

revoke all on public.delivery_pricing_config from anon, authenticated;
grant select on public.delivery_pricing_config to authenticated;

create policy "Shoppers read delivery pricing"
  on public.delivery_pricing_config for select to authenticated
  using (true);

create policy "Admins manage delivery pricing"
  on public.delivery_pricing_config for all to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

create table public.seller_settings (
  id smallint primary key default 1 check (id = 1),
  whatsapp_phone text not null check (whatsapp_phone ~ E'^\\+[1-9][0-9]{7,14}$'),
  call_phone text not null check (call_phone ~ E'^\\+[1-9][0-9]{7,14}$'),
  payment_mode text not null default 'sandbox' check (payment_mode in ('sandbox', 'live')),
  updated_at timestamptz not null default now()
);

insert into public.seller_settings (id, whatsapp_phone, call_phone, payment_mode)
values (1, '+256754422101', '+256730393061', 'sandbox')
on conflict (id) do nothing;

alter table public.seller_settings enable row level security;
revoke all on public.seller_settings from anon, authenticated;
grant select on public.seller_settings to authenticated;

create policy "Shoppers read contact settings"
  on public.seller_settings for select to authenticated
  using (true);

create policy "Admins manage seller settings"
  on public.seller_settings for all to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

create table public.promotional_slides (
  id uuid primary key default gen_random_uuid(),
  image_path text not null unique check (length(trim(image_path)) > 0),
  headline text not null check (length(trim(headline)) between 1 and 120),
  supporting_copy text not null check (length(trim(supporting_copy)) between 1 and 240),
  button_label text not null default 'Shop now' check (length(trim(button_label)) between 1 and 40),
  destination_type text not null check (destination_type in ('collection', 'category', 'product', 'offers')),
  destination_value text,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check ((destination_type = 'offers' and destination_value is null) or (destination_type <> 'offers' and length(trim(coalesce(destination_value, ''))) > 0))
);

create index promotional_slides_storefront_idx
  on public.promotional_slides (sort_order, created_at)
  where active;

alter table public.promotional_slides enable row level security;
revoke all on public.promotional_slides from anon, authenticated;
grant select, insert, update, delete on public.promotional_slides to authenticated;

create policy "Shoppers read current promotional slides"
  on public.promotional_slides for select to authenticated
  using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));

create policy "Admins manage promotional slides"
  on public.promotional_slides for all to authenticated
  using ((select private.is_active_admin()))
  with check ((select private.is_active_admin()));

create or replace function public.admin_transition_order(
  p_order_number text,
  p_next_status text,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.commerce_orders%rowtype;
  v_event_type text;
  v_title text;
  v_message text;
  v_product_name text;
  v_previous_status text;
begin
  if p_next_status not in ('dispatched', 'delivered', 'cancelled') then
    raise exception 'Unsupported order status transition';
  end if;
  if not exists (select 1 from public.admin_users where user_id = p_actor_id and active) then
    raise exception 'Admin authorisation is required';
  end if;

  select * into v_order from public.commerce_orders where order_number = p_order_number for update;
  if not found then raise exception 'Order was not found'; end if;

  if (v_order.order_status = 'confirmed' and p_next_status not in ('dispatched', 'cancelled'))
    or (v_order.order_status = 'dispatched' and p_next_status not in ('delivered', 'cancelled'))
    or v_order.order_status in ('delivered', 'cancelled') then
    raise exception 'That order status transition is not allowed';
  end if;

  v_previous_status := v_order.order_status;
  update public.commerce_orders set order_status = p_next_status where order_number = p_order_number returning * into v_order;
  v_product_name := coalesce(v_order.lines -> 0 -> 'product' ->> 'name', 'Your order');
  if p_next_status = 'dispatched' then
    v_event_type := 'delivery_dispatched';
    v_title := 'Your order is out for delivery';
    v_message := format('View order #%s containing %s.', v_order.order_number, v_product_name);
  elsif p_next_status = 'delivered' then
    v_event_type := 'delivery_delivered';
    v_title := 'Your order was delivered';
    v_message := format('Order #%s has been marked delivered.', v_order.order_number);
  else
    v_event_type := 'order_cancelled';
    v_title := format('Order #%s cancelled', v_order.order_number);
    v_message := format('%s will not be delivered.', v_product_name);
  end if;

  insert into public.notifications (owner_id, event_key, event_type, title, message, order_id)
  values (v_order.owner_id, format('order:%s:%s', p_next_status, v_order.order_number), v_event_type, v_title, v_message, v_order.order_number)
  on conflict (owner_id, event_key) do nothing;

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, detail)
  values (p_actor_id, 'order.status_changed', 'order', v_order.order_number,
    jsonb_build_object('from_status', v_previous_status, 'to_status', p_next_status));

  return jsonb_build_object('order_number', v_order.order_number, 'order_status', v_order.order_status, 'payment_status', v_order.payment_status);
end;
$$;

revoke all on function public.admin_transition_order(text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_transition_order(text, text, uuid) to service_role;
