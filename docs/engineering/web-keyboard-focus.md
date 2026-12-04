# Reference web keyboard focus (125)

The previous button and input outline had less than 3:1 contrast on
the white reference surface. The reference stylesheet now uses a
contrasting, offset focus ring for keyboard-focused links, buttons,
inputs, selects, textareas and disclosure summaries. The offset places
the ring on the light surface, separate from dark button fills. Browser
focus behavior, tab order, keyboard handling and all authentication
logic are unchanged. The reference stylesheet is not shipped as part
of the embedded web SDK.

Reviewed [GitHub Primer CSS](https://github.com/primer/css/blob/9b16625cfb23b527739dc315cde64a09a4cd8ecd/src/base/base.scss)
at commit `9b16625cfb23b527739dc315cde64a09a4cd8ecd` (source blob
`39b6e6b8f86f43b0d82c0722a8d803ad2ff556c3`; MIT license blob
`4a03ad6b7a8c5010c4d4636042ca523def14921b`). Its base stylesheet applies
a visible keyboard focus outline to more than form inputs. This change
uses that pattern with Identity's light palette and covers its native
controls; no upstream code or dependency was imported.
[Microsoft's earnings report](https://www.microsoft.com/en-us/investor/events/FY-2024/earnings-FY-2024-Q4)
identifies actual GitHub revenue. The [W3C non-text contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)
sets the 3:1 bar against the adjacent surface for an authored focus
indicator.

The new test builds the actual production stylesheet and verifies that
the shared keyboard outline meets 3:1 against the reference page,
panel and inset-box surfaces. It failed on the previous white-surface
contrast and passes on this change. This is a specific stylesheet
check, not full keyboard navigation, forced-colours, screen-reader,
Flutter, product-embedder or WCAG conformance evidence. No deployment.
