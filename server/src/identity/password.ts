// パスワードは、シークレットのペッパーを鍵にした HMAC-SHA256 にかけてから PBKDF2-SHA256 でハッシュにし、
// 回数とソルトを含めた 1 つの文字列で保存する (ADR-011)。形は pbkdf2$<回数>$<ソルト>$<ハッシュ> で、ソルトとハッシュは base64。
// D1 だけが漏れても、ペッパーがなければ総当たりを始められない。

// Workers の無料プランの CPU 時間 (10ms) に収めるため、回数はペッパーで補える程度まで下げる。
const ITERATIONS = 20_000;
// 照合で受け付ける回数の上限。Workers の PBKDF2 で使える回数の上限が 100,000。
const MAX_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

const derive = async (
  password: string,
  pepper: string,
  salt: Uint8Array,
  iterations: number,
) => {
  if (pepper === "") {
    // ペッパーなしでハッシュを作ったり照合したりしない。
    throw new Error("PASSWORD_PEPPER が設定されていない");
  }
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const peppered = await crypto.subtle.sign(
    "HMAC",
    hmacKey,
    encoder.encode(password),
  );
  const key = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
};

/**
 * パスワードを保存用の文字列にする。平文は保存しない。pepper はシークレットの PASSWORD_PEPPER。
 *
 * @example
 * await hashPassword("correct horse", env.PASSWORD_PEPPER); // => "pbkdf2$20000$<ソルト>$<ハッシュ>"
 */
export const hashPassword = async (password: string, pepper: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, pepper, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
};

/**
 * パスワードが保存したハッシュと合うかを確かめる。形の壊れた文字列には false を返す。
 *
 * @example
 * await verifyPassword("correct horse", stored, env.PASSWORD_PEPPER); // => true
 */
export const verifyPassword = async (
  password: string,
  stored: string,
  pepper: string,
) => {
  const [scheme, iterationsText, saltText, hashText] = stored.split("$");
  const iterations = Number(iterationsText);
  if (
    scheme !== "pbkdf2" ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_ITERATIONS ||
    saltText === undefined ||
    hashText === undefined
  ) {
    return false;
  }
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = fromBase64(saltText);
    expected = fromBase64(hashText);
  } catch {
    return false;
  }
  const actual = await derive(password, pepper, salt, iterations);
  // 比べる時間から一致した長さを推測されないよう、Workers の定数時間の比較を使う。
  return (
    actual.byteLength === expected.byteLength &&
    crypto.subtle.timingSafeEqual(actual, expected)
  );
};
