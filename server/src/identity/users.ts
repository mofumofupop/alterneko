import { type OwnerId, OwnerIdSchema } from "@alterneko/contracts";
import * as z from "zod/v4";
import { hashPassword, verifyPassword } from "./password.ts";

/**
 * ログイン名。全角と半角、前後の空白の違いで別のユーザーができないよう、NFKC にして前後の空白を除いてから比べる。
 * 大文字と小文字は users.login_name の COLLATE NOCASE で同じ名前として扱う。
 * 長さは D1 の length() と同じくコードポイントで数える (z.string().max は UTF-16 のコード単位で数えるので使わない)。
 */
export const LoginNameSchema = z
  .string()
  .transform((value) => value.normalize("NFKC").trim())
  .refine((value) => {
    const length = [...value].length;
    return length >= 1 && length <= 32;
  })
  // ゼロ幅スペースなどの見えない文字や制御文字を入れると、見た目が同じで別のユーザーができるので弾く。
  .refine(
    (value) => value.isWellFormed() && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value),
  );

/** パスワード。全角と半角の違いで照合に失敗しないよう NFKC にする。前後の空白は意味があるかもしれないので残す */
export const PasswordSchema = z
  .string()
  .transform((value) => value.normalize("NFKC"))
  .refine((value) => {
    const length = [...value].length;
    return length >= 8 && length <= 128;
  })
  // 孤立サロゲートは TextEncoder で U+FFFD になり、別のパスワードが同じハッシュになるので弾く。
  .refine((value) => value.isWellFormed());

type UserRow = { owner_id: string; password_hash: string };

export type LoginResult =
  | { ok: true; ownerId: OwnerId; created: boolean }
  | { ok: false; reason: "wrong_password" };

const findUser = (db: D1Database, loginName: string) =>
  db
    .prepare("SELECT owner_id, password_hash FROM users WHERE login_name = ?")
    .bind(loginName)
    .first<UserRow>();

/**
 * ログイン名とパスワードでログインする。初めての名前なら新しく登録する (ADR-011)。
 * loginName と password は LoginNameSchema と PasswordSchema に通したものを渡す。pepper はシークレットの PASSWORD_PEPPER。
 *
 * @example
 * await loginOrRegister(env.DB, "みけ", "correct horse", env.PASSWORD_PEPPER);
 * // => { ok: true, ownerId: "own_…", created: true }
 */
export const loginOrRegister = async (
  db: D1Database,
  loginName: string,
  password: string,
  pepper: string,
): Promise<LoginResult> => {
  let user = await findUser(db, loginName);
  if (user === null) {
    const ownerId = OwnerIdSchema.parse(`own_${crypto.randomUUID()}`);
    // 同じ名前で同時に登録されたときは、あとの INSERT を何もしないで済ませ、先に登録された行で照合する。
    const inserted = await db
      .prepare(
        "INSERT INTO users (owner_id, login_name, password_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (login_name) DO NOTHING",
      )
      .bind(
        ownerId,
        loginName,
        await hashPassword(password, pepper),
        new Date().toISOString(),
      )
      .run();
    if (inserted.meta.changes === 1) {
      return { ok: true, ownerId, created: true };
    }
    user = await findUser(db, loginName);
    if (user === null) {
      throw new Error("登録できず、既存のユーザーも見つからなかった");
    }
  }
  if (!(await verifyPassword(password, user.password_hash, pepper))) {
    return { ok: false, reason: "wrong_password" };
  }
  return {
    ok: true,
    ownerId: OwnerIdSchema.parse(user.owner_id),
    created: false,
  };
};
