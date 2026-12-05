# Mounted browser password field (IDs 52–54)

The existing password field is exercised in real Chromium with synthetic
input and a loopback-only page. The check verifies default masking,
keyboard Show/Hide, remasking when the value is cleared, preservation of the value without submitting the
form, independent masking of the second field, clear-on-empty strength
feedback, and the current/new-password autofill attributes. It measures
the existing local strength estimator, not provider password policy.

Use the reviewed Playwright Core 1.57.0 and the checksum-pinned sandboxed
Chrome for Testing listed in [the browser qualification](passkey-browser-qualification.md):

```sh
PLAYWRIGHT_CORE_DIR=/absolute/path/to/playwright-core \
CHROME_BIN=/absolute/path/to/chrome-headless-shell \
node web/scripts/qualify-password-field.mjs
```

No actual credentials or provider connections are used. The fixture
does not test installed password managers, hosted forms, or signed
native device behavior.
