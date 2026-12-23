# 検索意図に対応する機能ページ

目的は検索流入そのものではなく、利用者が目的の操作を最短で完了できるようにすること。Google Search Central の公式資料を根拠とする（2026-12-16確認）。

- [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies): 検索順位操作のための大量ページ生成や誘導専用ページを避ける。クローラーと利用者に異なる機能・内容を配信しない。
- [People-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): 検索を経由せずアクセスした利用者にも価値があるページを作る。
- [Developer SEO guide](https://developers.google.com/search/docs/fundamentals/get-started-developers): 到達可能なHTMLリンク、適切なタイトル、サイトマップ。
- [Canonicalization](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): 正規URLはHTMLで指定し、サイトマップや内部リンクと矛盾させない。
- [Sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): 公開・索引希望の正規URLを記載する。送信は登録や順位の保証ではない。

## 実装原則

機能の異なる操作入口を共有可能なURLにする。静的なページタイトル・見出し・必要な初期設定を持ち、その場で作業を完了できる。共通機能は同じ実装に委譲する。全組合せを機械的に索引対象へ追加するのではなく、具体的用途・実動作・保守可能性を確認する。説明は必要な範囲で表示し、長いSEO目的の文章を作らない。ユーザー向けナビゲーションからも到達できること。検索流入、タスク完了、エラーを必要最小限の情報で評価し、個人データや処理対象ファイルを計測に送信しない。

サイトマップはSearch Consoleで登録できるが、所有権確認・送信は実際の管理者が行う。索引・順位・利用件数は実測する。ページ生成と索引を同一視しない。

## 共通公開メタデータ

title/description/canonicalからOGP・Xカードを同期し、サイトマップ・パンくず構造化データと一致させる。OGPには絶対URLと画像寸法を指定する。faviconはSVGと48px PNG、PWAは192/512px PNG・maskable安全領域・適切なscope。Googleのfaviconはホスト単位であり、サブディレクトリ独自の検索結果アイコンは保証されない。架空の評価は構造化データに書かない。参考: https://developers.google.com/search/docs/appearance/favicon-in-search ・ https://developers.google.com/search/docs/appearance/structured-data/breadcrumb ・ https://web.dev/learn/pwa/web-app-manifest
