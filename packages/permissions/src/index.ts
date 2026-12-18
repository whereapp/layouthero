// Public barrel exports — @layouthero/permissions (M3-06).
export type {
  PermissionScope,
  Role,
  PermissionDecision,
  PermissionGrant,
  AuditEntry,
  OneUseApproval,
  PermissionManager,
  PermissionManagerOptions,
} from "./types";
export { ROLE_SCOPES } from "./types";
export { PermissionManagerImpl, createPermissionManager } from "./manager";
