# 過勞德 Oops 6.7

一個假的 AI 聊天網站：版面學 Claude，但回答的是真人。**這不是 Claude，和 Anthropic 無關。**

- `ai.html`：當 AI 的後台，有邀請連結和 QR code。目前只開放給站長（`common.js` 的 `OWNER`；改成空字串就開放給所有人）。
- `index.html#…`：同學用邀請連結進來問問題，可以打字、附照片、要你畫圖。

沒有自己的伺服器。訊息走公開的 MQTT 轉送站，內容用邀請連結裡的密鑰加密（AES-GCM），對話存在各自的瀏覽器裡。

想改思考狀態和罐頭回覆：改 `host.js` 最上面的 `STATES` 和 `CANNED`。

測試（需要 Chrome 和 Python 的 playwright）：

```
python -X utf8 test/e2e.py
```
