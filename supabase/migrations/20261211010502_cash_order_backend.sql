-- Server-side catalog and delivery pricing values used when accepting cash orders.
create table public.commerce_products (
  id text primary key,
  name text not null,
  descriptor text not null,
  category text not null,
  collection text not null check (collection in ('Men', 'Women', 'Unisex')),
  price_ugx integer not null check (price_ugx > 0),
  sale_price_ugx integer check (sale_price_ugx is null or (sale_price_ugx > 0 and sale_price_ugx <= price_ugx)),
  rating numeric(2,1) not null default 0,
  reviews integer not null default 0 check (reviews >= 0),
  variants jsonb not null check (jsonb_typeof(variants) = 'array'),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.commerce_products enable row level security;
revoke all on public.commerce_products from anon, authenticated;
grant all on public.commerce_products to service_role;

insert into public.commerce_products (id, name, descriptor, category, collection, price_ugx, sale_price_ugx, rating, reviews, variants)
values 
  ('hoodie-red', 'Classic Hoodie', 'Soft fleece · Unisex', 'Trending', 'Unisex', 120000, 89000, 4.9, 249, '[{"color":"Red","swatch":"#C92B32","stock":{"S":4,"M":8,"L":3,"XL":0}},{"color":"Charcoal","swatch":"#353638","stock":{"S":2,"M":5,"L":2,"XL":1}},{"color":"Cream","swatch":"#E8DFD0","stock":{"S":0,"M":3,"L":4,"XL":2}}]'::jsonb),
  ('bomber-black', 'City Bomber Jacket', 'Lightweight · Relaxed fit', 'Popular', 'Men', 100000, 89000, 4.8, 184, '[{"color":"Black","swatch":"#252525","stock":{"S":3,"M":5,"L":4,"XL":2}},{"color":"Olive","swatch":"#66704A","stock":{"S":2,"M":4,"L":3,"XL":1}},{"color":"Sand","swatch":"#C8B89D","stock":{"S":2,"M":3,"L":1,"XL":0}}]'::jsonb),
  ('tee-white', 'Everyday Boxy Tee', 'Cotton jersey · Boxy fit', 'Top Selling', 'Unisex', 29000, null, 4.8, 312, '[{"color":"White","swatch":"#F4F2ED","stock":{"S":8,"M":12,"L":7,"XL":3}},{"color":"Black","swatch":"#242424","stock":{"S":5,"M":6,"L":3,"XL":1}},{"color":"Cobalt","swatch":"#2458B8","stock":{"S":3,"M":5,"L":2,"XL":0}}]'::jsonb),
  ('track-jacket-forest', 'Zip-Up Track Jacket', 'Soft shell · Easy layer', 'New', 'Men', 74000, null, 4.7, 92, '[{"color":"Forest","swatch":"#334F3B","stock":{"S":3,"M":5,"L":4,"XL":1}},{"color":"Navy","swatch":"#263650","stock":{"S":2,"M":4,"L":2,"XL":0}},{"color":"Slate","swatch":"#67717A","stock":{"S":1,"M":3,"L":2,"XL":1}}]'::jsonb),
  ('cargo-stone', 'Relaxed Cargo Pants', 'Cotton twill · Relaxed fit', 'Trending', 'Men', 58000, null, 4.8, 156, '[{"color":"Stone","swatch":"#B7AA93","stock":{"S":3,"M":5,"L":4,"XL":1}},{"color":"Olive","swatch":"#65704A","stock":{"S":2,"M":5,"L":3,"XL":1}},{"color":"Black","swatch":"#242424","stock":{"S":2,"M":4,"L":2,"XL":0}}]'::jsonb),
  ('sweater-oatmeal', 'Ribbed Crewneck Sweater', 'Soft knit · Regular fit', 'Popular', 'Unisex', 64000, null, 4.9, 203, '[{"color":"Oatmeal","swatch":"#D7C8AE","stock":{"S":3,"M":6,"L":3,"XL":1}},{"color":"Forest","swatch":"#364B3A","stock":{"S":2,"M":4,"L":2,"XL":1}},{"color":"Burgundy","swatch":"#6D2739","stock":{"S":1,"M":3,"L":2,"XL":0}}]'::jsonb),
  ('dress-sage', 'Relaxed Shirt Dress', 'Cotton blend · Easy fit', 'New', 'Women', 72000, null, 4.7, 88, '[{"color":"Sage","swatch":"#9BAA91","stock":{"S":3,"M":5,"L":3,"XL":1}},{"color":"Rust","swatch":"#A9593E","stock":{"S":2,"M":4,"L":2,"XL":0}},{"color":"Black","swatch":"#252525","stock":{"S":1,"M":3,"L":2,"XL":1}}]'::jsonb),
  ('denim-indigo', 'Straight-Leg Denim Jeans', 'Everyday denim · Straight fit', 'Top Selling', 'Men', 68000, null, 4.9, 271, '[{"color":"Indigo","swatch":"#354767","stock":{"S":2,"M":6,"L":4,"XL":2}},{"color":"Ecru","swatch":"#DED6C5","stock":{"S":3,"M":4,"L":2,"XL":1}},{"color":"Washed Black","swatch":"#454545","stock":{"S":1,"M":3,"L":2,"XL":0}}]'::jsonb)
on conflict (id) do update set
  name = excluded.name,
  descriptor = excluded.descriptor,
  category = excluded.category,
  collection = excluded.collection,
  price_ugx = excluded.price_ugx,
  sale_price_ugx = excluded.sale_price_ugx,
  rating = excluded.rating,
  reviews = excluded.reviews,
  variants = excluded.variants,
  active = true,
  updated_at = now();

create table public.delivery_pricing_config (
  id smallint primary key default 1 check (id = 1),
  origin_latitude double precision not null check (origin_latitude between -90 and 90),
  origin_longitude double precision not null check (origin_longitude between -180 and 180),
  fee_bands jsonb not null check (jsonb_typeof(fee_bands) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.delivery_pricing_config enable row level security;
revoke all on public.delivery_pricing_config from anon, authenticated;
grant all on public.delivery_pricing_config to service_role;

insert into public.delivery_pricing_config (id, origin_latitude, origin_longitude, fee_bands)
values (1, 0.3326347, 32.5685861, '[{"throughMeters":1500,"feeUgx":3000},{"throughMeters":2000,"feeUgx":4000},{"throughMeters":3000,"feeUgx":5000},{"throughMeters":5000,"feeUgx":7000}]'::jsonb)
on conflict (id) do update set
  origin_latitude = excluded.origin_latitude,
  origin_longitude = excluded.origin_longitude,
  fee_bands = excluded.fee_bands,
  updated_at = now();

create sequence public.commerce_order_number_seq start with 1042;

create table public.commerce_orders (
  order_number text primary key default ('TK' || nextval('public.commerce_order_number_seq'::regclass)::text),
  owner_id uuid not null references auth.users(id) on delete cascade,
  checkout_id text not null check (length(checkout_id) between 1 and 128),
  order_status text not null default 'confirmed' check (order_status in ('confirmed', 'dispatched', 'delivered', 'cancelled')),
  payment_method text not null check (payment_method in ('cash', 'card', 'mobile_money')),
  payment_status text not null check (payment_status in ('due_on_delivery', 'paid', 'test_approved')),
  payment_attempt_id text,
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) > 0),
  delivery jsonb not null check (jsonb_typeof(delivery) = 'object'),
  subtotal integer not null check (subtotal >= 0),
  discount integer not null check (discount >= 0 and discount <= subtotal),
  delivery_fee integer not null check (delivery_fee >= 0),
  total integer not null check (total = subtotal - discount + delivery_fee),
  currency text not null default 'UGX' check (currency = 'UGX'),
  created_at timestamptz not null default now(),
  unique (owner_id, checkout_id)
);

create index commerce_orders_owner_created_idx on public.commerce_orders (owner_id, created_at desc);
alter table public.commerce_orders enable row level security;
revoke all on public.commerce_orders from anon, authenticated;
grant select on public.commerce_orders to authenticated;
grant all on public.commerce_orders to service_role;
grant usage, select on sequence public.commerce_order_number_seq to service_role;

create policy "Shopper reads own orders"
  on public.commerce_orders for select to authenticated
  using ((select auth.uid()) = owner_id);
