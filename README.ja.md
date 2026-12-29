<p align="center"><img src="images/icon.png" width="160" alt="BLUnion ロゴ"></p>

# BLUnion

**Unite. Learn. Mimic.**

パーティの青魔道士に足りない青魔法と、一緒にラーニングできる場所がわかる、FINAL FANTASY XIV 向けの Dalamud プラグインです。

<p align="center">
  <a href="#インストール"><b>インストール</b></a> ·
  <a href="#機能">機能</a> ·
  <a href="#同期">同期</a> ·
  <a href="#プライバシー">プライバシー</a> ·
  <a href="#discord">Discord</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.fr.md">Français</a> ·
  <b>日本語</b>
</p>

## インストール

1. ゲーム内で `/xlsettings` → Experimental → Custom Plugin Repositories を開きます
2. `https://raw.githubusercontent.com/letsI-MA/BLUnion/main/pluginmaster.json` を追加して保存します
3. `/xlplugins` で BLUnion をインストールし、`/blunion` で開きます

プラグインを使わない場合は、[ブラウザ版](https://letsi-ma.github.io/BLUnion/)をご利用ください。

## 機能

- 習得済みの青魔法を自動で読み取り、パーティメンバーと比較
- 習得プラン: 一度に最も多くの人の役に立つモンスターを表示
- 全124種の青魔法の入手場所、マップリンク、コンテンツファインダーへのショートカット
- マスクカーニバル全32ステージと各ロール向けのロードアウト
- 同じデータセンターの青魔道士を探せるグループファインダー
- 日本語、英語、ドイツ語、フランス語に対応

BLUnion がゲームを自動で操作することはありません。クリックで行われるのは、ウィンドウを開く、マップに目印を付ける、一度だけテレポする、のいずれかです。テレポは無効にできます。

## 同期

- **コード:** 短い `BLU:` コードを共有します。サーバーは使いません
- **ライブ同期(任意):** パーティの情報を自動で最新の状態に保ちます

## プライバシー

ライブ同期を使わない場合、コードを共有しない限り、青魔法のデータは自分の PC にのみ保存されます。ライブ同期を使うと、キャラクター名、ワールド、データセンター、習得済みの青魔法、設定が小さなサーバーに保存され、名前とワールドから参照できるようになります。グループファインダーの登録は公開されます。オンライン状況は、共有を有効にした場合のみ表示されます。データは、設定の「自分のプロフィールを削除」で削除するまで保存されます。

## Discord

[BLUnion の Discord](https://discord.gg/TmWekGnDf3) では、ほかの青魔道士を探したり、質問したり、不具合や偽のプロフィールを報告したりできます。

- グループファインダーの登録は、地域ごとのチャンネルに自動で表示されます
- `/blunion browse` で現在の登録を、`/blunion online` でオンラインのプレイヤーを確認できます

## その他

ビルド方法、データの出典、既知の制限は [DEVELOPMENT.md](DEVELOPMENT.md)(英語)をご覧ください。ライセンス: [LICENSE](LICENSE)

---

非公式のファンプロジェクトであり、SQUARE ENIX とは関係ありません。FINAL FANTASY XIV © SQUARE ENIX CO., LTD.
