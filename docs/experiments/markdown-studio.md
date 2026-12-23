# Markdown Studio — E01〜E04（2026-12-16）

復帰元の旧版は `markdown-studio` ブランチに保存済み。2026-12-16にmainへ復帰した。以下は復帰前の限定条件での測定であり、現行版での再検証が必要。現行要件は [製品仕様](../product.md)。

## E01 操作領域

R03/R04・WCAG参照。EasyMDE固定7列・高さ40pxからCSS Gridの可変列と44px以上の目標、Tab操作へ。320/360/393/430/575/768 CSS pxで寸法・横はみ出し・編集/プレビュー/ヘルプを検証し通過。実際の誤タップ率・操作時間・変更前実測は未評価。[CI 49670679325](https://github.com/kmmz532/low-latte/actions/runs/49670679325) / [旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E01-touch-targets.md)。

## E02 起動安定性

R08参照。Ubuntu 24.04のChromium、各5独立コンテキスト、ライトモード、ローカルHTTPとCDN。編集・保存初期化までのperformance.now()、完了リクエスト・本文サイズ、エラーを記録。DNS等のキャッシュは完全に制御できない。

| 環境 | 起動時間5試行 (ms) | 中央値 (ms) | リクエスト数/回 | 本文転送量中央値 (B) | 失敗 |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop Chrome | 150.8, 151.6, 149.8, 147.6, 139.7 | 149.8 | 28 | 428132 | 0/5 |
| Pixel 7 | 143.7, 148.2, 138.9, 141.9, 144.2 | 143.7 | 28 | 428113 | 0/5 |

[CI 49670679325](https://github.com/kmmz532/low-latte/actions/runs/49670679325) / [旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E02-startup.md)。実機・他構成との比較は未実施。

## E03 DOM差分更新

R07参照。Marked/DOMPurify/Highlight.js/KaTeXの共通レンダラーで replaceChildren と morphdom 2.7.4 を比較。短文2節・長文100節・参照変更30節、2回ウォームアップ後各10回、順序交互。P95はnearest-rank（最大値）。同期DOM更新時間のみで、描画全体・レイアウト・ペイントを含まない。

| 環境 | 条件 | DOM更新中央値 (ms) 現行→候補 | P95 (ms) 現行→候補 | DOM変更数中央値 現行→候補 | 生成時間中央値 (ms) |
| --- | --- | --- | --- | --- | --- |
| PC | 短文 | 0.2→0.1 | 0.2→0.1 | 52→1 | 1.4 |
| PC | 長文 | 3.9→1.8 | 11.7→7.5 | 2404→1 | 32.25 |
| PC | 参照変更 | 1.25→0.75 | 2.7→1.0 | 724→30 | 9.55 |
| Pixel 7 emulation | 短文 | 0.2→0.1 | 0.3→0.2 | 52→1 | 1.55 |
| Pixel 7 emulation | 長文 | 4.25→2.0 | 12.9→2.6 | 2404→1 | 32.15 |
| Pixel 7 emulation | 参照変更 | 1.3→0.75 | 1.9→1.6 | 724→30 | 9.9 |

全条件で出力一致。追加検証でノード/選択/スクロール保持、サニタイズ、Mermaid生成も成功。[CI 49671010917](https://github.com/kmmz532/low-latte/actions/runs/49671010917)、[49671400379](https://github.com/kmmz532/low-latte/actions/runs/49671400379)（8テスト成功）。製品転換のためmorphdomは本番未採用。CDN導入費用・エンドツーエンド性能は未評価。Lezerは参照リンク検証の制約で保留。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E03-preview.md)。

## E04 識別子

R05/R06参照。曖昧なrevision/current/content等を記述的な名前に変更、行数維持。[CI 49671400379](https://github.com/kmmz532/low-latte/actions/runs/49671400379)成功。人による理解度・時間の比較は未実施。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E04-code-quality.md)。

## E11 オフライン編集・数式・必要時描画

2026-12-16 / 基準: 180ef9a3665054010d2f28dc12e0f2bac061bb5d。復帰時CIは成功（49678015800）。公式資料: [Service Worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)、[Cache.addAll](https://developer.mozilla.org/en-US/docs/Web/API/Cache/addAll)、[KaTeX](https://katex.org/docs/autorender)、[Mermaid](https://mermaid.js.org/config/usage)。

仮説: モバイルで非表示のプレビューを再生成しなければ不要な処理を減らせる。固定資産を利用者の明示操作で保存すれば初回通信量への影響を抑えつつオフライン編集を可能にできる。標準APIと既存KaTeXを使用し、新規実行時ライブラリは追加しない。受入条件は、表示時に最新本文、math/latexフェンスの描画、失敗時の原文と通知、HTML/Markdown出力、サニタイズ、オフライン再読込と編集。追加テストは tests/features.spec.cjs。SW準備に失敗した場合はキャッシュを破棄し通知する。任意依存と外部画像のオフライン利用は保証しない。

CI 49678571562は14件すべて成功、Pages 49678568602も成功。オフライン再読込・編集・数式、HTML/Markdown出力、サニタイズ、任意依存障害、モバイル遅延描画を自動検証した。実機インストール・キャッシュ容量・入力応答は未測定。E03再比較では出力一致、ノード・選択・スクロール保持を確認。長文のDOM更新中央値（PC 4.65→2.30ms、Pixel 7エミュレーション 5.10→2.65ms）に対し、生成時間中央値は双方35.3ms。モバイル長文P95は10.4→13.1msで悪化し、本番採用は保留。起動時間中央値はPC 194.8ms、Pixel 7エミュレーション 182.3ms、各5試行・失敗0、29リクエスト。本文転送量中央値はPC 432243B、モバイル432264B（独立CI間の環境差に注意）。

### 更新・入力支援の追加検証

基準 2ae8e286b52c7a2e40f516cd74173f2024953dd5。Service Workerの標準ライフサイクルを維持し、更新確認と待機中の案内、HTMLとアプリの版の照合を追加した。編集タブを強制再読込せず、旧キャッシュと自動保存を保護する。数式ツールバーと描画エラーからの復旧、更新確認後のオフライン利用をテストする。新Worker待機→複数タブ終了→更新の実ブラウザ比較、キャッシュ容量、実機インストールは未検証。追加実装のCIは結果待ち。

## モバイル編集領域の改善

2026-12-16 / Androidの利用者提供画面で、15ボタンが3段に折り返し最終行に1ボタンだけ残る問題を確認。EasyMDEの編集機能とBootstrapの既存Dropdownを再利用し、スマホは主要5操作＋追加メニューの1段、44px操作領域を維持する。PCは従来の全ツールを維持。タブの外観、行間・余白、ファイル名と既存自動保存表示、Markdown保存への直接アクセスも調整。幅320〜768pxの1段・高さ56px以下・操作領域、追加メニューから数式入力、保存状態とダウンロードを自動検証する。変更後のCI・実機キーボード表示時の評価は未確認。
