import { useMemo, useSyncExternalStore } from "react";
import type { Para } from "@notetaker/shared";

export type Shelf = Para | "archive";

export type Route =
  | { page: "home" }
  | { page: "inbox" }
  | { page: "daily"; day?: string }
  | { page: "habits" }
  | { page: "review" }
  | { page: "shelf"; shelf: Shelf }
  | { page: "space"; id: string }
  | { page: "note"; id: string };

const SHELVES = ["project", "area", "resource", "archive"];

export function parseRoute(hash: string): Route {
  const [page, arg] = hash.replace(/^#\/?/, "").split("/");
  switch (page) {
    case "inbox":
    case "habits":
    case "review":
      return { page };
    case "daily":
      return { page, day: arg && /^\d{4}-\d\d-\d\d$/.test(arg) ? arg : undefined };
    case "shelf":
      return arg && SHELVES.includes(arg) ? { page, shelf: arg as Shelf } : { page: "home" };
    case "space":
    case "note":
      return arg ? { page, id: arg } : { page: "home" };
    default:
      return { page: "home" };
  }
}

export function href(route: Route): string {
  switch (route.page) {
    case "home":
      return "#/";
    case "daily":
      return route.day ? `#/daily/${route.day}` : "#/daily";
    case "shelf":
      return `#/shelf/${route.shelf}`;
    case "space":
    case "note":
      return `#/${route.page}/${route.id}`;
    default:
      return `#/${route.page}`;
  }
}

export function go(route: Route) {
  location.hash = href(route);
}

const subscribe = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => parseRoute(hash), [hash]);
}

/** Absolute, so links between notes also work from the desktop and mobile apps. */
export const noteUrl = (id: string) => `${location.origin}/${href({ page: "note", id })}`;
export const noteIdFromUrl = (url: string) => url.match(/#\/note\/([\w-]+)/)?.[1] ?? null;
