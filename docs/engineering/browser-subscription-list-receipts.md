# Verify the reference browser subscription list

The browser requests the list under the captured Identity session, clears
stale rows during refresh, and accepts only the existing 200 response with
known fields and unique IDs. Unsupported management URLs are not rendered.
The existing cancellation receipt must also have the expected 200 status.
No billing request, checkout, cancellation, pricing change or deployment
was performed; the backend billing provider and authorization are unchanged.
