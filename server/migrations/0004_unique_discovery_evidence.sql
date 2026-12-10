-- Migration number: 0004 	 2026-12-11T00:00:00.000Z

-- 発見の根拠に引用した発言は 1 回しか使えない (ADR-014)。0002 は書き換えず、UNIQUE の索引を足す。
-- 0002 の event_id の索引は、この索引で代わりが利くので消す。
CREATE UNIQUE INDEX discovery_evidence_unique_event ON discovery_evidence (event_id);
DROP INDEX discovery_evidence_by_event;
