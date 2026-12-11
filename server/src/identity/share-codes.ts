import { type OwnerId, OwnerIdSchema } from "@alterneko/contracts";
import * as z from "zod/v4";

/** 共有のコードが使える時間 (ADR-012) */
export const SHARE_CODE_TTL_SECONDS = 10 * 60;

// Crockford の Base32。読み間違えやすい I、L、O、U を使わない。
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 8;

/**
 * 入力された共有のコード。全角と半角、大文字と小文字、区切りのハイフンと空白の違いを無視し、
 * 読み間違えやすい O を 0 に、I と L を 1 にそろえる (Crockford の Base32 の決まり)。
 */
export const ShareCodeSchema = z
  .string()
  .max(64)
  .transform((value) =>
    value
      .normalize("NFKC")
      .toUpperCase()
      .replace(/[\s-]/g, "")
      .replaceAll("O", "0")
      .replace(/[IL]/g, "1"),
  )
  .refine((value) => new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`).test(value));

/** 8 文字 (40 ビット) の乱数のコードを、読みやすいよう 4 文字ずつハイフンで区切って返す */
const generateShareCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  const value = bytes.reduce((total, byte) => total * 256 + byte, 0);
  const symbols = Array.from(
    { length: CODE_LENGTH },
    (_, index) =>
      ALPHABET[Math.floor(value / 32 ** (CODE_LENGTH - 1 - index)) % 32],
  ).join("");
  return `${symbols.slice(0, 4)}-${symbols.slice(4)}`;
};

// コードは 40 ビットの乱数で総当たりに時間がかかるので、パスワードと違ってソルトもペッパーもかけない。
const hashShareCode = async (normalizedCode: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedCode),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

/**
 * 閲覧者の共有のコードを出す。前に出したコードは使えなくなる。期限の切れたほかの人のコードもここで消す。
 *
 * @example
 * const { code, expiresAt } = await createShareCode(env.DB, viewer.ownerId);
 * code; // => "7K3M-Q9TX"
 */
export const createShareCode = async (db: D1Database, ownerId: OwnerId) => {
  const code = generateShareCode();
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + SHARE_CODE_TTL_SECONDS * 1000,
  ).toISOString();
  await db.batch([
    db
      .prepare("DELETE FROM share_codes WHERE owner_id = ? OR expires_at <= ?")
      .bind(ownerId, now.toISOString()),
    db
      .prepare(
        "INSERT INTO share_codes (code_hash, owner_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        await hashShareCode(ShareCodeSchema.parse(code)),
        ownerId,
        expiresAt,
        now.toISOString(),
      ),
  ]);
  return { code, expiresAt };
};

/**
 * 共有のコードを使い、コードを出したユーザーの ownerId を返す。コードは 1 回で消える。
 * 違うコードや期限の切れたコードには null を返す。code は ShareCodeSchema に通したものを渡す。
 *
 * @example
 * const ownerId = await redeemShareCode(env.DB, "7K3MQ9TX"); // => "own_…" か null
 */
export const redeemShareCode = async (db: D1Database, code: string) => {
  // 同じコードが同時に使われても、DELETE で行を取れた 1 つの要求だけが通る。
  const row = await db
    .prepare(
      "DELETE FROM share_codes WHERE code_hash = ? RETURNING owner_id, expires_at",
    )
    .bind(await hashShareCode(code))
    .first<{ owner_id: string; expires_at: string }>();
  if (row === null || row.expires_at <= new Date().toISOString()) {
    return null;
  }
  return OwnerIdSchema.parse(row.owner_id);
};
