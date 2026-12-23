# UI・CSS・アイコン

初回整理: 2026-12-16。比較の出発点であり、全候補の保守状況・ライセンス・性能を検証したものではない。候補行のURLは確認先。公式確認は今回公式ページ・リポジトリの該当情報を確認したもの、現行・過去採用はプロジェクトでの利用履歴、実測済みは限定条件での比較を示す。全項目について採用前の再確認が必要。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Bootstrap](https://getbootstrap.com/) | グリッド・モーダル・メニューをまとめて利用 | クラス記述量と独自テーマ | 過去採用 |
| [MUI](https://mui.com/material-ui/) | ReactのMaterial Designコンポーネント | React依存、上位製品の料金・ライセンス | 候補 |
| [Material Web](https://github.com/material-components/material-web) | Material Design 3のWeb Components | 公式にmaintenance mode。新規採用は保留 | 保守上の注意 |
| [Web Awesome](https://github.com/shoelace-style/webawesome) | フレームワーク非依存のWeb Components | Free/Proの機能差、配布方法 | 公式確認 |
| [Shoelace](https://github.com/shoelace-style/shoelace) | 旧世代Web Components | 後継Web Awesomeへ移行。新規優先候補にしない | 公式確認・旧系統 |
| [Pico CSS](https://github.com/picocss/pico) | セマンティックHTML・クラスレス版 | 2026-10-04にアーカイブ。新規採用は保守リスクを評価 | 公式確認・アーカイブ |
| [Simple.css](https://simplecss.org/) | 文書中心のクラスレスCSS | 複雑な操作部品は別途必要 | 候補 |
| [Water.css](https://watercss.kognise.dev/) | 既存HTMLの簡易スタイル | 保守状況、複雑な配置 | 候補 |
| [MVP.css](https://andybrewer.github.io/mvp/) | 最小限のマークアップで紹介ページ | アプリ固有部品の不足 | 候補 |
| [Bulma](https://bulma.io/) | CSS中心のレイアウト・コンポーネント | 対話動作は別途必要 | 候補 |
| [Tailwind CSS](https://tailwindcss.com/) | ユーティリティによる細かなデザイン | クラス量、配布用ビルド、部品は別途 | 候補 |
| [daisyUI](https://daisyui.com/) | Tailwindのコンポーネント・テーマ | Tailwindとの互換性と対話動作 | 候補 |
| [Radix Primitives](https://www.radix-ui.com/primitives) | Reactのヘッドレス操作部品 | スタイルは別途必要 | 候補 |
| [Headless UI](https://headlessui.com/) | React/Vueの操作部品 | スタイル・依存環境 | 候補 |
| [shadcn/ui](https://ui.shadcn.com/) | 編集可能なコンポーネントコード | コピー後の保守責任、自作コードとの区別 | 候補 |
| [Floating UI](https://floating-ui.com/) | ツールチップ・ポップオーバーの位置計算 | 開閉・フォーカス管理のAPI範囲 | 候補 |
| [Tippy.js](https://atomiks.github.io/tippyjs/) | ツールチップ | 旧版でCDN障害、保守状況を確認 | 過去採用 |
| [Font Awesome](https://fontawesome.com/) | アイコン | 版・Free/Pro・フォントライセンス | 過去採用 |
| [Lucide](https://lucide.dev/) | 一貫したSVGアイコン | 必要アイコン、描画方式 | 候補 |
| [Iconify](https://iconify.design/) | 多様なアイコンセット | セットごとのライセンス、外部取得 | 候補 |



## Database Studioの選択（2026-12-21）

候補を用途別に比較した結果、現段階ではUIライブラリを導入せず、ネイティブHTML/CSSとブラウザ標準APIを継続する。

| 方式 | 適合性 | 判断 |
| --- | --- | --- |
| ネイティブHTML + CSSカスタムプロパティ + 標準API | 現在のVanilla JS構成を維持。button/input/select/dialog、CSS Grid、レスポンシブDOM移動をそのまま使え、追加依存・ビルド・Shadow DOMの境界がない | **現行採用** |
| Material Web | M3のWeb Componentsだが、公式リポジトリがmaintenance modeと明記 | 新規採用しない |
| MUI | Material UIの完成度は高いがReact前提。導入にはUI層をReactへ移す判断が必要 | 現状不適合 |
| Web Awesome | フレームワーク非依存の部品群。対話部品を委譲できるが、Material 3そのものではなくテーマ適合の作業が必要 | 不足部品が明確な場合に再評価 |
| Tailwind / daisyUI | スタイル構築を支援するが、現行CSSの置換とビルド工程が増え、対話部品の挙動も別途検証が必要 | 現状不適合 |
| クラスレスCSS（Pico等） | 文書・フォーム向け。SQLワークベンチの複雑な領域構成や密度は不足 | 現状不適合 |

採用理由は依存数の抑制だけではない。現行画面でライブラリに委譲したい固有の部品群が特定されておらず、主要な操作は標準APIで実装できるため。Material 3は色ロール・タイポグラフィ・形状・状態の設計基準として用い、特定CSSフレームワークのDOM/クラス規約を本体へ後付けしない。

参考：[Material Web公式リポジトリ](https://github.com/material-components/material-web)（maintenance mode）、[MUI](https://mui.com/material-ui/)、[Web Awesome](https://webawesome.com/)、[Tailwind CSS](https://tailwindcss.com/)、[Pico CSS](https://picocss.com/)。候補は将来の要件変更時に再評価する。
