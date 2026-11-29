import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { member } from "~/modules/organizations/schema";
import { db } from "~/server/db";
import {
  authRequest,
  callerFor,
  createUser,
  emailsTo,
  linkIn,
} from "../helpers/auth";

const errorCode = async (res: Response) =>
  ((await res.json()) as { code?: string }).code;

async function createOrg(cookie: string, name = "Firma") {
  const res = await authRequest("/organization/create", {
    body: {
      name,
      slug: `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}`,
    },
    cookie,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { id: string; name: string };
}

async function setActive(cookie: string, organizationId: string | null) {
  return authRequest("/organization/set-active", {
    body: { organizationId },
    cookie,
  });
}

async function invite(cookie: string, email: string, role: "member" | "admin") {
  const res = await authRequest("/organization/invite-member", {
    body: { email, role },
    cookie,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { id: string };
}

/** Vlasnik + pozvani član koji je prihvatio poziv, oboje sa aktivnom organizacijom. */
async function orgWithMember(role: "member" | "admin" = "member") {
  const owner = await createUser({ name: "Vlasnik" });
  const org = await createOrg(owner.cookie);
  const guest = await createUser({ name: "Gost" });
  const inv = await invite(owner.cookie, guest.email, role);
  const accept = await authRequest("/organization/accept-invitation", {
    body: { invitationId: inv.id },
    cookie: guest.cookie,
  });
  expect(accept.status).toBe(200);
  await setActive(guest.cookie, org.id);
  return { owner, guest, org };
}

describe("organizacije", () => {
  it("tvorac postaje vlasnik i organizacija postaje aktivna", async () => {
    const u = await createUser();
    const org = await createOrg(u.cookie, "Alfa");
    const api = await callerFor(u.cookie);
    const current = await api.organization.current();
    expect(current.organization.id).toBe(org.id);
    expect(current.role).toBe("owner");
    expect((await api.organization.members()).map((m) => m.email)).toEqual([
      u.email,
    ]);
  });

  it("bez aktivne organizacije orgProcedure traži izbor", async () => {
    const api = await callerFor((await createUser()).cookie);
    await expect(api.organization.current()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("poziv: email sa linkom → prihvatanje → član sa ulogom iz poziva", async () => {
    const owner = await createUser({ name: "Marko" });
    const org = await createOrg(owner.cookie, "Beta");
    const guest = await createUser();
    const inv = await invite(owner.cookie, guest.email, "admin");

    const [mail] = await emailsTo(guest.email).then((m) =>
      m.filter((x) => x.subject.startsWith("Poziv")),
    );
    expect(mail!.subject).toBe("Poziv u Beta");
    expect(mail!.text).toContain("Marko");
    expect(linkIn(mail!, `/accept-invitation/${inv.id}`)).toBeTruthy();

    await authRequest("/organization/accept-invitation", {
      body: { invitationId: inv.id },
      cookie: guest.cookie,
    });
    await setActive(guest.cookie, org.id);
    const current = await (
      await callerFor(guest.cookie)
    ).organization.current();
    expect(current.role).toBe("admin");
  });

  it("poziv ne može da prihvati korisnik kome nije upućen", async () => {
    const owner = await createUser();
    await createOrg(owner.cookie);
    const intended = await createUser();
    const intruder = await createUser();
    const inv = await invite(owner.cookie, intended.email, "admin");

    const res = await authRequest("/organization/accept-invitation", {
      body: { invitationId: inv.id },
      cookie: intruder.cookie,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db.$count(member, eq(member.userId, intruder.id))).toBe(0);
  });

  it("običan član ne vidi pozive na čekanju, admin vidi", async () => {
    const asMember = await orgWithMember("member");
    await expect(
      (
        await callerFor(asMember.guest.cookie)
      ).organization.pendingInvitations(),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const asAdmin = await orgWithMember("admin");
    await invite(asAdmin.owner.cookie, "neko@example.com", "member");
    const pending = await (
      await callerFor(asAdmin.guest.cookie)
    ).organization.pendingInvitations();
    expect(pending.map((i) => i.email)).toEqual(["neko@example.com"]);
  });

  it("običan član ne može da poziva ni uklanja druge", async () => {
    const { guest, owner } = await orgWithMember("member");
    const inv = await authRequest("/organization/invite-member", {
      body: { email: "x@example.com", role: "member" },
      cookie: guest.cookie,
    });
    expect(inv.status).toBe(403);
    expect(await errorCode(inv)).toBe(
      "YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION",
    );

    // Meta je drugi običan član (ne vlasnik): jedina prepreka je provera prava,
    // ne pravilo "jedini vlasnik ne može biti uklonjen".
    const third = await createUser();
    const thirdInv = await invite(owner.cookie, third.email, "member");
    await authRequest("/organization/accept-invitation", {
      body: { invitationId: thirdInv.id },
      cookie: third.cookie,
    });
    const thirdMember = await db.query.member.findFirst({
      where: eq(member.userId, third.id),
    });
    const rm = await authRequest("/organization/remove-member", {
      body: { memberIdOrEmail: thirdMember!.id },
      cookie: guest.cookie,
    });
    // Better Auth ovde vraća 401 (ne 403), pa proveravamo stabilan kod greške.
    expect(await errorCode(rm)).toBe(
      "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER",
    );
    expect(await db.$count(member, eq(member.userId, third.id))).toBe(1);
  });

  it("uklonjen član ODMAH gubi pristup, iako mu je organizacija još aktivna u sesiji", async () => {
    const { owner, guest, org } = await orgWithMember("member");
    const guestApi = await callerFor(guest.cookie);
    await expect(guestApi.organization.current()).resolves.toMatchObject({
      role: "member",
    });

    const guestMember = await db.query.member.findFirst({
      where: eq(member.userId, guest.id),
    });
    const rm = await authRequest("/organization/remove-member", {
      body: { memberIdOrEmail: guestMember!.id, organizationId: org.id },
      cookie: owner.cookie,
    });
    expect(rm.status).toBe(200);

    // orgProcedure proverava članstvo u bazi pri svakom pozivu, ne veruje sesiji.
    await expect(
      (await callerFor(guest.cookie)).organization.members(),
    ).rejects.toMatchObject({
      code: expect.stringMatching(/FORBIDDEN|PRECONDITION_FAILED/),
    });
  });

  it("ne može se aktivirati organizacija čiji korisnik nije član", async () => {
    const owner = await createUser();
    const org = await createOrg(owner.cookie);
    const outsider = await createUser();
    const res = await setActive(outsider.cookie, org.id);
    expect(res.status).toBe(403);
    await expect(
      (await callerFor(outsider.cookie)).organization.current(),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("jedan korisnik je član iste organizacije najviše jednom (ograničenje u bazi)", async () => {
    const { guest, org } = await orgWithMember();
    await expect(
      db.insert(member).values({
        id: "dup",
        organizationId: org.id,
        userId: guest.id,
        role: "member",
        createdAt: new Date(),
      }),
    ).rejects.toThrow();
  });
});
