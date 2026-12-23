# Data Studio — E05〜E08（2026-12-16）

## E05 初期実装

R10を参考にPapa Parse、Grid.js、Vega-Lite等へ解析・集計・描画・表操作を委譲。PC・スマホ2件成功（[CI 49672421073](https://github.com/kmmz532/low-latte/actions/runs/49672421073)）。性能・実機未評価。

## E06 グラフ優先UI

Android画面でグラフが初期表示外にあった。R11/R12・R04に基づく仮説として、グラフを先に、スマホ設定を2列に、PCは右側に配置。Bootstrapのグリッド・自動更新・状態表示・Grid.js日本語化を活用。320〜430px横はみ出し、44px操作領域、自動更新、初期表示のテスト成功（[CI 49672879866](https://github.com/kmmz532/low-latte/actions/runs/49672879866)）。人による操作時間・満足度や大規模描画の評価なし。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E06-data-studio-ui.md)。

## E07 コンテキストヘルプ

R13参照。Bootstrap Dropdown/Popper・Font Awesomeで3箇所の補足説明をヘルプ化（アプリJS追加なし）。タップ・クリック・Enter・Escape・外側クリック、aria-expanded・表示範囲を検証する。ホバー方式は未追加。後続のCIでスマホタイムアウト（[49673476834](https://github.com/kmmz532/low-latte/actions/runs/49673476834)、[49673989676](https://github.com/kmmz532/low-latte/actions/runs/49673989676)）。人による発見率・読み上げ評価未実施。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E07-context-help.md)。

## E08 起動・状態管理

### 観察・原因候補

Android Chromeの提供画像では読み込み中のまま軸の選択肢が空で、空白の可視化領域が画面の多くを占める。現行コードの #chart は未描画でも270pxの最小高さを持つ。初期化例外ではエラー欄のみ変更し、グラフの状態は更新されない。モジュール取得失敗もアプリ側のcatchでは捕捉できない。画像のサンプルボタンの外観は現行HTMLと異なるため、公開版・キャッシュ差の可能性もある。実機のコンソールログがないため読み込み停止の根本原因は未確定。

### 設計

- E06（概要優先）・E07（コンテキストヘルプ）・R04（タップ領域）の方針を維持。
- 既存Bootstrapのスピナー、無効状態、余白ユーティリティを使用。未描画領域に固定の最小高さを設けない。
- ライブラリ名を含む明示的な起動エラー、モジュール読込失敗の表示、aria-busyの終了。代替CDNやフォールバックは追加しない。
- データ未準備の設定は無効化し、数値列が存在しない場合はヒストグラムを選択不可にする。同一ファイルの再選択を可能にする。
- CSSとアプリモジュールのURLのバージョンを更新。キャッシュが原因と断定するものではない。

### 受入基準

320〜430 CSS pxおよびPCで、起動成功時にサンプルグラフ・設定・表が表示され、44px以上のタップ対象、横はみ出しなし、ヘルプ・ファイル読込・画像出力・グラフ変更が維持されること。依存スクリプトまたはアプリモジュールの取得失敗時はエラーを表示し、aria-busyがfalseとなり、空のチャート領域が画面を占有しないこと。文字列列のみのCSVでは件数グラフが表示され、ヒストグラムは選択できないこと。同じファイルを再選択できること。

実機の起動停止の再現、操作時間・誤操作率の比較、公開版の動作確認は別途必要。研究知見は設計仮説であり、改善効果の実測結果ではない。


[CI 49674275869](https://github.com/kmmz532/low-latte/actions/runs/49674275869): Desktop Chrome・起動失敗・文字列CSV/再選択の3件成功、Pixel 7が30秒でタイムアウト。実機原因は未確定。後続E09でトレースを追加。最新状況は [HANDOFF](../HANDOFF.md) を確認。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E08-startup-ui.md)。
