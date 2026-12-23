# 画像変換の検索意図（2026-12-16）

目的: 利用者が検索から直接変換を始められる入口を設計する。収益化なし。

一般Web検索: png to ico converter png to ico cloudconvert convertio favicon image converter; site:developers.google.com/search/docs doorway abuse scaled content abuse useful pages search engine optimization; site:developers.google.com/search/docs crawlable links sitemap canonical static pages javascript SEO。日付フィルタなし。検索ボリューム・順位・流入は未測定。

公式資料: [CloudConvert PNG to ICO](https://cloudconvert.com/png-to-ico)、[Convertio PNG to ICO](https://convertio.co/png-ico/)、[ConvertICO](https://convertico.com/)。専用変換入口とfavicon/Windowsアイコンの用途を確認。複数サイズICOを提供する競合もあり、現行は単一サイズのみなので同等機能を謳わない。

Googleの[スパムポリシー](https://developers.google.com/search/docs/essentials/spam-policies)と[people-first](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)に照らし、検索順位のためだけの生成・誘導を避ける。共有可能な機能ページとし、タイトル、見出し、入力制限、出力設定、用途に応じた制約を持ち、その場で変換可能にする。共通実装と静的生成、正規URL、内部リンク、サイトマップを使用。一般化した知識は[検索意図に対応する機能ページ](../../knowledge/seo.md)。

初期候補10件はPNG/ICO双方向、WebP→PNG/JPG、PNG/JPG双方向、PNG/JPG→WebP、AVIF/TIFF→JPG。これは互換性・アイコン制作・Web掲載等の用途からの仮説で、検索量の順位ではない。入力対応9形式の全72組合せを無条件で索引対象にしない。評価は実変換・設定・到達可能性、公開後の索引状況・検索語・タスク完了。Search Console登録・利用者評価は未実施。

## 全組への拡張

利用者が任意の対応形式の組合せに直接アクセスできるよう、異なる9形式の全72組へ拡張。各入口はその場で変換でき、形式固有の説明・設定を持つ。入力形式別の一覧とパンくずを提供する。全組の生成と初期値は自動テスト、実変換はコーデック別テストと代表組で確認する。72組すべての実変換・インデックス状況は未確認。検索順位を保証しない。
