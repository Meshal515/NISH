/** Map the route that actually committed. Screens outside the four destinations have no pill. */
export function phoneDestination(pathname: string) {
  const [, section, page] = pathname.split("/");
  if (section === "nish") {
    if (page === "project" || page === "projects") return 1;
    if (page === "vault") return 2;
    if (page === "account") return 3;
    return -1;
  }
  if (section === "projects") return 1;
  if (["", "draft", "new", "threads", "linked"].includes(section ?? "")) return 0;
  if (["settings", "usage", "workflows", "pull-requests", "issues"].includes(section ?? "")) return -1;
  return page ? 0 : -1; // /$environmentId/$threadId
}
