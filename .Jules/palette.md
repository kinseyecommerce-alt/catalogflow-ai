## 2024-05-24 - Improve Keyboard Accessibility

**Learning:** Missing explicit `focus-visible` styles on interactive elements like buttons and navigation links significantly hurts keyboard accessibility. Relying solely on default browser outlines or using generic hover styles isn't enough, as focus indicators should match the application's design system and be clearly visible to users navigating via keyboard.

**Action:** Ensure all interactive components (`button`, `a`, `Link`, etc.) have consistent `focus-visible:outline-none focus-visible:ring-4` styles configured using design tokens (like `ring-moss/20` or `ring-moss/10`) to provide clear visual feedback without relying on native browser outlines.
