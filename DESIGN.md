# Design: Prometeo PR Hub ("reservation chart")

Mode: Operate. Laptop first, phone supported. Light ground (indoor desk use under room light).

## Colour (restrained: one ink, one accent)
- Paper #f3f5f7 page, Sheet #ffffff panels, quiet fill #f8f9fb, rules #dde2e8 / #c4ccd5.
- Ink #161a21, secondary #48505c, tertiary #69717d.
- Signal red #c81e33: primary actions, active tab, the next contact to call, the key figure. Nothing else.
- Status (site only, softened; the Sheets keep pure colours): interested #2e8b57 / fill #8fceaa / tint #e4f3ea; follow up #17808f / #86cfd8 / #e1f2f4; not interested #b4473f / #e59b93 / #f9e6e4; busy #946a00 / #ecd17a / #fbf2d6. Leave #6a5acd / #edeafb.

## Type
- Archivo (variable, self-hosted as base64 in styles.html) for all UI. JetBrains Mono for figures, sequence numbers, rolls, codes and table headers.
- Scale: 30 page title, 19 section, 15-16 body, 14 secondary, 12.5 tags. Tracking -0.015 to -0.025em on headings.

## Layout
- Page max 1200px, 40px side margins (18px on phones). Page header with 48px above it on every screen: title, one line of context, actions right.
- Figure strip: numbers set as chart columns with vertical rules.
- Panels: white sheet, 1px rule, 12px radius, 28px padding, no shadow. No nested cards, no side bars.
- Tables: mono uppercase headers, hairline rows, 14px row padding.

## Signature
- Lists are charts: contacts are numbered rows (seq | contact | result control), person blocks carry a coach-style header (college in mono caps, counts right), the seat grid shows every contact as a square tinted by result with the next one ringed in red.

## Controls
- Tabs underline in red. Buttons: primary red, secondary white with rule, ghost. Status is a 4-segment control. Focus: 2px red outline for buttons/links, ink border plus soft ring for inputs.
