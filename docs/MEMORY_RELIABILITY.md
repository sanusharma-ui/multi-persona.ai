# Companion memory and multi-instance reliability

Signed-in users can open **Companion memory** from the sidebar while in a persona chat. The panel shows the saved name, interests, notes, and remembered turn count for that persona in the current conversation. Save replaces the editable profile while keeping turns; Forget removes the persona memory and emotion state for that conversation. Chat transcripts remain in History and are deleted there separately. Assistant mode and anonymous Maya do not expose persistent companion memory.

`GET`, `PUT` and `DELETE /memory/persona/{mode}` use the verified account and `X-Conversation-ID` header to derive the same storage scope as chat. The client cannot select another user's scope. Existing `/memory` and `/memory/update` routes remain for older clients.

For multiple API instances, configure the same `REDIS_URL` on every instance and set `SHIFTS_REQUIRE_REDIS=true`. In that mode, startup fails if Redis is unreachable; a later Redis failure fails memory operations instead of writing divergent local files. `/health/ready` returns 503 when shared Redis is unavailable. Emotion state also uses Redis when configured. Local development without Redis retains file memory and a bounded, process-local rate limit. Process-local limits are not a substitute for shared production limits.

Use `/health/ready` as the deployment readiness probe. Keep `REDIS_URL` and its password only in server environment settings. Signed-in rate limits use the verified account ID. Anonymous requests use the connection address; deploy an edge or gateway limit for anonymous traffic if your proxy puts many users behind one address. Existing provider failure logs identify the model and error, but central log retention and alerting still depend on the hosting platform.

Chat history sync remains in Supabase, independently of persona memory. Existing local emotion state is not migrated automatically to Redis; users begin with fresh emotion state after switching storage. Existing file persona memory also requires a separate migration if it must be retained across a new multi-instance deployment.
