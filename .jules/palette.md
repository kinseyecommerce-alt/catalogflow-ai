## 2024-05-26 - Add visual focus states to interactive elements
**Learning:** The application design system lacked keyboard accessibility focus states across key interactive elements (buttons, sidebars, navigation). Relying purely on hover states excludes users relying on keyboard navigation, leading to a poor accessibility experience.
**Action:** Use utilities like `focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-moss/20` for a consistent keyboard accessibility focus state across all interactive elements including buttons and navigation links.
