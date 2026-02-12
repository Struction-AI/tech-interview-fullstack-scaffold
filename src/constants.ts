/**
 * Auth is unimplemented. We assume a single user for now.
 * Use this id for all canvas operations (create, list, getById, update, updateContent, delete).
 * When auth is added, replace usages with ctx.session.user.id.
 */
export const DEFAULT_USER_ID = "default-user";
