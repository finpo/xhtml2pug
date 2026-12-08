# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## [6.0.0](https://github.com/finpo/xhtml2pug/compare/v5.3.7...v6.0.0) (2026-12-08)


### ⚠ BREAKING CHANGES

* 6.0：重建成單一 ESM 套件，從 fork 獨立 ([#101](https://github.com/finpo/xhtml2pug/issues/101))

### Features

* 6.0：重建成單一 ESM 套件，從 fork 獨立 ([#101](https://github.com/finpo/xhtml2pug/issues/101)) ([d48e3a4](https://github.com/finpo/xhtml2pug/commit/d48e3a4ac4aab345985d1b38bd3f9d075f6807fb))


### Bug Fixes

* CLI 的輸出被提早關閉時安靜結束；--spaces 只收十進位整數 ([#112](https://github.com/finpo/xhtml2pug/issues/112)) ([1a10de1](https://github.com/finpo/xhtml2pug/commit/1a10de1b2ec170064448e7418f23a4b0d3c256d9)), closes [#108](https://github.com/finpo/xhtml2pug/issues/108)
* html parser 的空白處理改成線性時間 ([#109](https://github.com/finpo/xhtml2pug/issues/109)) ([d4b0b73](https://github.com/finpo/xhtml2pug/commit/d4b0b732837c37299a96627635234f4806109285))
* package.json 補頂層 main / types ([#111](https://github.com/finpo/xhtml2pug/issues/111)) ([972f110](https://github.com/finpo/xhtml2pug/commit/972f110d0af73227d60607cb8333db07eefb1cdb)), closes [#107](https://github.com/finpo/xhtml2pug/issues/107)

## [5.3.7](https://github.com/finpo/xhtml2pug/compare/v5.3.6...v5.3.7) (2026-12-07)


### Bug Fixes

* html parser 處理 CRLF 檔案標籤裡的 CR（結束標籤不丟例外、屬性不消失） ([#83](https://github.com/finpo/xhtml2pug/issues/83)) ([2367b4f](https://github.com/finpo/xhtml2pug/commit/2367b4fc1706c01b26abb3186c1da4ac46faa476)), closes [#74](https://github.com/finpo/xhtml2pug/issues/74)
* vue parser 在 unescapedAttributes 時保留屬性值的原始字串 ([#84](https://github.com/finpo/xhtml2pug/issues/84)) ([e5ce0f4](https://github.com/finpo/xhtml2pug/commit/e5ce0f45f63f76cb4d307145eaa0a46cf47e08cd)), closes [#73](https://github.com/finpo/xhtml2pug/issues/73)
* vue parser 的 directive 值照原始字串解析並解碼，保留 v-pre ([#93](https://github.com/finpo/xhtml2pug/issues/93)) ([1950dcc](https://github.com/finpo/xhtml2pug/commit/1950dcc419bc5c21b96533aa5d2f4aa46c38a160)), closes [#85](https://github.com/finpo/xhtml2pug/issues/85) [#88](https://github.com/finpo/xhtml2pug/issues/88) [#90](https://github.com/finpo/xhtml2pug/issues/90) [#91](https://github.com/finpo/xhtml2pug/issues/91)
* 包進 html &gt; body 時 doctype 留在外面，head / body 以外的內容不再消失 ([#89](https://github.com/finpo/xhtml2pug/issues/89)) ([029ad36](https://github.com/finpo/xhtml2pug/commit/029ad36620e32ca5f70729cf7ebc88c96f002f8b)), closes [#82](https://github.com/finpo/xhtml2pug/issues/82)
* 同一層節點很多的大檔案轉換改成線性時間 ([#80](https://github.com/finpo/xhtml2pug/issues/80)) ([e9ec642](https://github.com/finpo/xhtml2pug/commit/e9ec642dfe14e5e27f877b585afa96cb6ccc44bd)), closes [#76](https://github.com/finpo/xhtml2pug/issues/76)
* 屬性值裡看不見的字元寫成跳脫，名稱裡有這些字元時不輸出 ([#86](https://github.com/finpo/xhtml2pug/issues/86)) ([aa8bf79](https://github.com/finpo/xhtml2pug/commit/aa8bf7953d6a9a3a3214e488e3117f2cd20305b3)), closes [#72](https://github.com/finpo/xhtml2pug/issues/72) [#92](https://github.com/finpo/xhtml2pug/issues/92)
* 沒有值的 class / style 不再被 Pug render 成 class="true" ([#96](https://github.com/finpo/xhtml2pug/issues/96)) ([33e0df3](https://github.com/finpo/xhtml2pug/commit/33e0df3fc28677c6b63031935ad4a91257a79ef2)), closes [#95](https://github.com/finpo/xhtml2pug/issues/95)
* 開頭是換行、後面有 doctype 時不再丟 TypeError ([#79](https://github.com/finpo/xhtml2pug/issues/79)) ([7317f7b](https://github.com/finpo/xhtml2pug/commit/7317f7b08b33ff9a2f84eb959e624c27579c9bc8)), closes [#75](https://github.com/finpo/xhtml2pug/issues/75)

## [5.3.6](https://github.com/finpo/xhtml2pug/compare/v5.3.5...v5.3.6) (2026-12-07)


### Bug Fixes

* html parser 的屬性值照 HTML 規範解碼 entity，Pug 不再重複跳脫 ([0ca35f3](https://github.com/finpo/xhtml2pug/commit/0ca35f3c12d3e98d2aa496736a0b5dbd945e13fb)), closes [#64](https://github.com/finpo/xhtml2pug/issues/64)
* html parser 的註解照瀏覽器的規則結束，不完整的輸入不再丟 TypeError ([#78](https://github.com/finpo/xhtml2pug/issues/78)) ([c12f0d7](https://github.com/finpo/xhtml2pug/commit/c12f0d7e10e0d13cee10a32078603836052bf054)), closes [#67](https://github.com/finpo/xhtml2pug/issues/67)
* 不從 hyntax 進入點匯入，瀏覽器（Vite 等）載入不再丟錯 ([#71](https://github.com/finpo/xhtml2pug/issues/71)) ([ddea89d](https://github.com/finpo/xhtml2pug/commit/ddea89df0c0cfed932cbd5a02784c9e2e1f4afa3)), closes [#70](https://github.com/finpo/xhtml2pug/issues/70)

## [5.3.5](https://github.com/finpo/xhtml2pug/compare/v5.3.4...v5.3.5) (2026-12-07)


### Bug Fixes

* --tabs 時不檢查 --spaces，錯誤訊息帶上實際收到的值 ([939f1bd](https://github.com/finpo/xhtml2pug/commit/939f1bda41b10c919f3435a7b034c110c9a54aaa)), closes [#61](https://github.com/finpo/xhtml2pug/issues/61)
* CLI 先解析參數再讀 stdin，沒有輸入時 --version 才會印出版本號 ([790caeb](https://github.com/finpo/xhtml2pug/commit/790caeb87ab51d8c4aa82599f6f3db023219f668)), closes [#53](https://github.com/finpo/xhtml2pug/issues/53)
* CLI 的 --version 讀自己的 package.json，不再印出使用端專案的版號 ([7dffeca](https://github.com/finpo/xhtml2pug/commit/7dffecaf21af2b4bf41bce16b691f4936d023394)), closes [#53](https://github.com/finpo/xhtml2pug/issues/53)
* CLI 轉換失敗時結束碼改為 1 ([f8b3bd2](https://github.com/finpo/xhtml2pug/commit/f8b3bd2e987fa90a95f21737ce433fab45316d52)), closes [#54](https://github.com/finpo/xhtml2pug/issues/54)
* CLI 驗證 --spaces 必須是正整數，轉換失敗時只印一行錯誤訊息 ([9de3a19](https://github.com/finpo/xhtml2pug/commit/9de3a19e75c8829a04f282958fbe11d9ec80336a)), closes [#61](https://github.com/finpo/xhtml2pug/issues/61)
* **deps:** dependencies 改用 ^ 範圍並升到最新 ([92b5a09](https://github.com/finpo/xhtml2pug/commit/92b5a09aaa8c9876621441f143f836cb51fc3962)), closes [#46](https://github.com/finpo/xhtml2pug/issues/46)
* encode 不再重複編碼文字裡原有的字元參照 ([4ff9967](https://github.com/finpo/xhtml2pug/commit/4ff9967e9d58d74801d8a93a0a3d8804f116fc9e)), closes [#55](https://github.com/finpo/xhtml2pug/issues/55)
* package.json 加上 engines，寫明需要 Node 20.19 或 22.12 以上 ([#52](https://github.com/finpo/xhtml2pug/issues/52)) ([7502603](https://github.com/finpo/xhtml2pug/commit/7502603894991f636628377c13b93358b377ad46)), closes [#51](https://github.com/finpo/xhtml2pug/issues/51)
* vue parser 的屬性值改從原始字串照 HTML 規範解碼 entity ([bc850a5](https://github.com/finpo/xhtml2pug/commit/bc850a5f2a6a130035560b542b543eeeab95d13f)), closes [#56](https://github.com/finpo/xhtml2pug/issues/56)
* vue parser 的屬性值遇到位數很多的數字參照不再丟 RangeError ([131db62](https://github.com/finpo/xhtml2pug/commit/131db62f188a1ab38877c52b33de8b36aa8eda12)), closes [#62](https://github.com/finpo/xhtml2pug/issues/62)
* 文字裡位數很多的數字參照不再讓 encode 丟 RangeError ([0b079f9](https://github.com/finpo/xhtml2pug/commit/0b079f9cebd765d34734d04204d88ea53311e371)), closes [#62](https://github.com/finpo/xhtml2pug/issues/62)

## [5.3.4](https://github.com/finpo/xhtml2pug/compare/v5.3.3...v5.3.4) (2026-12-07)


### Bug Fixes

* package.json 的 exports 指向實際產出的 dist/main.js，ESM 與 bundler 才解析得到 ([35bbc88](https://github.com/finpo/xhtml2pug/commit/35bbc8826c9d997e34d6022bf0809288528bdc41))

## [5.3.3](https://github.com/finpo/xhtml2pug/compare/v5.3.2...v5.3.3) (2026-12-05)


### Bug Fixes

* HTML 裡的字寫進 Pug 時一律當資料，不會變成 Pug 語法 ([d8100ec](https://github.com/finpo/xhtml2pug/commit/d8100ece53aa84cc365249222337a8b6994cf8df))

## [5.3.2](https://github.com/finpo/xhtml2pug/compare/v5.3.1...v5.3.2) (2025-07-09)


### Bug Fixes

* 解決 yargs v18 使用 require() 導致的 ES Module 問題 [#24](https://github.com/finpo/xhtml2pug/issues/24) ([#37](https://github.com/finpo/xhtml2pug/issues/37)) ([c2a92d9](https://github.com/finpo/xhtml2pug/commit/c2a92d9f4809013ab7b052c17ef5e72d7f42f23f))

## [5.3.1](https://github.com/finpo/xhtml2pug/compare/v5.3.0...v5.3.1) (2025-07-08)


### Bug Fixes

* 保留 HTML→Pug 換行，避免格式跑掉 [#29](https://github.com/finpo/xhtml2pug/issues/29) ([#35](https://github.com/finpo/xhtml2pug/issues/35)) ([28c30c0](https://github.com/finpo/xhtml2pug/commit/28c30c02d52b80d22d8ede8738d894fe43386ffd))

## [5.3.0](https://github.com/finpo/xhtml2pug/compare/v5.2.0...v5.3.0) (2025-07-01)


### Features

* 新增 unescapedAttributes 模式，用於保持從 pug 轉回 html 時屬性 escape ([#33](https://github.com/finpo/xhtml2pug/issues/33)) ([c7ab7ed](https://github.com/finpo/xhtml2pug/commit/c7ab7ed89184a36bf17a8121011f2d7b8264f2a0))

## [5.2.0](https://github.com/finpo/xhtml2pug/compare/v5.1.3...v5.2.0) (2025-06-30)


### Features

* 保留文字間空白不被刪除  ([#31](https://github.com/finpo/xhtml2pug/issues/31)) ([1398e60](https://github.com/finpo/xhtml2pug/commit/1398e60685cb1a1d8298543548476a8c5f34c8c0))

## [5.1.3](https://github.com/finpo/xhtml2pug/compare/v5.1.2...v5.1.3) (2025-06-19)


### Bug Fixes

* 僅執行 .html 檔案的測試以避免非目標檔案誤測 ([9c8bc6b](https://github.com/finpo/xhtml2pug/commit/9c8bc6bfda4a9d97fc4a99a1796078b639ae91bb))
* 更動到測試檔案的縮排，改回原版 ([e7f691e](https://github.com/finpo/xhtml2pug/commit/e7f691e9c4ac4f6be31834102d9b525c733981e7))
* 更動到測試檔案縮排，修正原檔 ([683ab97](https://github.com/finpo/xhtml2pug/commit/683ab977986302130348a679936e0d106238993f))
* 測試程式中快照包含 .json 設定檔，並且重新改寫 [#6](https://github.com/finpo/xhtml2pug/issues/6) ([38ca660](https://github.com/finpo/xhtml2pug/commit/38ca66052aa40277f0be381d8ac5b7a3cb3e065c))
* 測試程式中快照包含 .json 設定檔，並且重新改寫 [#6](https://github.com/finpo/xhtml2pug/issues/6) ([38ca660](https://github.com/finpo/xhtml2pug/commit/38ca66052aa40277f0be381d8ac5b7a3cb3e065c))

## [5.1.2](https://github.com/finpo/xhtml2pug/compare/v5.1.1...v5.1.2) (2025-06-18)


### Bug Fixes

* pnpm should before setup-node ([fbd2cd5](https://github.com/finpo/xhtml2pug/commit/fbd2cd5b3573669889e541a83039fe7ba22134a6))

## [5.1.1](https://github.com/finpo/xhtml2pug/compare/v5.1.0...v5.1.1) (2025-06-18)


### Bug Fixes

* release-please ([9e3a3cf](https://github.com/finpo/xhtml2pug/commit/9e3a3cff6c2dcc7e1d2aaa2c2d242d04f2a24b97))

## [5.1.0](https://github.com/finpo/xhtml2pug/compare/v5.0.5...v5.1.0) (2025-06-18)


### Features

* 在 CICD 中加入快取 ([0413947](https://github.com/finpo/xhtml2pug/commit/0413947171050687eb5b2a5b076a3b10ccac10a7))

## [5.0.5](https://github.com/finpo/xhtml2pug/compare/v5.0.4...v5.0.5) (2025-06-18)


### Bug Fixes

* pnpm install ([037886d](https://github.com/finpo/xhtml2pug/commit/037886d1739729fdd15499087d727058b1b933fa))

## [5.0.4](https://github.com/finpo/xhtml2pug/compare/v5.0.3...v5.0.4) (2025-06-18)


### Bug Fixes

* pnpm ([efd51f6](https://github.com/finpo/xhtml2pug/commit/efd51f6f1cd374862937fd67dcd856feffc54b06))

## [5.0.3](https://github.com/finpo/xhtml2pug/compare/v5.0.2...v5.0.3) (2025-06-18)


### Bug Fixes

* use pnpm ([8d2a4e3](https://github.com/finpo/xhtml2pug/commit/8d2a4e3a37281c045142a859369b22b4378ea920))

## [5.0.2](https://github.com/finpo/xhtml2pug/compare/v5.0.1...v5.0.2) (2025-06-18)


### Bug Fixes

* update repository ([0021e95](https://github.com/finpo/xhtml2pug/commit/0021e951dc1536f88e958ce4e448a043f16c59e0))

### [5.0.3](https://github.com/dimensi/xhtml2pug/compare/v5.0.2...v5.0.3) (2025-06-18)

### [5.0.2](https://github.com/dimensi/xhtml2pug/compare/v5.0.1...v5.0.2) (2025-06-18)

## [5.0.1](https://github.com/finpo/xhtml2pug/compare/v5.0.0...v5.0.1) (2025-06-18)


### Bug Fixes

* release-please ([8b0137d](https://github.com/finpo/xhtml2pug/commit/8b0137dda65efd74df36ddb719ff9d16e89dc9dc))
* release-please ([327f961](https://github.com/finpo/xhtml2pug/commit/327f9617bbb8da4ad4f67e8e90da0088f1c3cba9))

## [5.0.0](https://github.com/finpo/xhtml2pug/compare/v4.0.2...v5.0.0) (2025-06-18)


### ⚠ BREAKING CHANGES

* update multiline attributes compile logic

### Features

* add classesAtEnd option ([c823ae6](https://github.com/finpo/xhtml2pug/commit/c823ae65eae6aa3d456da7b9f3205aff2383c990))
* add release-please ([ca3f319](https://github.com/finpo/xhtml2pug/commit/ca3f319350d6e583437653f33f4c14a1614606a0))
* add standard-version ([63c64fc](https://github.com/finpo/xhtml2pug/commit/63c64fc0f757da45e0c87740ddebd17fb6bc60b7))
* add trim start to compile multiline text ([a0c42ec](https://github.com/finpo/xhtml2pug/commit/a0c42ecfeb59713067b509e58efc6a12409c0f5d))
* add vue parser ([d39a06b](https://github.com/finpo/xhtml2pug/commit/d39a06b46c37f92ba0328ab2006662ce668d09a8))
* add vue parser ([7525f44](https://github.com/finpo/xhtml2pug/commit/7525f447f9c1770dd71ec9417bd7325beab0b4f3))
* **bin:** done with bin ([2e96a0d](https://github.com/finpo/xhtml2pug/commit/2e96a0d59882f359726e6aaf873665be4100718e))
* fix build? ([488f7f7](https://github.com/finpo/xhtml2pug/commit/488f7f71c7690eadfc9041b46449e1180f3cc80c))
* move to parcel + jest ([23707b9](https://github.com/finpo/xhtml2pug/commit/23707b9a7161fd6d054a8ca197a2513d82e7f680))
* move to vite + jest ([83979c9](https://github.com/finpo/xhtml2pug/commit/83979c9cadfba367fca5cf1326947ee9016422f7))
* **package.json:** update build logic ([001bcca](https://github.com/finpo/xhtml2pug/commit/001bccae5990aa6e757a2439ded42ad6e95f71a5))
* **package:** add peer dep as devDep ([4bf2397](https://github.com/finpo/xhtml2pug/commit/4bf2397771011e0b291ba2562d444f715d2493e0))
* **package:** move parcel to devdeps ([a915f9b](https://github.com/finpo/xhtml2pug/commit/a915f9b0a205d18143a70750b32fa629950554b1))
* **readme:** update readme ([a7aa420](https://github.com/finpo/xhtml2pug/commit/a7aa4202584d547b8f6e1f843ccfac62b9f6bf9f))
* update build logic ([f4b787d](https://github.com/finpo/xhtml2pug/commit/f4b787dc15bcb0069838eee317e467fdfda2cafe))
* update multiline attributes compile logic ([ed5d116](https://github.com/finpo/xhtml2pug/commit/ed5d116181725b8875cea0f686a3a3de2d3ea6f2))
* **xhtml2pug:** wip on bin ([20e5f7e](https://github.com/finpo/xhtml2pug/commit/20e5f7e6cba5ac3b572350f983e199b33c5d6202))
* 修改套件名稱與設定 release-please ([650cd21](https://github.com/finpo/xhtml2pug/commit/650cd21ec68503352059caceb710e0f2da14dfd3))
* 修改套件名稱與設定 release-please ([c2068fe](https://github.com/finpo/xhtml2pug/commit/c2068fecd048ff4dc656ff0f2d0e409b255a62f2))


### Bug Fixes

* add release-please ([3f03e9a](https://github.com/finpo/xhtml2pug/commit/3f03e9a04012f8bc58ea1cd0e50c312b1534133a))
* add release-please ([f63d9b9](https://github.com/finpo/xhtml2pug/commit/f63d9b979fd3e20662bd2b561d4b0187c5c616dc))
* improve parse directive logic ([432747c](https://github.com/finpo/xhtml2pug/commit/432747c04b672f9d63693b6b1fa460541f83e7d0))
* release-please ([621812c](https://github.com/finpo/xhtml2pug/commit/621812c502e143708544226ca21327c4037063af))
* release-please ([b0d98b4](https://github.com/finpo/xhtml2pug/commit/b0d98b46c70af25e3e973394a3ec1ca941ec7036))
* work on auto publish ([e2e7f59](https://github.com/finpo/xhtml2pug/commit/e2e7f5962c4ba66c2c972a7ee4908f0a53f3598c))

## [4.0.2](https://github.com/dimensi/xhtml2pug/compare/v4.0.1...v4.0.2) (2022-06-19)


### Bug Fixes

* improve parse directive logic ([432747c](https://github.com/dimensi/xhtml2pug/commit/432747c04b672f9d63693b6b1fa460541f83e7d0))

## [4.0.1](https://github.com/dimensi/xhtml2pug/compare/v4.0.0...v4.0.1) (2022-06-19)


### Bug Fixes

* work on auto publish ([e2e7f59](https://github.com/dimensi/xhtml2pug/commit/e2e7f5962c4ba66c2c972a7ee4908f0a53f3598c))

## [4.0.0](https://github.com/dimensi/xhtml2pug/compare/v3.3.0...v4.0.0) (2022-06-19)


### ⚠ BREAKING CHANGES

* update multiline attributes compile logic

### Features

* update multiline attributes compile logic ([ed5d116](https://github.com/dimensi/xhtml2pug/commit/ed5d116181725b8875cea0f686a3a3de2d3ea6f2))


### Bug Fixes

* add release-please ([3f03e9a](https://github.com/dimensi/xhtml2pug/commit/3f03e9a04012f8bc58ea1cd0e50c312b1534133a))

## [3.3.0](https://github.com/dimensi/xhtml2pug/compare/v3.2.1...v3.3.0) (2022-06-19)


### Features

* add release-please ([ca3f319](https://github.com/dimensi/xhtml2pug/commit/ca3f319350d6e583437653f33f4c14a1614606a0))


### Bug Fixes

* add release-please ([f63d9b9](https://github.com/dimensi/xhtml2pug/commit/f63d9b979fd3e20662bd2b561d4b0187c5c616dc))

### [3.2.1](https://github.com/dimensi/xhtml2pug/compare/v3.2.0...v3.2.1) (2022-01-03)


### Features

* **package:** move parcel to devdeps ([a915f9b](https://github.com/dimensi/xhtml2pug/commit/a915f9b0a205d18143a70750b32fa629950554b1))

## [3.2.0](https://github.com/dimensi/xhtml2pug/compare/v3.0.0...v3.2.0) (2022-01-03)


### Features

* add standard-version ([63c64fc](https://github.com/dimensi/xhtml2pug/commit/63c64fc0f757da45e0c87740ddebd17fb6bc60b7))
* **bin:** done with bin ([2e96a0d](https://github.com/dimensi/xhtml2pug/commit/2e96a0d59882f359726e6aaf873665be4100718e))
* **package:** add peer dep as devDep ([4bf2397](https://github.com/dimensi/xhtml2pug/commit/4bf2397771011e0b291ba2562d444f715d2493e0))
* **readme:** update readme ([a7aa420](https://github.com/dimensi/xhtml2pug/commit/a7aa4202584d547b8f6e1f843ccfac62b9f6bf9f))
* **xhtml2pug:** wip on bin ([20e5f7e](https://github.com/dimensi/xhtml2pug/commit/20e5f7e6cba5ac3b572350f983e199b33c5d6202))

## [3.0.0](https://github.com/dimensi/xhtml2pug/compare/v2.1.0...v3.0.0) (2022-01-02)

### Features

- add standard-version ([63c64fc](https://github.com/dimensi/xhtml2pug/commit/63c64fc0f757da45e0c87740ddebd17fb6bc60b7))

## [2.1.0](https://github.com/dimensi/xhtml2pug/compare/v2.0.0...v2.1.0) (2022-01-02)

### Features

- add classesAtEnd option ([c823ae6](https://github.com/dimensi/xhtml2pug/commit/c823ae65eae6aa3d456da7b9f3205aff2383c990))

## [2.0.0](https://github.com/dimensi/xhtml2pug/compare/v1.1.2...v2.0.0) (2022-01-01)

### Features

- add vue parser ([7525f44](https://github.com/dimensi/xhtml2pug/commit/7525f447f9c1770dd71ec9417bd7325beab0b4f3))

### [1.1.2](https://github.com/dimensi/xhtml2pug/compare/v1.1.1...v1.1.2) (2021-01-31)

### [1.1.1](https://github.com/dimensi/xhtml2pug/compare/v1.1.0...v1.1.1) (2021-01-31)

## [1.1.0](https://github.com/dimensi/xhtml2pug/compare/v1.0.2...v1.1.0) (2021-01-30)

### Features

- add trim start to compile multiline text ([a0c42ec](https://github.com/dimensi/xhtml2pug/commit/a0c42ecfeb59713067b509e58efc6a12409c0f5d))

### [1.0.2](https://github.com/dimensi/xhtml2pug/compare/v1.0.1...v1.0.2) (2021-01-30)

### [1.0.1](https://github.com/dimensi/xhtml2pug/compare/v1.0.0...v1.0.1) (2021-01-30)

## [1.0.0](https://github.com/YOUR_GITHUB_USER_NAME/xhtml2pug/compare/v0.1.2...v1.0.0) (2021-01-30)

### [0.1.2](https://github.com/YOUR_GITHUB_USER_NAME/xhtml2pug/compare/v0.1.1...v0.1.2) (2021-01-30)

### 0.1.1 (2021-01-30)
