# One order, two paths

**Dispatch guide** · Check stock before booking a pickup. Hold anything unavailable and give the customer a new dispatch date.

```mermaid
flowchart LR
    A[New order] --> B{In stock?}
    B -->|Yes| C[Pack]
    B -->|No| D[Hold]
```

## Booking a pickup

```mermaid
sequenceDiagram
    Store->>Carrier: Book pickup
    Carrier-->>Store: Tracking ID
```

> Send the tracking number only after the carrier confirms pickup.
