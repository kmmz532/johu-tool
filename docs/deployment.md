# 公開手順

生成元は index.html、scripts/converter-pages.json、scripts/generate-converters.cjs。対応形式追加時は実装・定義・テストを更新する。全ルート・一覧・パンくず・サイトマップは自動生成。

現行のブランチ公開を壊さないため、生成済みページもmainに保持している。Actionsへ完全移行するには GitHub Settings → Pages → Build and deployment → Source を GitHub Actions に変更し、Actions の Repository variables に PAGES_ACTIONS_ENABLED=true を設定して既存ワークフローを有効化する。変数未設定時もビルド・テストは動く。ワークフローは以下を実施する。

1. Node.js 22で `node scripts/generate-converters.cjs --output _site`。
2. `node scripts/generate-converters.cjs --output _site --check` で生成物を検証。
3. _siteを配信するHTTPサーバーで既存のPlaywrightテストを実行。公開はテスト成功後のみ。
4. actions/upload-pages-artifact で _site をアップロード、actions/deploy-pages で公開。権限はデプロイジョブの pages: write / id-token: write。
5. 移行後の実際の公開を確認してから、mainの生成済みconvert/・sitemap.xmlを除去する。ブランチ公開のまま生成物を除去しない。

[GITHUB_TOKENによるpushでPagesが起動しない制約と公式公開手順](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

移行完了後は生成物をコミットせず、Actionsが _site を毎回クリーン生成する。CIは _site が存在するときはその生成物、ローカルで存在しない場合はルートの生成物を検証する。現在のブランチ公開中は、変更時にルート生成物も同期する。
