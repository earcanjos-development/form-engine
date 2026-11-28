import type { Role } from "@earcanjos/form-types";

export type { Role };

export interface SessionContext {
  sessionId: string;
  url?: string;
  role: Role;
  company?: string;
}

export interface LocalUser {
  id: string;
  company?: string;
}

export interface RoleStorageOptions {
  roleKey?: string;
  userKey?: string;
  storage?: Storage;
}

const DEFAULT_ROLE_KEY = "inquerito.role";
const DEFAULT_USER_KEY = "inquerito.user";

function resolveStorage(opts?: RoleStorageOptions): Storage | undefined {
  if (opts?.storage) return opts.storage;
  if (typeof localStorage !== "undefined") return localStorage;
  return undefined;
}

function isRole(value: unknown): value is Role {
  return (
    value === "viewer" ||
    value === "editor" ||
    value === "master" ||
    value === "admin" ||
    value === "masterAdmin"
  );
}

/**
 * Single source of truth for edit permission.
 * - viewer: never
 * - editor: only own, and only while not locked (e.g. approved review)
 * - master / admin / masterAdmin: always
 */
export function canEdit(
  opts: { ownerId?: string; locked?: boolean },
  role: Role,
  userId: string,
): boolean {
  switch (role) {
    case "viewer":
      return false;
    case "editor":
      return opts.ownerId === userId && !opts.locked;
    case "master":
    case "admin":
    case "masterAdmin":
      return true;
  }
}

export function getCurrentRole(opts?: RoleStorageOptions): Role {
  const storage = resolveStorage(opts);
  if (!storage) {
    return "editor";
  }
  const key = opts?.roleKey ?? DEFAULT_ROLE_KEY;
  const stored = storage.getItem(key);
  return isRole(stored) ? stored : "editor";
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function getCurrentUser(opts?: RoleStorageOptions): LocalUser {
  const storage = resolveStorage(opts);
  if (!storage) {
    return { id: "server-user" };
  }
  const userKey = opts?.userKey ?? DEFAULT_USER_KEY;
  const raw = storage.getItem(userKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<LocalUser>;
      if (parsed && typeof parsed.id === "string") {
        return { id: parsed.id, company: parsed.company };
      }
    } catch (error) {
      console.warn("Corrupted local user storage, resetting", error);
    }
  }
  const user: LocalUser = { id: generateId() };
  storage.setItem(userKey, JSON.stringify(user));
  return user;
}

import type { SurveyInstance, NewSurveyInstance } from "@earcanjos/form-types";

export function createSurveyInstance(params: NewSurveyInstance): SurveyInstance {
  const user = getCurrentUser();
  return {
    ...params,
    ownerId: user.id,
    ownerRole: getCurrentRole(),
    synced: params.synced ?? true,
    archived: params.archived ?? false,
    locked: params.locked ?? false,
    starred: params.starred ?? false,
  };
}
