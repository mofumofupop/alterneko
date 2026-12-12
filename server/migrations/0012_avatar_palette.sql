-- Migration number: 0012  2026-12-12T14:00:00.000Z
-- 旧3種はいずれも同じ白髪・ミントで表示されていた。本人と履歴を同じ配色に移す。
-- 既存の自由配色、NULL、未知の値、revision と更新日時は変更しない。

UPDATE avatars
SET preset_id = 'mint1-FAF6FA75DAD0DAEBF117495822D5CA'
WHERE preset_id IN ('blue-glasses', 'pink-ribbon', 'white-plain');

UPDATE encounter_participants
SET appearance_preset_id = 'mint1-FAF6FA75DAD0DAEBF117495822D5CA'
WHERE appearance_preset_id IN ('blue-glasses', 'pink-ribbon', 'white-plain');

UPDATE board_posts
SET appearance_preset_id = 'mint1-FAF6FA75DAD0DAEBF117495822D5CA'
WHERE appearance_preset_id IN ('blue-glasses', 'pink-ribbon', 'white-plain');
