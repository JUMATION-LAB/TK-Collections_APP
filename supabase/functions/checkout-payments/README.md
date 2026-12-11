# Hosted cash checkout

`checkout-payments` currently supports authenticated `list-orders` and `create-order` for cash on delivery. Electronic payment attempts are not enabled by this endpoint.

For `create-order`, the function takes the shopper ID from the verified access token, validates the requested product/variant/quantity against `commerce_products`, derives prices and discounts from that table, and calculates the delivery fee from the saved coordinates and `delivery_pricing_config`. The client cannot submit an owner ID or choose the stored total.

`commerce_orders` has a unique `(owner_id, checkout_id)` constraint. Repeating the same request returns the saved order. The purchase inbox event uses `order-confirmed:<order_number>` and is submitted to `record-notification-event` after the order is persisted. The notification function's owner/event unique key prevents a repeat request from producing another inbox row. A retry also finishes a notification if the initial order save succeeded but the event request did not.

The app's simulated card and mobile-money outcomes remain local development test events. They are not stored as hosted purchases and do not create live purchase notifications.
