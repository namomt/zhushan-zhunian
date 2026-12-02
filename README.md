# 竹山助念課程

[開啟閱讀](https://namomt.github.io/zhushan-zhunian/)

收錄 37 篇課程講稿及 4 本電子參考書，保留各篇作者與出處。可在電腦、平板、手機閱讀。

- 「選篇」搜尋篇名、作者、出處，或依分類閱讀。
- 「段落」直接跳到本篇指定段落。
- 「縮放」以單一滑桿調整 8–200px 字級；也保留瀏覽器原生雙指縮放。
- 「設定」切換明亮、夜間或跟隨系統。

閱讀位置與字級存於目前瀏覽器。長文在大字模式自動分頁，原文完整保留。

## 檔案與維護

`index.html` 是共用模板，`assets/` 保存樣式、程式與字型，`data/catalog.json` 是篇目清單，`data/01.json` 至 `data/41.json` 是完整內容。相應的 JS 資料包讓整份專案下載後也能直接開啟 `index.html` 閱讀。

修訂講稿時先更新 Word 主檔，再同步網頁資料。修改 JSON 後，在本資料夾執行 `python 更新資料包.py`，重新產生相同內容的 JS 資料包；確認選篇與全文後再提交。不要直接修改 JS 包而略過 JSON。

本專案是純靜態網站，以 GitHub Pages 的 `main` 分支根目錄發布，不需要建置步驟或資料庫。

## 字型與內容來源

源雲明體使用 R、M、SB 字重，來自 [But Ko／源雲明體](https://github.com/ButTaiwan/genwan-font)，網頁子集附有 [SIL Open Font License 1.1](assets/fonts/SIL_Open_Font_License_1.1.txt)。引用的標楷／楷體由裝置現有字型提供。

講稿、經典與參考書的作者、編者及出處以各篇標示為準；字型授權不延伸適用於這些內容。
