# 画像・音声・動画・ゲーム

初回整理: 2026-12-16。比較の出発点であり、全候補の保守状況・ライセンス・性能を検証したものではない。候補行のURLは確認先。公式確認は今回公式ページ・リポジトリの該当情報を確認したもの、現行・過去採用はプロジェクトでの利用履歴、実測済みは限定条件での比較を示す。全項目について採用前の再確認が必要。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [magick-wasm](https://github.com/dlemstra/magick-wasm) | 多形式の画像読込・変換をWASMで委譲 | 版ごとのコーデック、配布量、メモリ、安全性、ライセンス、Worker | 候補 |
| [UTIF](https://www.npmjs.com/package/utif) | TIFF読込・出力 | 3.1.0、MIT、pako依存、寸法と展開時メモリ、先頭ページ | 採用・CI成功 |
| [gifenc](https://www.npmjs.com/package/gifenc) | GIF量子化・出力 | 1.0.3、256色、静止画用途、保守状況 | 採用・CI確認前 |
| [heic-to](https://hoppergee.github.io/heic-to/) | HEIC/HEIFからBitmap/PNG/JPEG | 1.6.7候補、CSP専用ビルド・LGPL条件・デコード負荷を確認 | 候補 |
| [jSquash](https://github.com/jamsinclair/jSquash) | AVIF・JXL等の個別WASMコーデック | AVIF 2.1.1、WASM配布・初期化・スレッド・CSP | AVIF採用・CI確認前 |
| [fast-bmp](https://github.com/image-js/fast-bmp) | BMP入出力 | 4.0.1、MIT、V5ヘッダー、24bit出力 | 出力採用・CI確認前 |
| [pica](https://github.com/nodeca/pica) | 画像リサイズ | 画質・速度・色管理 | 候補 |
| [Cropper.js](https://fengyuanchen.github.io/cropperjs/) | 画像切り抜きUI | メジャー版のAPI差 | 候補 |
| [Fabric.js](https://fabricjs.com/) | Canvas上のオブジェクト編集 | 保存形式・外部画像 | 候補 |
| [Konva](https://konvajs.org/) | Canvasの図形・イベント・変形 | 描画規模、編集部品 | 候補 |
| [OpenCV.js](https://docs.opencv.org/4.x/d5/d10/tutorial_js_root.html) | 画像処理・特徴抽出 | WASMサイズとメモリ解放 | 候補 |
| [Tesseract.js](https://tesseract.projectnaptha.com/) | ブラウザOCR | 日本語モデル、精度・負荷 | 候補 |
| [Squoosh](https://github.com/GoogleChromeLabs/squoosh) | ブラウザ画像圧縮の実装参考 | 完成アプリと再利用ライブラリを区別 | 公式確認 |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | ブラウザ動画・音声変換 | CPU・メモリ、コーデックライセンス、スレッド制約 | 公式確認 |
| [MediaBunny](https://mediabunny.dev/) | メディア読み書き・変換 | WebCodecsとコーデック対応 | 候補 |
| [Tone.js](https://tonejs.github.io/) | 音楽スケジューリング・合成 | 音声開始制約、処理負荷 | 候補 |
| [Howler.js](https://howlerjs.com/) | 音声再生・管理 | 自動再生制約と素材ライセンス | 候補 |
| [wavesurfer.js](https://wavesurfer.xyz/) | 波形表示・再生・範囲選択 | 長時間ファイルとデコード | 候補 |
| [PixiJS](https://pixijs.com/) | 2D描画 | ゲームロジック・物理は別途 | 候補 |
| [Phaser](https://www.phaser.io/oss/docs/) | 2Dゲーム・入力・シーン管理 | 3D主体には別候補 | 公式確認 |
| [Three.js](https://threejs.org/) | 3D描画・モデルローダー | ゲームの高水準機能は別途 | 候補 |
| [Babylon.js](https://www.babylonjs.com/) | 3Dエンジン・GUI・ゲーム機能 | 必要機能と配布サイズ | 候補 |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | ReactによるThree.jsシーン記述 | React・Three.js依存 | 公式確認 |
| [A-Frame](https://aframe.io/) | HTMLで宣言する3D/WebXR | 対応デバイス、カスタム部品 | 候補 |
| [Rapier](https://rapier.rs/docs/user_guides/javascript/) | 2D/3D物理エンジン | WASM初期化、決定性・性能 | 候補 |
| [Matter.js](https://brm.io/matter-js/) | 2D物理シミュレーション | 3D非対応、精度・規模 | 候補 |
| [p5.js](https://p5js.org/) | クリエイティブコーディング・描画 | 複雑なUIやゲーム構成 | 候補 |
| [splat](https://github.com/antimatter15/splat) | 3D Gaussian Splattingのブラウザビューア実装 | 研究実装、学習済みデータ・保守性 | 公式確認 |

GIFアニメーション分解: [gifuct-js 2.1.2](https://www.npmjs.com/package/gifuct-js)（[型定義](https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/index.d.ts)）。差分パッチ・disposalを扱う。採用、CDN実行・複雑なGIFの検証は未確認。gifenc 1.0.3は既存の静止GIFに加え、delay/repeat/paletteを利用するアニメーション作成にも再利用。
