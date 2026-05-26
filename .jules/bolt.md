## 2024-05-23 - React Cache for Next.js App Router Database Calls
**Learning:** In Next.js App Router, functions like `getCurrentUser()` can be called multiple times across a single request (e.g., in a layout, a page, and nested server components). This causes redundant N+1 queries to the database if not properly cached.
**Action:** Always wrap custom data-fetching functions (like Prisma queries) with `React.cache()` to memoize their execution for the duration of a server request, preventing redundant executions and improving latency significantly.

## 2024-05-26 - Next.js Link Prefetching Database Avalanches
**Learning:** In Next.js App Router applications, the default behavior of `<Link>` components is to prefetch the linked routes when they enter the viewport. When used within navigation sidebars or long list views, this can trigger a concurrent avalanche of heavy server-side database queries as the user scrolls, severely impacting database performance and application responsiveness.
**Action:** Always use `prefetch={false}` on `<Link>` components within navigation sidebars or long list views to prevent these scroll-triggered concurrent avalanches of heavy server-side database queries.
