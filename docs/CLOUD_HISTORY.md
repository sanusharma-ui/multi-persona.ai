# Cloud history and companion discovery

Apply `supabase/migrations/202612120001_companion_history.sql` in the SQL editor of the same Supabase project used for authentication. Existing frontend Supabase URL and publishable key are sufficient; never add a service-role key to the frontend. No new environment variables or dependencies are needed.

The migration creates an account-owned snapshot table with row-level security and no direct anonymous/authenticated table access. The authenticated RPC derives ownership from `auth.uid()` and merges updates under a row lock. Anonymous Supabase users are rejected. Deleting the auth account cascades to its cloud history.

After migration, sign in and open History. The status should become “Synced across your devices”. Existing account-scoped browser history is merged automatically; legacy anonymous history is not imported. Sign in from a second browser and check chat titles, messages, favorites and preferred category. Rename and delete a conversation, then reconnect an offline browser and check that deletion persists.

Chats remain saved locally during network/provider failures. Sync runs after saved changes (800 ms debounce), every 30 seconds while idle, and on focus or reconnection. History provides a manual retry. Active streaming responses are not uploaded until complete or stopped. Account changes unmount the previous account's sync callbacks. Conflicting local tabs retain the existing pause-and-reload protection.

Each conversation uses the newest device timestamp; concurrent edits to the same conversation are not combined message-by-message. Keep device clocks accurate. Deletion wins over every subsequent stale upload of that ID. Tombstones retain only IDs and deletion timestamps. This first version sends the full account snapshot (20 MB RPC limit), and is not designed for unbounded archives. Image previews and image retry bytes stay device-local. Cloud history deletion does not erase the separate backend persona memory; memory controls are a separate phase.

Discovery adds name/use-case search, category and favorites filters, companion profiles with existing starter ideas, and a preferred category. Favorites and preferred category are account-scoped and synced in the same snapshot. This does not change persona prompts or model behavior.

Validation: `node --test tests/cloudHistory.test.mjs`, `npm run lint`, `npm run build`, and `npm run test:auth -- --grep "companions search"` from `frontend`. Browser tests mock Supabase; production sync requires applying the SQL and verifying two real signed-in devices.
