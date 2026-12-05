import { z } from "zod";

const denied = z.strictObject({denied:z.literal(true)});
const id = z.string().uuid();
const date = z.iso.datetime({offset:true});
const memberPage = z.strictObject({
  members:z.array(z.strictObject({
    user_id:id, role:z.enum(["owner","admin","staff","customer"]),
    status:z.enum(["active","invited","suspended"]), created_at:date,
  })).max(100),
  next_cursor:id.nullable(),
});
const invitationPage = z.strictObject({
  invitations:z.array(z.strictObject({
    id, recipient_email:z.string().min(1).max(254), role:z.enum(["admin","staff","customer"]),
    created_at:date, expires_at:date, accepted_at:date.nullable(), revoked_at:date.nullable(),
  })).max(100),
  next_cursor:id.nullable(),
});

function advances(keys: string[], next: string | null, after: string | null): boolean {
  let previous = after?.toLowerCase();
  for (const key of keys) {
    const normalized = key.toLowerCase();
    if (previous && normalized <= previous) return false;
    previous = normalized;
  }
  return next === null || (keys.length === 100 && next.toLowerCase() === previous);
}

export function tenantMemberPage(data: unknown, after: string | null) {
  if (denied.safeParse(data).success) return {kind:"denied"} as const;
  const page = memberPage.safeParse(data);
  return page.success && advances(page.data.members.map(row=>row.user_id),page.data.next_cursor,after)
    ? {kind:"page", data:page.data} as const : null;
}

export function tenantInvitationPage(data: unknown, after: string | null) {
  if (denied.safeParse(data).success) return {kind:"denied"} as const;
  const page = invitationPage.safeParse(data);
  return page.success && advances(page.data.invitations.map(row=>row.id),page.data.next_cursor,after)
    ? {kind:"page", data:page.data} as const : null;
}
