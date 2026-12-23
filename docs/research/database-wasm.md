# ブラウザ内データベースの技術調査

確認日: 2026-12-21。公式ドキュメントを優先した初期調査。実機性能・全機能互換性・ライセンスの詳細監査は未実施。

## エンジン候補

| エンジン | ブラウザ内実行 | 永続化 | 用途・判断 |
| --- | --- | --- | --- |
| SQLite WASM / sql.js | 可能 | メモリ上のDBをエクスポートしIndexedDBへ保存 | SQLiteファイルを扱う軽量MVPとして採用。保存時にDB全体をシリアライズする。 |
| SQLite公式WASM | 可能 | Worker + OPFS VFS | 本命の改善候補。OPFSはWorker限定。配信ヘッダーCOOP/COEP等の要件、ブラウザ差、公開基盤の制約を確認する。 |
| PostgreSQL / PGlite | 可能 | IndexedDB VFS / OPFS AHP | PostgreSQLそのものをWASMで実行。IndexedDB FSは起動時にファイル群をメモリへ読み込み、クエリ後に変更ファイルをflushする。OPFS AHPはWorker必須でSafari非対応。次の実装候補。 |
| DuckDB-Wasm | 可能 | OPFS等の構成を評価 | Arrowを結果形式に使い、CSV・Parquetを直接扱う分析DB。Workerベース。通常のOLTPデータベースとは役割を分ける。WASMメモリやブラウザ上限に注意。 |
| MariaDB / lite4mariadb | 実験的・本体統合済み | IndexedDB IDBFS | MariaDB 13.1 / InnoDBをWASMで実行。約17MB、SharedArrayBufferとCross-Origin Isolationが必要。MySQL互換だがMySQL Serverそのものではなく、GPL-2.0-only。Android Chrome・永続化・バックアップの実機検証を継続。 |
| MySQL / TiDB-Wasm | 実験的な選択肢あり | 実装依存 | TiDB-WasmはMySQL互換SQLを実験できる過去プロジェクト。ただしWASM本体が約70MB（圧縮約13MB）、モバイルブラウザ制約等が報告されている。実際のMySQL Serverそのものと同一視しない。初期MVPには採用しない。 |

## 重要な一次資料

- [SQLite WASM公式README](https://github.com/sqlite/sqlite-wasm): npmパッケージ、WorkerでのOPFS利用、COOP/COEPヘッダー。
- [SQLite WASM永続化資料](https://sqlite.org/wasm/doc/trunk/persistence.md): OPFSはWorker内のみ。標準OPFS VFSはCOOP/COEPを必要とし、Safari 17未満で問題がある。SAH Poolはヘッダー不要で高速だが、同一DBの同時接続・複数タブには制約がある。
- [sql.js公式](https://sql.js.org/): SQLiteをWASMで実行。基本形はメモリ内DBで、ファイルのimport/exportを行う。
- [PGlite公式概要](https://pglite.dev/docs/about): PostgreSQLをWASMとしてブラウザ内で実行。gzipで3MB未満と案内。
- [PGlite Worker](https://pglite.dev/docs/multi-tab-worker): Worker内でPGliteを実行し、Worker APIをクライアントへ公開できる。
- [PGliteファイルシステム](https://pglite.dev/docs/filesystems): IndexedDB FSはDBファイル群をメモリへ読み込み、クエリ後に変更ファイルをflushする。OPFS AHPはWorker限定でSafari非対応。
- [DuckDB-Wasm公式概要](https://duckdb.org/docs/stable/clients/wasm/overview): Arrowを介した結果交換、CSV/Parquetの読込、WorkerとWASMメモリ制約。
- [DuckDB-Wasm公式初期化](https://duckdb.org/docs/current/clients/wasm/instantiation): Worker/WASM資産の配信方法、OPFS永続化、CHECKPOINTによるflush、ファイルハンドルの排他制約。
- [DuckDB公式OPFS解説](https://duckdb.org/2026/09/18/opfs-wasm): OPFS上のDBファイル・Parquetファイルをブラウザ内で保持する設計例。
- [SQLite公式OPFS永続化](https://sqlite.org/wasm/doc/trunk/persistence.md): Worker限定のOPFS VFSと、性能・並行性・ヘッダー要件のトレードオフ。
- [DuckDB-Wasm論文](https://duckdb.org/pdf/VLDB2022-kohn-duckdb-wasm.pdf): Web向け分析DBとしてWorkerでの非同期クエリ等を説明。
- [Google web.dev: WordPress PlaygroundとWASM](https://web.dev/articles/wordpress-playground): ブラウザで動作するMySQL WASMがないため、WordPress PlaygroundがSQLiteを利用し、MySQLクエリを変換する経緯を説明。
- [TiDB-Wasm紹介](https://idiks.com/blog/tidb-in-the-browser-running-a-golang-database-on-webassembly/): MySQL互換の実験候補だが、サイズ・メモリ・モバイル互換の制約が大きい。

## 判断

1. 最初からエンジン選択UIだけ作り、実装されていないDBを選択できるようにはしない。
2. SQLite処理はWeb Workerへ分離。同期SQLの停止はWorkerをterminateし、実行前スナップショットを復元する。
3. SQLite公式WASMとDuckDB-WasmはいずれもWorker + OPFSの選択肢がある。ただしSQLiteはVFSごとに性能・並行性の差があり、DuckDBはCHECKPOINTが永続化の区切りとなる。ブラウザ対応と複数タブ制御を実測して判断する。
4. MVPはSQLite。既存のSQLiteファイルを開けること、エクスポートできることを優先。
5. PGliteは本体統合済み。PostgreSQL方言・IndexedDB永続化・バックアップ復元をCIと実機で検証する。
6. DuckDB-Wasmは分析ワークスペースとして追加する場合に検討。
7. MySQL互換の候補としてlite4mariadbを本体へ統合した。実際のMariaDB/InnoDBとMySQL互換SQLの範囲を区別し、MySQL Serverそのものが必要な場合は別途評価する。TiDB-Wasmは代替候補として保留する。
8. いずれも初期化時間、WASM転送量、メモリ、DBサイズ別の保存・再読込時間、モバイル動作を測定してから採否を決める。

## 2026-12-21 追加調査

- PGliteのIndexedDB FSは「差分ページだけを保存する」仕組みではない。PostgreSQLのファイル単位で扱い、起動時にファイル群をメモリへ読み込み、クエリ後に変更されたファイルをflushする。小さなクエリでもflush時間が発生し得る。
- PGlite OPFS AHPはWorker内でのみ利用できる。Safariは同期アクセスハンドル数の上限により非対応と明記されているため、初期設定にしない。
- DuckDB-WasmはOPFSのDBファイルを開き、クエリ後にCHECKPOINTを実行して永続化できる。OPFSファイルをSQLから扱う場合、登録/解放とファイルハンドルの排他に注意する。
- DuckDB-WasmはArrowを結果プロトコルにする。現行UIの単純な行配列へ変換する場合、大きな結果の全件materializeでメモリを使い切らないよう、limit・streaming・ページングを検討する。
- SQLite公式WASMのOPFSはWorker限定。複数タブの同時利用が必要か、単一タブの性能を優先するかでVFS選択が変わる。
- 現時点でOPFSの本採用は保留。GitHub Pages等の実際の配信ヘッダー、Safari/Firefox/Chromium、複数タブ、ブラウザ再起動後の復元を実機検証してから判断する。

## SQLite公式WASM / OPFSの追加検討

- SQLite公式WASMの通常の `opfs` VFSはWorker限定で、SharedArrayBufferを使うためCOOP: same-origin / COEP: require-corp が必要。Safari 17未満は通常OPFS VFSに非互換の注意がある。
- `opfs-sahpool` はCOOP/COEP不要で高い性能が期待でき、Safariを含む主要ブラウザで利用できる設計。ただし同じDBを複数タブ/Workerから同時に開けない。GitHub Pagesのように任意のCOOP/COEPヘッダーを設定できない静的ホストでは第一候補になり得るが、複数タブの利用体験は別途設計が必要。
- `installOpfsSAHPoolVfs()` は初期化失敗時にストレージを掃除する既定動作がある。SQLite 3.54以降は `preserveOnInitFailure: true` が用意されているため、既存DBを保護する目的で明示する。これは試作でも必須の安全策とする。
- SAH Poolの容量はDBファイル数・journal/temp file数に依存し、既定値は1〜2DB程度の用途。複数DBを同時に開く設計では容量計画が必要。
- 標準OPFS VFSは複数タブを扱える余地がある一方、ファイルロック競合をアプリ側で処理し、SQLITE_BUSYを適切に扱う必要がある。
- SQLite公式WASMにはES module初期化APIと専用Worker1/Promiser APIがある。現在のsql.js Workerへ単純に置き換えるのではなく、専用のOPFS Worker試作でDB作成・再読込・複数タブロック・異常初期化を検証する。


## 2026-12-21 公式資料の再確認

### SQLite公式WASM / OPFS VFSの選択

SQLite公式WASMの現行資料では、OPFSの選択は「性能優先か、複数タブの同時アクセス優先か」で分ける。

- `opfs`: Worker内でのみ利用可能。SharedArrayBufferを使うためCOOP: same-origin / COEP: require-corpが必要。Safari 17未満にはsub-workerのストレージ実装上の非互換がある。
- `opfs-wl`: `opfs` と同様のVFSで、ロックにWeb Locksを使う。2025年以降に広く利用可能になった `Atomics.waitAsync()` が必要なため、`opfs` よりブラウザ要件が新しい。
- `opfs-sahpool`: COOP/COEP不要で、バッチ処理時の性能が高い。一方、同じDBへの複数タブ/Workerからの同時接続を標準ではサポートしない。複数タブでの共有にはアプリ側の協調が必要。
- SAH Poolの既定容量は6ファイル。DB本体だけでなくjournal/temp fileも使うため、複数DBを保持する場合は容量を計画する。既存DBを初期化失敗で消さないため、SQLite 3.54以降の `preserveOnInitFailure: true` を指定する。

静的ホストでCOOP/COEPを自由に設定できない可能性があるため、第一候補はSAH Pool。ただしMetaRoom等の他プロダクトと同じoriginで使う場合はVFS directoryを固有にし、アプリ間の名前空間を分ける。複数タブの扱いは「同一DBを複数タブで開く」か「一つのタブだけが所有する」かを決めてから実装する。

### PGliteの実装前検証

- PGlite 0.6.3を固定した隔離プロトタイプを `experiments/pglite/` に追加。
- Worker内でPGliteを起動し、`idb://` でIndexedDB永続化する。
- `exec()` は複数SQL文を実行し、文ごとにrows / fields / affectedRows / commandを返す。SQLiteと同じ結果形へ正規化できる。
- `dumpDataDir('gzip')` はPostgreSQLのデータディレクトリをtar.gzとして出力する。SQLiteファイルとは異なるため、拡張子・MIME・import/export経路を分ける。
- PGliteはsingle connection。複数タブで同じインスタンスを共有するなら公式Multi Tab Workerを利用するか、アプリで単一所有者を保証する。
- PGlite IndexedDB FSは起動時に全ファイルをメモリへ読み込み、クエリ後に変更ファイルをflushする。大きなDBでの起動時間・メモリ・flush時間を測定する。
- PGliteのWorkerを強制終了してSQLをキャンセルする設計は採用しない。現行SQLiteのsnapshot + terminate方式とは別のキャンセル仕様が必要。

### 追加した試験項目

- PGliteでPostgreSQLの複数SQL文を実行し、field metadata / affectedRows / commandを受け取れること。
- PGlite IndexedDB FSに保存したデータをページ再読み込み後に復元できること。
- SQLiteとPGliteの結果表示・エラー・export/importを同じUIで扱うため、Worker境界の結果形式を `columns: [{name, type?}], rows: [][]` に統一する。


### MariaDB / lite4mariadb
- lite4mariadb 0.1.2（MariaDB 13.1 / InnoDB）を本体Worker経由で統合。
- IDBFS-backed `idb://` directoryをIndexedDBへ同期し、Web LocksでDB単位に排他する。
- pthread buildのためSharedArrayBufferとCross-Origin Isolationが必要。GitHub PagesではService Workerがcontrolled navigationにCOOP same-origin / COEP credentiallessを付与する。初回はService Workerの有効化後にページを一度手動で再読み込みする。
- `.mariadb.tar.gz` はlite4mariadb固有のデータディレクトリ形式。通常のMariaDBサーバー用バックアップとは互換ではない。
- 約17MBのWASM資産、GPL-2.0-only、Android Chromeでのメモリと起動時間を評価する。
