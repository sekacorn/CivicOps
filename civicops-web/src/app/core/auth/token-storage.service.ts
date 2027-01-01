import { inject, Injectable } from "@angular/core";
import { TAB_STORAGE } from "./tab-storage";
import { TokenResponse } from "../models/auth.models";

const ACCESS_TOKEN = "civicops.accessToken";
const REFRESH_TOKEN = "civicops.refreshToken";

@Injectable({ providedIn: "root" })
export class TokenStorageService {
  private readonly storage = inject(TAB_STORAGE);
  constructor() {
    // Retire only CivicOps' former persistent keys. Do not resume an old user's session.
    try {
      localStorage.removeItem(ACCESS_TOKEN);
      localStorage.removeItem(REFRESH_TOKEN);
      localStorage.removeItem("civicops.selectedOrganizationId");
    } catch {
      // Storage can be blocked on managed devices. Never fall back to durable storage.
    }
  }

  get accessToken(): string | null {
    return this.storage.getItem(ACCESS_TOKEN);
  }

  get refreshToken(): string | null {
    return this.storage.getItem(REFRESH_TOKEN);
  }

  save(tokens: TokenResponse): void {
    this.storage.setItem(ACCESS_TOKEN, tokens.accessToken);
    this.storage.setItem(REFRESH_TOKEN, tokens.refreshToken);
  }

  clear(): void {
    this.storage.removeItem(ACCESS_TOKEN);
    this.storage.removeItem(REFRESH_TOKEN);
  }
}
