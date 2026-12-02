import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { db } from "./commerce/db.server";

const accessSeconds = 10 * 60;
export const sessionSeconds = 7 * 24 * 60 * 60;
const issuer = "boys-and-girlz";
const audience = "store-admin";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ownerFields = { id: true, email: true, role: true } as const;
type OwnerIdentity = { id: string; email: string | null; role: string };

export function validateAuthConfig() {
  const secret = Buffer.from(process.env.JWT_ACCESS_SECRET || "");
  if (secret.length < 32)
    throw new Error("JWT_ACCESS_SECRET must contain at least 32 bytes.");
  const origin = process.env.APP_ORIGIN;
  if (origin) {
    const url = URL.parse(origin);
    if (
      !url ||
      url.origin !== origin ||
      (url.protocol !== "https:" &&
        !(
          process.env.NODE_ENV !== "production" &&
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        ))
    )
      throw new Error(
        "APP_ORIGIN must be an exact HTTPS origin (HTTP loopback is supported for development).",
      );
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("Production owner authentication requires APP_ORIGIN.");
  }
  return secret;
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}
export function validOwnerEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const argonSettings = {
  parallelism: 1,
  tagLength: 32,
  memory: 19 * 1024,
  passes: 2,
};
const hashPrefix = "$argon2id$v=19$m=19456,t=2,p=1$";
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      "argon2id",
      { ...argonSettings, message: password, nonce: salt },
      (error, hash) => (error ? reject(error) : resolve(hash)),
    ),
  );
}
function base64(bytes: Buffer) {
  return bytes.toString("base64").replace(/=+$/, "");
}
export async function hashOwnerPassword(password: string) {
  if (password.length < 12 || Buffer.byteLength(password) > 1024)
    throw new Error(
      "Choose a password of at least 12 characters and at most 1024 bytes.",
    );
  const salt = randomBytes(16);
  return hashPrefix + base64(salt) + "$" + base64(await derive(password, salt));
}
// Unknown emails take the same expensive verification path as existing accounts.
const dummyHash =
  hashPrefix + base64(randomBytes(16)) + "$" + base64(randomBytes(32));
export async function verifyOwnerPassword(
  password: string,
  encoded: string | null,
) {
  if (Buffer.byteLength(password) > 1024) return false;
  const match =
    /^\$argon2id\$v=19\$m=19456,t=2,p=1\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(
      encoded || dummyHash,
    );
  if (!match) return false;
  return (
    timingSafeEqual(
      await derive(password, Buffer.from(match[1], "base64")),
      Buffer.from(match[2], "base64"),
    ) && !!encoded
  );
}

function activeOwner(
  value: OwnerIdentity | null,
): value is OwnerIdentity & { email: string } {
  return !!value?.email && value.role === "owner";
}
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function isRefreshToken(value: string) {
  return /^[a-zA-Z0-9_-]{43}$/.test(value);
}
async function issue(
  owner: OwnerIdentity & { email: string },
  sessionId: string,
  expiresAt: Date,
  refresh: string,
) {
  const now = Math.floor(Date.now() / 1000);
  const exp = Math.min(
    now + accessSeconds,
    Math.floor(expiresAt.getTime() / 1000),
  );
  const access = await new SignJWT({ sid: sessionId, role: "owner" })
    .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
    .setSubject(owner.id)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(validateAuthConfig());
  return {
    access,
    refresh,
    accessExpiresAt: exp * 1000,
    sessionExpiresAt: expiresAt.getTime(),
    owner: { id: owner.id, email: owner.email, role: owner.role },
  };
}
export async function verifyAccessToken(token: string) {
  if (!token || token.length > 2048) return null;
  const key = validateAuthConfig();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      typ: "at+jwt",
      issuer,
      audience,
      maxTokenAge: accessSeconds,
      requiredClaims: ["iat", "exp", "sub", "sid", "role"],
    });
    if (
      !payload.sub ||
      !uuid.test(payload.sub) ||
      typeof payload.sid !== "string" ||
      !uuid.test(payload.sid) ||
      payload.role !== "owner"
    )
      return null;
    return {
      ownerId: payload.sub,
      sessionId: payload.sid,
      expiresAt: payload.exp! * 1000,
    };
  } catch {
    return null;
  }
}

export async function startOwnerSession(email: string, password: string) {
  const owner = validOwnerEmail(email)
    ? await db.owner.findUnique({ where: { email } })
    : null;
  if (
    !(await verifyOwnerPassword(password, owner?.passwordHash ?? null)) ||
    !activeOwner(owner)
  )
    return null;
  const refresh = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionSeconds * 1000);
  // Removing expired families also removes their audit hashes by FK cascade.
  await db.ownerSession.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
  const session = await db.ownerSession.create({
    data: {
      ownerId: owner.id,
      expiresAt,
      tokens: { create: { digest: digest(refresh) } },
    },
  });
  return issue(owner, session.id, expiresAt, refresh);
}

export async function currentOwner(access: string) {
  const claims = await verifyAccessToken(access);
  if (!claims) return null;
  const session = await db.ownerSession.findFirst({
    where: {
      id: claims.sessionId,
      ownerId: claims.ownerId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { owner: { select: ownerFields } },
  });
  if (!session || !activeOwner(session.owner)) return null;
  return {
    id: session.owner.id,
    email: session.owner.email,
    role: session.owner.role,
    expiresAt: claims.expiresAt,
  };
}

export async function rotateOwnerSession(refresh: string) {
  if (!isRefreshToken(refresh)) return null;
  const oldDigest = digest(refresh);
  return db.$transaction(async (tx) => {
    const key = await tx.ownerRefreshToken.findUnique({
      where: { digest: oldDigest },
      select: { sessionId: true },
    });
    if (!key) return null;
    // Serialize rotation with other refreshes and logout for this session.
    await tx.$queryRaw`SELECT id FROM public.owner_sessions WHERE id = ${key.sessionId}::uuid FOR UPDATE`;
    const record = await tx.ownerRefreshToken.findUnique({
      where: { digest: oldDigest },
      include: { session: { include: { owner: { select: ownerFields } } } },
    });
    const now = new Date();
    if (
      !record ||
      record.session.revokedAt ||
      record.session.expiresAt <= now ||
      !activeOwner(record.session.owner)
    )
      return null;
    if (record.usedAt) {
      await tx.ownerSession.update({
        where: { id: key.sessionId },
        data: { revokedAt: now },
      });
      // Return normally so the replay revocation commits.
      return null;
    }
    const next = randomBytes(32).toString("base64url");
    await tx.ownerRefreshToken.update({
      where: { digest: oldDigest },
      data: { usedAt: now },
    });
    await tx.ownerRefreshToken.create({
      data: { sessionId: key.sessionId, digest: digest(next) },
    });
    return issue(
      record.session.owner,
      key.sessionId,
      record.session.expiresAt,
      next,
    );
  });
}

export async function revokeOwnerSession(access: string, refresh: string) {
  const claims = await verifyAccessToken(access);
  const sources = [];
  if (claims) sources.push({ id: claims.sessionId, ownerId: claims.ownerId });
  if (isRefreshToken(refresh))
    sources.push({ tokens: { some: { digest: digest(refresh) } } });
  if (sources.length)
    await db.ownerSession.updateMany({
      where: { revokedAt: null, OR: sources },
      data: { revokedAt: new Date() },
    });
}
