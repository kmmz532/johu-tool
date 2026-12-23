# 画像一括加工の市場探索（2026-12-16）

目的: 収益化可能性のあるWebアプリの題材を選ぶ。今回は収益化を実施しない。

一般Web検索: image compression resize target KB bulk resize pricing; TinyPNG Web pricing; Shopify product media requirements; 画像 一括 リサイズ 圧縮 有料 ツール 料金 日本; PDF merge split pricing; free online invoice generator pricing。検索件数・検索量・販売数・売上は未取得。競合の公式料金・販売ページ・公式用途制約を優先した探索であり、統計調査ではない。

| 根拠 | 確認内容 |
| --- | --- |
| https://tinypng.com/pricing/web | Freeは20枚/回・5 MB/枚、Proは年払い換算月3.25 USD、Ultraは12.42 USD。大量処理に有料プラン。 |
| https://booth.pm/ja/items/8941411 | 画像の一括加工を980円の買い切りで販売。実売数は不明。 |
| https://pixbird.jp/pricing/ | 一括処理を有料・買い切りプランで提供。 |
| https://help.shopify.com/en/manual/products/product-media/product-media-types | 商品画像の容量・寸法に上限があり、掲載前加工の用途が存在。 |
| https://nayuta-inc.jp/tools/image-batch | 無料の一括加工競合も存在。 |

PDF編集・請求書作成にも有料競合があるが、画像加工は反復利用、端末内処理、容量上限、比較的低い運用費の組合せで選択。市場占有率や売上を保証しない。対象はEC・ブログ・クリエイター・容量制限付き提出。差別化仮説は指定容量と一括作業。実売、利用者への聞き取り、SEO検索量は未確認。

## 技術判断

ブラウザ標準Canvas/createImageBitmap/toBlobでデコード・再エンコードを委譲。https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob と https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap を参照先とする。browser-image-compression 2.0.2は容量目標を満たさない報告（https://github.com/Donaldcwl/browser-image-compression/issues/176 等）と古いリリースを考慮し、採用保留。形式・上限・出力サイズ検査・縮小許可を明示制御する。フレームワークは状態が小規模なため未導入。性能優位は未計測。

ZIP: fflate 0.8.2 / MIT / https://github.com/101arrowz/fflate / npm版のpackage.jsonとブラウザESMパス https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js を確認先とした。画像は圧縮済みなのでzipSync level 0。ZIP展開機能なし。脆弱性の網羅監査・実環境動作は未確認。ライブラリを必要時取得し、失敗時は通知する。

評価: 機能・スマホ幅・不正入力・目標容量・ZIP保存をブラウザテスト。実機・性能・ユーザー評価は別途必要。

## 再調査: 形式・操作フロー・プレビュー

2026-12-16。一般Web検索、日付フィルタなし。検索語: batch image converter UI preview compare resize XnConvert iLoveIMG Squoosh CloudConvert HEIC AVIF TIFF; batch image rename resize image converter user requests reddit HEIC image batch converter; MDN image file type format guide AVIF BMP GIF ICO HEIC browser createImageBitmap; magick-wasm npm package imagemagick browser supported formats read write example wasm initialization。公式ページ本文を優先し、検索結果・競合の自己申告と市場統計を区別する。件数・実売・利用者への聞き取り未取得。

| 公式資料 | 観察 | 製品への適用候補 |
| --- | --- | --- |
| [Squoosh](https://squoosh.app/) | ファイルのドロップ・貼付け、ローカル加工、差異の確認と保存を案内 | クリップボード入力、必要時の前後比較 |
| [iLoveIMG](https://www.iloveimg.com/resize-image) | 一括リサイズ、px/割合、縦横比保持・拡大防止、画像別の結果寸法 | 設定のグループ化、寸法結果、固定寸法モードの検討 |
| [XnConvert](https://www.xnview.com/en/xnconvert/) | 多数の入力形式と加工機能、プリセット再利用 | 回転、リネーム、再利用可能な設定、段階的開示 |
| [CloudConvert](https://cloudconvert.com/image-converter) / [料金](https://cloudconvert.com/pricing) | HEIC、AVIF、JXL、TIFF、PSD等の変換入口と、解像度・品質・容量設定。変換クレジット制 | 形式を広げる根拠、入力と出力の対応を区別 |
| [MDN画像形式ガイド](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) / [toBlob](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) | BMP/GIF/ICO/AVIFなどの表示対応とエンコード対応は異なる。非対応エンコードはPNGになる場合がある | 実際のデコード・出力MIMEの検査、未対応の明示 |

競合提供機能は需要の手掛かりであり、実売・検索量・支払意欲の証明ではない。コミュニティの検索結果は補助情報とし、利用者の意見と開発者の宣伝を区別する。比較用UIは公開説明・HTMLから確認した範囲で、全サービスの操作実験は未実施。

### 優先度とUIの仮説

- 高: 多形式入力、処理前後の比較、貼付け、容量指定、画像別ステータス。
- 中: 固定寸法（contain/cover/stretchを区別）、回転、連番・接頭辞、設定保存。主設定を増やしすぎず詳細設定へ集約する。
- 要技術検証: HEIC/HEIF、TIFF、JPEG XL、PSD、AVIF等への出力。入力・出力を別々に試験する。アニメーション・多ページの保持は別要件とする。
- プレビュー: 一覧は名前・サイズ・結果サムネイル、詳細は選択した1画像の原本と結果をオンデマンド表示。全画像のフル解像度デコードを常時行わない。結果がない時は元画像のみ、設定変更後の古い結果は表示しない。

[UI設計資料](../ui-design.md)のU01〜U04を参照。PCは作業領域・設定を並置し、小画面では入力→設定→実行→結果の流れを維持する。比較の価値とサムネイルのコストを、タスク時間・誤操作・メモリで評価する。

### 形式拡張の技術候補

標準APIを基本にBMP/GIF/ICO/AVIF/APNGを入力候補にする。ブラウザ依存で読み込めない場合は失敗を表示する。SVGは外部参照や信頼境界、RAWはサイズ・デコード負荷を別途評価する。

[magick-wasm](https://github.com/dlemstra/magick-wasm) / [npm](https://www.npmjs.com/package/@imagemagick/magick-wasm) は多形式のWASM候補。公開概要を確認したが、固定版の対応コーデック、API、ライセンス、配布サイズ、脆弱性、Worker・メモリ制限・CSP適合を未確認のため未採用。HEIC/AVIF/JXLなどの個別コーデック候補とも比較し、ネイティブ処理と異なる経路を明示してから導入する。

名称候補: RasterRelay（Raster + Relay）。名称の識別しやすさを優先する。商標・ドメインの包括調査は未実施。

### 追加コーデック比較

公式API・npm資料を確認。UTIF 3.1.0の[package.json](https://cdn.jsdelivr.net/npm/utif@3.1.0/package.json) はMIT、pako依存。TIFFのdecode/decodeImage/toRGBA8/encodeImageを使用。gifencの[API](https://www.npmjs.com/package/gifenc) は量子化・パレット・GIF書込を提供し、1.0.3を固定候補として実装。両者のjsDelivr +esm実配布・実行はCIで確認する（Web取得では確認できなかった）。HEICは[heic-to](https://hoppergee.github.io/heic-to/) 1.6.7のCSP専用APIを確認したが、LGPL・libheif、バンドルサイズ・配布経路・メモリを要検証のため保留。[jSquash](https://github.com/jamsinclair/jSquash) はAVIF等のWASM候補。全形式の対応を保証するものではない。依存の脆弱性網羅監査は未実施。

### 入出力の対称化

2026-12-16: fast-bmp 4.0.1（MIT、[公式API](https://image-js.github.io/fast-bmp/index.html)、[CDN版](https://www.jsdelivr.com/package/npm/fast-bmp)）でBMP出力を委譲。AVIFは[jSquash](https://github.com/jamsinclair/jSquash)の2.1.1を選択、公開利用例 https://github.com/simonw/tools/blob/main/social-media-cropper.html でjsDelivr ESM、init、quality指定の経路を確認。専用Workerと中止処理を使用。ICOとAPNGは新規圧縮コーデックを自作せずCanvas PNGをコンテナ化する。ICOは22バイトの単一アイコンヘッダー、APNGは[W3C PNG第3版](https://www.w3.org/TR/png/)の単一フレームを許す規定に基づきacTLとfcTLを追加。UPNGの単一フレーム通常PNG化を避けるため制御チャンクのみ生成する。追加依存・画素圧縮・パーサーを増やすより単純なため採用。入力GIF/APNGの全フレーム保持は別機能。最新CI・全ブラウザ互換性、ライセンス/脆弱性の包括監査は未確認。
