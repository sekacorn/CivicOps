import { InjectionToken } from "@angular/core";

type TabStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// On managed devices with storage disabled, keep credentials only until page reload.
export const TAB_STORAGE = new InjectionToken<TabStorage>(
  "CivicOps tab storage",
  {
    providedIn: "root",
    factory: () => {
      try {
        sessionStorage.setItem("civicops.storageCheck", "1");
        sessionStorage.removeItem("civicops.storageCheck");
        return sessionStorage;
      } catch {
        const memory = new Map<string, string>();
        return {
          getItem: (key) => memory.get(key) ?? null,
          setItem: (key, value) => memory.set(key, value),
          removeItem: (key) => memory.delete(key),
        };
      }
    },
  },
);
