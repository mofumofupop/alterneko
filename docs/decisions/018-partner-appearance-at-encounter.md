# ADR-018: show_discoveries の相手の外見は、出会ったときのものにする

- 日付: 2026-12-11
- ステータス: Accepted (B 担当のまろん｡が決めた)
- 背景: `show_discoveries` の結果 (`DiscoveryCollection`) には、発見の出所の相手の外見 (`sourceAvatar.appearancePresetId`) が入る。App はこれで相手の猫を描く ([ADR-015](015-app-welcome-home.md))。相手はあとから `update_avatar` で外見を変えられるので、出会ったときの外見と、`show_discoveries` を呼んだ時点の外見がずれることがある。どちらを返すかは #11 で決めることになっていた (ADR-015 の「次に検証すること」、A の引き継ぎ)。これまでの D1 には、出会ったときの外見を残す列がなかった
- 選択肢:
  - 出会ったときの外見を返す。出会いに入るときに、参加者の行に外見を写しておく
  - `show_discoveries` を呼んだ時点の外見を返す。`avatars` の今の値を読む
- 決定:
  - 相手の外見は、出会ったときのものを返す。`start_encounter` で出会いに入るときに、その時点の `avatars.preset_id` を `encounter_participants.appearance_preset_id` に写す (マイグレーション 0005)
  - 先に待っていた側 (seat 0) は、`waiting` の出会いを作ったときの外見を写す。待つのは長くても 90 秒 (ADR-016) なので、組んだ時刻に写し直すことはしない
  - 0005 より前の参加者の行は、マイグレーションのときの外見で埋める
  - 本人の外見 (`viewerAvatar`) は、これまでどおり `show_discoveries` を呼んだ時点のもの (仮。#30)。本人の猫はいまのご主人の猫として帰ってくるので、相手とは時点が違ってよい
- 理由: App に描く相手の猫は、実際に出会った猫であるべきで、あとから変わった外見で描くと、起きていない出会いを見せることになる (AGENTS.md: 演出と事実のデータを分ける)。参加者の行に写しておけば、`show_discoveries` は発見と出会いを結ぶだけで外見が決まり、外見の履歴を別の表で持たずに済む
- 代償: `encounter_participants` の列が 1 つ増える。表を作り直さずに足したので、列は NULL を許し、`start_encounter` が必ず入れることで埋める。NULL が入っていたら、`show_discoveries` の結果の検証で例外になる
- 次に検証すること: 本人の外見を呼んだ時点のままにするか (#30、A と確かめる)
