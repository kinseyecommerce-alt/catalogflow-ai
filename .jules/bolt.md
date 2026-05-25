## 2024-05-23 - React Cache for Next.js App Router Database Calls
**Learning:** In Next.js App Router, functions like `getCurrentUser()` can be called multiple times across a single request (e.g., in a layout, a page, and nested server components). This causes redundant N+1 queries to the database if not properly cached.
**Action:** Always wrap custom data-fetching functions (like Prisma queries) with `React.cache()` to memoize their execution for the duration of a server request, preventing redundant executions and improving latency significantly.

## 2024-05-25 - Next.js Link Prefetching Database Overload
**Learning:** Next.js automatically prefetches all `<Link>` components in the viewport. In dashboard layouts with many sidebar links, or list views with hundreds of rows (like the Products table), this triggers a concurrent avalanche of heavy server-side database queries per page load (the "scroll-triggered DDoS"), choking the Prisma client.
**Action:** Always set `prefetch={false}` on navigation sidebars and long lists of links. This defers data prefetching until the user hovers over the link, preserving fast UX while saving massive server resources.
