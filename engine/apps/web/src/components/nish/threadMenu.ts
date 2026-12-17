import type { ContextMenuItem } from "@t3tools/contracts";

import type { ThreadActionMenuId } from "../threadActionMenu.logic";
import { isArabic } from "./text";

/** What people do to a chat every day, then the two ways to end it. */
const DAILY: ReadonlyArray<ThreadActionMenuId> = [
  "find",
  "pin",
  "unpin",
  "rename",
  "snooze",
  "unsnooze",
  "copy-thread",
];
const ENDING: ReadonlyArray<ThreadActionMenuId> = ["archive", "delete"];

/** Keeps every action: the daily ones in sight, the rest under More in the order they had. */
export function foldThreadMenu(
  items: ReadonlyArray<ContextMenuItem<ThreadActionMenuId>>,
): ReadonlyArray<ContextMenuItem<ThreadActionMenuId>> {
  const plain = ({ separatorBefore: _separator, ...item }: ContextMenuItem<ThreadActionMenuId>) => item;
  const daily = DAILY.flatMap((id) => items.filter((item) => item.id === id)).map(plain);
  const ending = items.filter((item) => ENDING.includes(item.id)).map(plain);
  const rest = items
    .filter((item) => !DAILY.includes(item.id) && !ENDING.includes(item.id))
    .map(plain);
  if (rest.length < 2) return items;
  return [
    ...daily,
    {
      // A submenu only: its children carry the actions.
      id: "organize",
      label: isArabic ? "المزيد" : "More",
      icon: "list-tree",
      children: rest,
    },
    ...ending.map((item, index) => (index === 0 ? { ...item, separatorBefore: true } : item)),
  ];
}
