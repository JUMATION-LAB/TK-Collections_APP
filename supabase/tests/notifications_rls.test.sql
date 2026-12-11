begin;
select plan(5);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000001', 'notifications-owner-one@test.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'notifications-owner-two@test.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

insert into public.notifications (owner_id, event_key, event_type, title, message)
values ('00000000-0000-0000-0000-000000000001', 'test-order:local-1', 'test_order_confirmed', 'Order confirmed · TEST', 'Local inbox isolation check.');

select is(
  (select count(*)::int from public.notifications where deleted_at is null),
  1,
  'a shopper can read their own notification'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.notifications),
  0,
  'another shopper cannot read the first shopper inbox'
);

select throws_ok(
  $$insert into public.notifications (owner_id, event_key, event_type, title, message)
    values ('00000000-0000-0000-0000-000000000001', 'forged:other-owner', 'sign_in', 'Forged', 'No access')$$,
  '42501',
  'new row violates row-level security policy for table "notifications"',
  'a shopper cannot insert a notification for another owner'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$update public.notifications set read_at = now()
    where owner_id = '00000000-0000-0000-0000-000000000001' and event_key = 'test-order:local-1'$$,
  'the owner can mark their notification read'
);

update public.notifications
set deleted_at = now()
where owner_id = '00000000-0000-0000-0000-000000000001' and event_key = 'test-order:local-1';
insert into public.notifications (owner_id, event_key, event_type, title, message)
values ('00000000-0000-0000-0000-000000000001', 'test-order:local-1', 'test_order_confirmed', 'Retry', 'Must not resurrect')
on conflict (owner_id, event_key) do nothing;
select is(
  (select count(*)::int from public.notifications where event_key = 'test-order:local-1' and deleted_at is not null),
  1,
  'a retry cannot recreate a shopper-deleted notification'
);

select * from finish();
rollback;
