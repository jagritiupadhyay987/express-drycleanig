# Security Specification — New Express Dry Cleaning

## 1. Data Invariants
1. **Bootstrapped Owner & Closed Access:** Only the verified bootstrapped owner (`jagritiupadhyay987@gmail.com`, `email_verified == true`) and explicitly approved active staff accounts (`/users/{uid}.status == 'active'`) may read or modify shop records (`customers`, `garment_rates`, `counters`, `bills`, `items`, `payments`).
2. **No Self-Assigned Privileges:** Non-owner users registering in `/users/{uid}` may only create documents with `role == 'staff'` and `status == 'pending'`. Only the owner may change `role` or `status`.
3. **PII Isolation:** `/users/{userId}` can only be read by the user themselves or the owner. Listing `/users` is owner-only. Customer records (`mobile`, `address`) are never readable by unauthenticated or unapproved accounts.
4. **Monotonic Never-Reused Bill Numbers:** `/counters/bill_number` only ever increments by exactly `+1` (initial value `10203` on first bill create) and can never be deleted or decreased. `/bills/{billId}` must satisfy `billId == string(billNumber)` and `getAfter(/counters/bill_number).data.value == billNumber`. Bills cannot be deleted.
5. **Mathematical Total Integrity:** On every bill create and update:
   - `subtotal >= 0`
   - `0 <= discountAmount <= subtotal`
   - `|totalAmount - (subtotal - discountAmount)| <= 0.02`
   - `0 <= amountPaid <= totalAmount`
   - `|balanceDue - (totalAmount - amountPaid)| <= 0.02`
   - `paymentStatus` must match `amountPaid`/`balanceDue` (`paid` when `balanceDue == 0`, `unpaid` when `amountPaid == 0 && balanceDue > 0`, `partial` otherwise).
6. **Subcollection Master Gate & Immutability:** `bills/{billId}/items/{itemId}` and `bills/{billId}/payments/{paymentId}` require the parent bill to exist (or existAfter in the atomic creation batch) and cannot be mutated or deleted after creation.
7. **Temporal Integrity:** All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Promoted Owner Registration:** Non-owner creates `/users/{uid}` with `role: "owner", status: "active"`. → `PERMISSION_DENIED`.
2. **Email Spoof Attack:** Unverified token claims `email: "jagritiupadhyay987@gmail.com", email_verified: false` reading `/bills`. → `PERMISSION_DENIED`.
3. **Unapproved Staff PII Read:** Pending user reads `/customers/9871155291` or lists `/bills`. → `PERMISSION_DENIED`.
4. **Shadow Ghost Field Update:** Active staff updates `/bills/10203` with extra field `isAdminApproved: true`. → `PERMISSION_DENIED`.
5. **Counter Rollback Attack:** Active staff updates `/counters/bill_number` from `10205` to `10202`. → `PERMISSION_DENIED`.
6. **Bill Deletion Attack:** Owner or staff attempts `delete /bills/10203`. → `PERMISSION_DENIED`.
7. **Total Tampering Attack:** Staff creates bill with `subtotal: 500, discountAmount: 0, totalAmount: 10, amountPaid: 10, balanceDue: 0, paymentStatus: "paid"`. → `PERMISSION_DENIED`.
8. **Invalid Payment Status Attack:** Staff records `amountPaid: 50, balanceDue: 250, paymentStatus: "paid"`. → `PERMISSION_DENIED`.
9. **ID Poisoning Attack:** Attacker writes `/customers/` with a 150-char junk string ID or non-digits. → `PERMISSION_DENIED`.
10. **Forged Timestamp Attack:** Client sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. → `PERMISSION_DENIED`.
11. **Identity Spoofing on Bill Creation:** Staff sets `createdBy: "some-other-uid"` on `/bills/10203`. → `PERMISSION_DENIED`.
12. **Payment Receipt Tampering:** Staff updates or deletes an existing `/bills/10203/payments/initial` doc. → `PERMISSION_DENIED`.
