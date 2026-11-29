# 試作（モックアップ）の元ファイル

claude.ai の試作キャンバス（https://claude.ai/artifact/Fb9diT2cpVDGnYFzxeUELk）から写したもの。
Codex などキャンバスを開けない作業者が、見た目・並び・アニメーションの秒数を読むための**参考資料**。
アプリからは読み込まない。

| ファイル | 画面 | 設計書 |
|---|---|---|
| E-campfire.dc.html | 焚き火 | §5.3 |
| F-hatch.dc.html | 孵化の瞬間 | §5.5 |
| G-next-egg.dc.html | 次の卵をえらぶ | §5.6 |
| H-focus-journey.dc.html | 集中中の旅 | §5.7 |
| I-first-campfire.dc.html | はじめての焚き火（オトモン0体） | §5.8 |

## 読み方の注意
- `.dc.html` は試作ツール専用の形式。`<x-dc>` の中が画面、`<helmet><style>` がアニメーション、末尾の `class Component` が動き
- `src="/_blob/…"` は試作ツール上の画像。アプリでは次に置き換える
  - `97510d61…` → `assets/camp/bg-desert.webp`（背景）
  - `533a172a…` / `1eec26a3…` / `e8cb46f3…` → `assets/camp/flame1.png` / `flame2.png` / `flame3.png`
  - `2dd546dc…` → `assets/eggs/sand_egg.webp`
  - `e4053bf0…` → にじいろスライム（`assets/otomon/roster/pet_100.webp`。実装ではお供の絵）
  - `12d23431…` → ひのこサラマンダー（`assets/otomon/roster/pet_026.webp`。実装では生まれた子の絵）
  - `498f2c67…` → 導きの妖精（`assets/guide-fairy-smile.webp`）
  - `1f35ec9b…` / `8c9dde41…` → 卵の殻の上下（実装では卵の絵を `clip-path` で分ける）
- 背景の位置合わせ：場面は 390×330、背景は `left:-52px; width:495px; height:330px`。炎は `left:163px; top:136px; 64×88`、卵は `left:266px; top:192px; 44×53`、お供は `left:60px; top:172px; 80×80`
