import { AvatarManifestSchema } from "@alterneko/contracts";
import manifestJson from "../../../assets/avatars/manifest.json";

/** 選べる外見のプリセットの一覧。assets/avatars/manifest.json を読み込むときに検証する */
export const manifest = AvatarManifestSchema.parse(manifestJson);
