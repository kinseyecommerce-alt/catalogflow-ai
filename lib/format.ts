export function titleCase(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

// ⚡ Bolt: Cache Intl.DateTimeFormat instance.
// Instantiating Intl objects is notoriously slow in V8/JavaScript.
// Reusing a single formatter improves render time significantly in long lists.
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function formatDate(value: Date) {
  return dateFormatter.format(value);
}

