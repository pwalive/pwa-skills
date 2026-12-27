---
name: pwa-offline-data
description: Lets people read and change data without a connection and sends it later, with IndexedDB, an outbox, background sync and conflict rules. Use for offline forms, offline-first apps, sync, local database, lost drafts, duplicate submissions or saving work on a bad connection.
license: MIT
metadata:
  author: pwa.live
  version: "1.0.0"
  category: offline
---

# Offline Data

## Decide with the person first

1. Which records must be readable offline? Which can be changed?
2. What happens when two people change the same record?
3. Does the server have an address that accepts changes, and can you change the server?

Payments, stock and bookings need the server's answer. Offer "saved, not sent yet" for them, never "done".

## Steps

1. Copy `assets/outbox.js`. It has no dependencies. Use `idb` or Dexie when the project needs indexes and queries.
2. Write every change through `save()` and `remove()`. The record and the waiting change are stored in one transaction: both or none.
3. Show the real state, see below.
4. On the server, remember each `Idempotency-Key` for at least some days and answer a repeated key with the first result. **Do not skip this.** An answer can get lost after the server has saved the change, and then the same change comes again.
5. Read data from the database first, then refresh it from the server.
6. Test with the server really stopped, not only with the DevTools switch.

## Say the truth

| State | Text |
|---|---|
| Stored on the device | "Saved on this device" |
| Waiting | "3 changes not sent yet" |
| Confirmed by the server | "Saved" |
| Refused (4xx) | What is wrong and what to do. Keep the person's text |

Say "saved" after the transaction is complete, not after the request object says success. In [our tests](https://www.pwa.live/research/saved-work/) a save that was split between a database and a cache mixed old and new content when it was interrupted. Keep one document in one record.

## Conflicts

Pick one rule and write it down:

- **Last change wins**: fine for one person's own data.
- **Refuse and show both**: the client sends the version it started from, the server answers 409 when there is a newer one. Best for shared records.
- **Merge by field**: when people change different fields.
- **Automatic merging** (Yjs, Automerge): for text that several people edit at once.

Do not compare clocks of different devices. Use a version number from the server.

## Sending in the background

Background Sync works only in Chromium browsers. The outbox does not need it: it sends on start, on `online` and when the app becomes visible. To add it, register a sync after saving and send from the worker:

```js
const registration = await navigator.serviceWorker.ready;
if ('sync' in registration) await registration.sync.register('outbox').catch(() => {});
```

The worker's `sync` event must use the same lock name (`app-outbox`), so that page and worker do not send the same change twice.

## Common mistakes

- `await fetch()` inside a database transaction. The transaction closes meanwhile.
- Trusting `navigator.onLine`. It only knows whether there is a network, not whether your server answers.
- Deleting a waiting change after an error. A 401 means "sign in again", not "throw it away".
- Raising the database version without `onversionchange`. Another open tab then blocks the update.
- Storing one person's records where the next person can read them. See `pwa-security`.

## Keep the data

Ask for lasting storage after the person saved something important: `await navigator.storage.persist()`. It can still answer no. Handle `QuotaExceededError` by removing caches, never by dropping unsent changes.

Guides: [Offline-first data](https://www.pwa.live/learn/offline-first-data/) · [Background sync](https://www.pwa.live/learn/background-sync/) · [Storage limits](https://www.pwa.live/learn/storage-quota-and-eviction/) · Free tool: [Storage inspector](https://www.pwa.live/tools/storage-inspector/)
