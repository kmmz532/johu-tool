# Database Studio

## 目的

ブラウザ内でデータベースを作成・操作するローカルファーストの開発ツール。SQLを直接書く利用者と、GUIでテーブルやデータを確認したい利用者の両方を対象にする。通常の操作でデータを外部サーバーへ送信しない。アカウント・広告・課金は導入しない。

## MVP

| 要件 | 受入条件 |
| --- | --- |
| SQL実行 | SQLite、PostgreSQL、MariaDBの各WASMエンジンで、それぞれのSQL方言によるDDL・DML・SELECT・複数ステートメントを実行できる。 |
| DB管理 | 複数のDBを作成・切替・削除できる。 |
| 永続化 | SQLiteスナップショット、PGlite IndexedDB VFS、MariaDB IDBFSを使い、各エンジンのデータを再読み込み後も保持する。 |
| テーブル一覧 | 選択中のエンジンでユーザーテーブルを一覧表示する。 |
| データ閲覧 | 選択テーブルの列・レコード・NULL・BLOBを表示する。大量データは先頭200件に制限する。 |
| ファイル | SQLiteファイル、PGlite専用tar.gz、MariaDB専用.mariadb.tar.gzをそれぞれ開いてエクスポートできる。 |
| SQL履歴 | DBごとに直近30件の成功したSQLをブラウザ内に保存し、エディターへ復元できる。 |
| 選択範囲実行 | SQLエディターで選択した部分だけを実行できる。未選択時はエディター全体を実行する。 |
| 結果エクスポート | 最後のSQL実行結果をCSVまたはJSONとしてダウンロードできる。 |
| データ取込 | CSVヘッダー行またはJSONオブジェクト配列から、選択中のエンジンに新しいテーブルを作成して取り込める。 |
| 操作性 | PC・スマートフォンで横はみ出しがなく、主要操作44px以上、キーボードでSQL実行できる。 |
| プライバシー | SQL・DBファイルを外部送信しない。固定バージョンのSQLite/PostgreSQL/MariaDB WASM配布資産取得のみCDN通信を許可する。 |
| エラー | SQL構文・制約違反・ファイル読込・初期化エラーを画面に表示し、入力を保持する。 |

## アーキテクチャ

- UIはSQLite/PostgreSQL/MariaDBエンジンをWorker RPC経由で操作する。エンジン共通契約・永続化境界・結果正規化の詳細は [database-engine-boundary](decisions/database-engine-boundary.md) に定義。
- SQLiteはsql.js WASMを使い、SQLiteデータベースファイルとの互換性と軽い導入を優先する。PostgreSQLはPGlite、MariaDBはlite4mariadbを使い、各エンジンを実際のWASM実装で実行する。
- sql.jsはメモリ上で動作するため、永続化はIndexedDBへエクスポート済みSQLiteバイト列を保存する。これはDB全体のシリアライズであり、大規模DBには不向き。DBレコードにはengineId / engineVersion / storageKind / recordVersionを保持し、旧レコードはSQLiteとして移行する。メモリと容量の実測後にSQLite公式WASM + OPFSを比較する。
- 各エンジンの初期化・SQL実行・スキーマ/テーブル参照・CSV/JSON取込・DB exportは専用Web Worker RPCへ分離。UIスレッドでDOM更新とDBメタデータ連携を行う。
- SQL停止はSQLiteのみ対応。同期処理中のWorkerをterminateし、実行直前に取得したDBスナップショットを新しいWorkerへ復元する。PGliteとlite4mariadbは安全な中断手段が確認できていないため停止操作を無効化する。
- CSV / JSON取込は新規テーブル作成方式。CSVは1行目を列名、JSONはオブジェクト配列を想定し、列型は簡易推定する。高度な型指定や既存テーブルへのappendは未対応。
- SQL履歴はDBごとにブラウザlocalStorageへ直近30件を保存する。履歴はDBファイルには含まれず、ブラウザデータ消去で失われる。
- ブラウザ内のデータは同一オリジンのストレージに属し、ブラウザデータ消去・プライベートブラウズ・容量制限等で失われ得る。必要なDBファイルの定期エクスポートを推奨する。
- WASM配布元は固定バージョンに限定する。SQL文字列は利用者が自分のDBに対して実行する。将来共有・公開機能を加える場合は別途権限・隔離設計が必要。

## エンジン選択の方針

- UIとエンジン処理はWorker RPCを境界に分離し、将来は `create/open/exec/schema/table/export/import` の共通契約を定義する。各エンジンのSQL方言・永続化・結果型はアダプター内で扱い、共通機能が存在するように偽装しない。
- PostgreSQLはPGlite 0.6.3を利用し、ブラウザIndexedDB VFSをWorker内で実行する。SQLiteファイルとは別形式として管理し、PGlite専用gzipバックアップ（.tar.gz）を出力・復元する。単一接続のためWeb Locksで同一DBの複数タブ同時利用を拒否する。SQLキャンセルは提供しない。
- MariaDBはlite4mariadb 0.1.2（MariaDB 13.1 / InnoDB）を利用し、IDBFS/IndexedDBをWorker内で実行する。MariaDB専用gzipバックアップ（.mariadb.tar.gz）を出力・復元し、Web Locksで同一DBの複数タブ同時利用を拒否する。pthread buildのためSharedArrayBufferとCross-Origin Isolationが必要で、GitHub PagesではService WorkerがCOOP/COEP: credentiallessをcontrolled navigationへ付与する。SQLキャンセルは提供しない。WASM資産は約17MB、ライセンスはGPL-2.0-only。MariaDBはMySQL互換だが、すべてのMySQLバージョン・機能と同一ではない。
- DuckDB-Wasmは分析用エンジンとして追加し、CSV/Parquet読み込みや列指向結果を扱う。OLTP用途のSQLite/PostgreSQLと同列の用途表示にしない。
- エンジンごとに保存形式・import/export・型変換・中断動作が異なる。DB一覧にはエンジン識別子とバージョンを持たせ、異なるエンジン間でファイル互換を約束しない。
- UIはAndroidアプリ風のMaterial Design 3を基準にする。Simple is bestを優先し、装飾的な見出し・不要なアイコン・重複する状態表示・余計な説明文を避ける。補足は必要な場合だけツールチップとアクセシブルな説明へ移す。

エンジンを選べる構成では、製品名が似ていても実行モデルと互換性の範囲を明示する。SQLiteは単一ファイル型、PostgreSQLはPGliteによるPostgreSQL WASM、MariaDBはlite4mariadbによるMariaDB/InnoDB WASMとして扱う。MariaDBはMySQLと高い互換性があるが、MySQLそのものではない。DuckDB-Wasmは分析・Parquet/CSV用途の別エンジン候補とする。リモートMySQL/MariaDB接続はブラウザから直接DBへ接続する設計にせず、認証・認可を備えたバックエンド経由の別機能とする。

## 制約・対象外

- 現在の実装エンジンはSQLite（sql.js）、PostgreSQL（PGlite 0.6.3）、MariaDB（lite4mariadb 0.1.2）。各エンジンはWorker内で実行し、SQLiteスナップショット、PGlite IndexedDB VFS、MariaDB IDBFSで永続化する。PostgreSQLとMariaDBのバックアップ復元、同一DBの複数タブ排他を実装。PGliteとMariaDBの安全なSQLキャンセルは未対応。MySQLサーバーへのリモート接続、DuckDB-Wasm、共同編集、同期、ユーザー認証は未実装。
- データ編集GUI、スキーマ変更GUI、複数タブ競合、巨大DBの性能保証は未実装。
- SQLite/sql.jsのIndexedDB保存はSQL実行ごとにDB全体を書き出す。大容量DBでは遅くなり、メモリを消費する。PGliteはIndexedDB VFSが変更ファイルをflushするが、起動時にDBファイル群をメモリへ読み込む。MariaDBはIDBFSの同期時にデータをIndexedDBへflushする。約17MBのWASM資産、メモリ使用量、COOP/COEPのブラウザ互換性は要検証。
- SQLiteの拡張・仮想テーブル・カスタム関数など、sql.jsビルドに含まれない機能は使えない。
