# Security Specification — Bushu Studio Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every document at `/userProgress/{userId}` belongs exclusively to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. **No Enumeration / No Blanket Reads**: `allow list` is explicitly `false` on `/userProgress/{userId}`. Only direct `get` by the document owner is permitted.
3. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` can never be altered after creation.
4. **Temporal Integrity**: `createdAt` on create and `updatedAt` on both create and update MUST strictly equal server `request.time`.
5. **Bounded Payload & Anti-Ghost Fields**: Only the 7 schema keys (`ownerId`, `knownIds`, `theme`, `highlightRadical`, `flashcardIndex`, `createdAt`, `updatedAt`) are allowed. `knownIds` is strictly bounded to `<= 211` items with type/size checks on the first element.
6. **Path ID Hardening**: `{userId}` MUST satisfy `isValidId(userId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars) on every single-document operation.
7. **Default Deny**: All unspecified paths match `/{document=**}` and are denied for both read and write.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /userProgress/userA` with `auth = null`.
2. **Cross-User Read (IDOR)**: `GET /userProgress/userB` as authenticated `userA`.
3. **Collection Scraping (List Attack)**: `LIST /userProgress` as authenticated `userA`.
4. **Unverified Email Write**: `CREATE /userProgress/userA` with `email_verified = false`.
5. **Identity Spoofing on Create**: `CREATE /userProgress/userA` with `ownerId: "userB"`.
6. **Shadow / Ghost Field Injection**: `CREATE /userProgress/userA` including extra key `isAdmin: true`.
7. **Owner Reassignment on Update**: `UPDATE /userProgress/userA` changing `ownerId` to `"userB"`.
8. **Immutable Timestamp Tampering**: `UPDATE /userProgress/userA` modifying `createdAt`.
9. **Client-Forged `updatedAt`**: `UPDATE /userProgress/userA` with client timestamp instead of `request.time`.
10. **Array Flood (Denial of Wallet)**: `UPDATE /userProgress/userA` with `knownIds` array of 212 items.
11. **Value Poisoning (`theme` / `knownIds[0]`)**: `UPDATE /userProgress/userA` with `theme: "neon-xss"` or `knownIds: [12345]`.
12. **Path ID Poisoning**: `CREATE /userProgress/invalid$id..with..spaces` (fails `isValidId`).
