# 引き継ぎ

2026-12-22 / Database Studio

## 現在地

- 旧RasterRelayは `rasterrelay-2026-12-21` に退避済み。元のmain SHAと一致を確認済み。
- `main` はDatabase Studio。ブラウザ内SQLite (sql.js)、IndexedDB永続化、複数DB、SQL実行、テーブル閲覧、SQLiteファイルimport/export、CSV/JSON取込、結果export、SQL履歴、選択範囲実行を実装。
- PR #1はsquash merge済み。merge commit: `354be7be2336c40d1d8da7b1e01c5081fa6dbd47`。今後の通常開発はmainへ直接コミットする。
- SQL実行とSQLite操作はmodule Worker内。SQLite adapterが結果を共通形式 `columns: [{name, type?}], rows: [][]` に正規化する。UIはsql.js固有の `values` を参照しない。
- DBレコードはengine/version/storage metadataを持つ。本体エンジンはSQLite、PostgreSQL、MariaDB。旧レコードでengineIdがない場合はSQLiteとして扱う。
- SQL停止はSQLiteのみ対応。Worker terminate + 実行前SQLite snapshot復元。PGliteとlite4mariadbは安全な中断手段を確認できていないため停止操作を無効化。
- SQLiteファイルのヘッダーを検証し、不正ファイルで現在のDBを置き換えない。importエラーは画面内に表示する。
- UIはネイティブHTML/CSSとMaterial Design 3の色・形状・タイポグラフィトークンで構成。UIアイコンはFont Awesome Free 7.3.1 Solid Web Fontsを使用し、CSSとフォントはバージョン固定のjsDelivr URLから読み込んでService Workerでキャッシュ。自作インラインSVGアイコンは使用しない。外部UIコンポーネントライブラリは未採用。幅900px以下はToolbar / Editor Area / Action Area、幅901px以上はNavigation Bar / Sidebar / Main Panel。DB一覧はコンパクト幅ではネイティブdialogのドロワー、広い画面ではサイドバー。デスクトップのペイン幅・折りたたみ状態は `database-studio:workbench-layout:v1` に保存し、SQL/DB状態とは分離。設計詳細は `docs/ui-layout.md`。
- PWA対応。manifest、192/512px icon、standalone display、Service Worker app shell/runtime cache、オフライン起動、更新通知、インストールボタン（対応ブラウザのみ）。SQLite/PGlite/MariaDBデータはIndexedDBに保持する。MariaDBのWASM資産取得後はService Workerのruntime cacheを利用する。MariaDB用にcontrolled navigationへCOOP/COEP: credentiallessを付与し、Cross-Origin Isolationを有効化する。
- PGlite 0.6.3をメインWorkerへ統合。PostgreSQLはIndexedDB VFSで永続化し、SQL実行、publicスキーマのテーブル一覧・プレビュー、CSV/JSON取込、tar.gzバックアップ出力と復元、同一DBの複数タブ排他に対応。安全なSQLキャンセルは未対応。隔離プロトタイプは回帰検証用に残す。
- lite4mariadb 0.1.2（MariaDB 13.1 / InnoDB）をメインWorkerへ統合。MariaDBはIDBFS/IndexedDBで永続化し、SQL実行、テーブル一覧・プレビュー、CSV/JSON取込、`.mariadb.tar.gz`バックアップ出力と復元、Web Locks排他に対応。pthread buildのためCOOP/COEPによるCross-Origin IsolationとSharedArrayBufferが必要。GitHub PagesではService Workerがcontrolled navigationへCOOP/COEP: credentiallessを付与する。pthread用JS workerは同一オリジンの仮想URLをService WorkerでCDN資産へ中継し、CSPでもクロスオリジンWorkerを禁止する。WASMは約17MB、ライセンスはGPL-2.0-only。
- `docs/research/pglite-prototype.md` と `docs/research/database-wasm.md` に実装上の制約とOPFSの選択肢を記録。MariaDBの制約と運用条件は `docs/research/mariadb-wasm.md` に記録。
- Browser CIは `tests/database-studio.spec.cjs`、`tests/pglite.spec.cjs`、`tests/mariadb.spec.cjs` を実行する。旧RasterRelayのテストは現行製品のCI対象から除外。
- SQLite公式WASM + OPFS、DuckDB-Wasmは未完了。エンジン選択UIにはSQLite/PostgreSQL/MariaDBを表示する。MariaDBはCross-Origin Isolationが有効なブラウザでのみ選択可能。

- WorkerスクリプトにはService WorkerがCOEP: credentiallessを付与する。Worker/エンジン依存資産の読み込み失敗はインフラ障害として扱い、DBレコードを破損扱いにしない。以前誤って付与された既知のWorker起動エラーは解除して元データを再オープンする。

## UI実装方針

- Beer CSSの評価試作は取り消し、本体・テスト・引き継ぎから削除。UIライブラリは採用していない。
- 現状はネイティブHTML、CSSカスタムプロパティ、標準dialog、CSS Gridを優先。React移行や包括的なCSSフレームワーク導入は行わない。
- UIライブラリは標準APIで不足する具体的な責務が見つかった場合のみ、複数候補を比較して導入を判断する。

## 次

1. MariaDB pthread Workerの同一オリジン配信修正後、GitHub ActionsのMariaDB作成・SQL・永続化・バックアップ復元テストを確認する。
2. Android Chromeで幅393px前後とタブレット幅768px前後を実機確認する。ハンバーガー、アプリ名、ドロワーの閉じるボタン、戻る操作、背景タップを確認する。
3. PWAのオフライン起動・更新通知を実機確認する。
4. PostgreSQLのCI結果と実機動作（Chromium / Firefox / Safari、Web Locks、バックアップ復元、削除、容量エラー）を確認。続いてSQLite公式WASM + OPFSとDuckDB-Wasmを評価。

## 開発ルール

- 通常の作業は `main` に直接コミットする。
- ブランチは別プロダクトを `main` から退避するときだけ作る。
- 通常の機能追加でPull Requestを作らない。既存PRがある場合は確認してマージする。
- UIはSimple is best。Androidアプリ風のMaterial Design 3を基準に、AI-Slopな装飾・説明・重複表示を避ける。
