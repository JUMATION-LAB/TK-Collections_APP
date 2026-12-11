# Notification event contract

Call this function only after the source event is committed. The function inserts a private inbox row using `(ownerId, eventKey)` as its idempotency key, then queues an Expo push in the background. Reuse the same `eventKey` for every retry; a deleted inbox row remains a tombstone and will not be recreated.

## Caller rules

- A signed-in app client may submit only `sign_in`. The function verifies the bearer session and requires its user ID to equal `ownerId`.
- Trusted server code using the Supabase service role may submit order, payment, delivery, cancellation, and refund events. Never put the service role key in the app.
- Call after order persistence or verified payment, and do not make checkout wait for push delivery.

## Payload

```json
{
  "ownerId": "auth user UUID",
  "eventKey": "order-confirmed:TK1042",
  "eventType": "order_confirmed",
  "title": "Order #TK1042 confirmed",
  "message": "Classic Hoodie + 2 other items. Payment is due on delivery.",
  "orderId": "TK1042"
}
```

Use `order_confirmed` for cash orders after saving them and `payment_received` for card or mobile-money orders after the provider confirms payment. For status messages use `delivery_dispatched`, `delivery_delivered`, `order_cancelled`, or `refund_confirmed`. The payload message should be concise; full order details are available from the inbox destination.

Delivery and refund events are ready at this endpoint, but this checkout has no delivery-status or refund event producer yet.
