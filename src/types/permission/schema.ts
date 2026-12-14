/**
 * Role of a workspace or project member, stored as a number in the `role` columns (upstream `ROLE`). Higher means
 * more rights, so `role >= EUserRole.MEMBER` means member or admin. This file has no imports so client code, server
 * code and the DB schema can all use it.
 */
export enum EUserRole {
  GUEST = 5,
  MEMBER = 15,
  ADMIN = 20
}
