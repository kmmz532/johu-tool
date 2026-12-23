# バックエンド・開発基盤（必要時）

初回整理: 2026-12-16。比較の出発点であり、全候補の保守状況・ライセンス・性能を検証したものではない。候補行のURLは確認先。公式確認は今回公式ページ・リポジトリの該当情報を確認したもの、現行・過去採用はプロジェクトでの利用履歴、実測済みは限定条件での比較を示す。全項目について採用前の再確認が必要。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Hono](https://hono.dev/) | Web標準APIの軽量ルーティング | Workers等の実行環境が必要 | 候補 |
| [Fastify](https://fastify.dev/) | Node.js HTTP API・スキーマ | サーバー運用が必要 | 候補 |
| [Express](https://expressjs.com/) | Node.jsの汎用HTTPルーティング | 検証・認証等を組み合わせる | 候補 |
| [Laravel](https://laravel.com/) | PHPのWeb機能・ORM・認証基盤 | PHPサーバー・運用 | 候補 |
| [Spring Boot](https://spring.io/projects/spring-boot) | Javaアプリ構成・Web/データ統合 | JVM運用、規模に応じた負荷 | 候補 |
| [Drizzle ORM](https://orm.drizzle.team/) | 型付きSQL操作 | DB・マイグレーション環境 | 候補 |
| [Prisma](https://www.prisma.io/) | 型付きDBアクセス・マイグレーション | 実行環境、生成処理 | 候補 |
| [Better Auth](https://www.better-auth.com/) | 認証機能・セッション | 信頼境界、サーバー・DBが必要 | 候補 |
| [Auth.js](https://authjs.dev/) | Web認証・OAuth統合 | フレームワークとサーバー依存 | 候補 |
| [Supabase](https://supabase.com/) | DB・認証・ストレージサービス | 外部通信・費用・RLS | 候補 |
| [Firebase](https://firebase.google.com/) | 認証・DB・ホスティング等 | サービス依存・セキュリティルール・費用 | 候補 |
| [PocketBase](https://pocketbase.io/) | SQLiteと管理UIを含むバックエンド | 運用、安定性・互換性方針 | 候補 |
| [PeerJS](https://peerjs.com/) | WebRTCの接続API | シグナリング、TURN、認証 | 候補 |
| [Socket.IO](https://socket.io/) | リアルタイム双方向通信 | サーバーと再接続方針 | 候補 |
| [OpenTelemetry](https://opentelemetry.io/) | 分散トレース・メトリクス | 収集基盤・個人情報・コスト | 候補 |
