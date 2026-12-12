// The router and the row share a dynamic import. The browser coalesces the requests,
// including one that is still in flight when the user lifts their finger.
export async function loadDetailRoute() {
  return (await import("@/routes/detail")).DetailRoute;
}
