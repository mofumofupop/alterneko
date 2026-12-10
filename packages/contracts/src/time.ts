import * as z from "zod/v4";

/**
 * UTC の `Z` で終わる ISO 8601 の時刻。例: `2026-12-10T10:00:00Z`。
 * `+09:00` のようなオフセット付きは通さないので、文字列のまま比べて並べ替えられる。
 */
export const TimestampSchema = z.iso.datetime();
