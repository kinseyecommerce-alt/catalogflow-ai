## 2026-05-25 - Consistent Keyboard Focus Styles
**Learning:** Found that custom buttons and links were missing keyboard accessibility focus states. Using `focus-visible:ring-moss/20` helps keep the focus state visually aligned with the design system while maintaining strong accessibility indicators.
**Action:** Always include `focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-moss/20` (or `/10` for lighter variations) on interactive elements to ensure a cohesive and accessible experience.
