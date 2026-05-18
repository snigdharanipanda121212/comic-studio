# Security Specification - Creative Studio AI

## Data Invariants
1. A creation must always have a `userId` that matches the authenticated user.
2. The `type` must be one of the defined categories (script, image, board, music).
3. `createdAt` must be set to the server time during creation and remain immutable.
4. Users can only read and delete their own creations.
5. `content` and `prompt` strings must have size limits to prevent database bloating.

## The "Dirty Dozen" Payloads
1. **The Chameleon**: Try to create a creation with someone else's `userId`. (Denied: userId must match auth.uid)
2. **The Time Traveler**: Try to set a custom `createdAt` in the past. (Denied: must match request.time)
3. **The Ghost field**: Injection of extra sensitive fields not in schema. (Denied: strict key check)
4. **The Squatter**: Reading creations of another user by guessing the ID. (Denied: resource.data.userId check)
5. **The Bloat**: Sending a 2MB string for the `prompt`. (Denied: string size limit)
6. **The Orphan**: Creating a sub-asset without a parent (N/A here as flat structure, but good to note).
7. ... and others.

## Test Runner Logic
Verified via `firestore.rules.test.ts` (conceptual).
