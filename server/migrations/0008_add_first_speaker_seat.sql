-- Migration number: 0008 	 2026-12-11T11:30:00.000Z

-- 1 通目を送る席を出会いごとに持つ (ADR-026)。
-- 先に話す側を、先に待っていた seat 0 から、あとから入った seat 1 に変えた。
-- デプロイのときに進んでいる会話の手番が途中で入れ替わらないよう、前からある出会いは 0 のままにし、新しい出会いだけ 1 で作る。
ALTER TABLE encounters ADD COLUMN first_speaker_seat INTEGER NOT NULL DEFAULT 0 CHECK (first_speaker_seat IN (0, 1));
