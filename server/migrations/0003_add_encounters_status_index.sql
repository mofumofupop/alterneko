-- Migration number: 0003 	 2026-12-10T14:55:01.187Z

-- start_encounter と get_encounter は呼ばれるたびに期限を過ぎた waiting を探し、start_encounter はいちばん前から待っている waiting と組む (ADR-016)。
-- 索引がないと、ホストの LLM が 10 秒おきに get_encounter を呼び直すたびに encounters 全体を読む。
CREATE INDEX encounters_by_status ON encounters (status, started_at);
