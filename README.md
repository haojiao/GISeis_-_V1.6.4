# GISeis 测量质检助手

当前版本：**1.6.8**。修复同一线点照片与视频切换后“提交未确认”停止的问题，提交确认最多等待 20 秒，审核间隔保持 4 秒。
支持 **Chrome／Edge 独立浏览器扩展**和 Tampermonkey 用户脚本两种安装方式，审核逻辑一致。

## 推荐：安装独立浏览器扩展

独立扩展无需安装篡改猴，也无需开启“允许用户脚本”。按以下步骤安装：

1. 下载 [浏览器扩展 ZIP 安装包](dist/GISeis_测量质检助手_浏览器扩展_V1.6.8.zip)，解压到一个准备长期保留的文件夹。
2. 打开浏览器扩展管理页：Chrome 输入 `chrome://extensions`；Edge 输入 `edge://extensions`。
3. 开启“开发者模式”，点击“加载已解压的扩展程序”（部分版本显示“加载解压缩的扩展”）。
4. 选择解压后的 **`GISeis_质检助手_浏览器扩展` 文件夹**，确认这一层直接包含 `manifest.json`。从项目源码安装时，选择 `browser_extension` 文件夹。
5. 确认“GISeis 测量质检助手”扩展已启用，版本为 **1.6.8**，并允许访问 `https://www.giseis.com`。
6. 如果以前装过同名油猴脚本，先在油猴管理面板中关闭这一个脚本，避免两套程序同时操作页面；其他油猴脚本可继续使用。
7. 登录并打开 [测量质检页面](https://www.giseis.com/html/M_CHK/Q_Check_Survey.html)，刷新后等待约 2 秒出现助手面板。

浏览器会持续从安装时选择的文件夹读取扩展，请保留这个文件夹。ZIP 文件本身不能作为“加载已解压的扩展程序”的选择对象。

独立扩展通过手动替换文件更新：停止当前审核，将新包文件覆盖到原安装文件夹，在扩展管理页点击该扩展的“重新加载”，然后刷新质检页面。此安装方式不会自动从 GitHub 更新。

完整步骤、目录示例和排障说明见 [扩展安装说明](browser_extension/安装说明.md)。安装操作参考 [Chrome 官方说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)和 [Edge 官方说明](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)。

## 可选：通过 Tampermonkey 安装与更新

为让已有用户脚本覆盖更新，油猴脚本的安装名称和文件名仍沿用 V1.6.4；油猴管理面板的版本列显示 1.6.8。使用独立扩展时，关闭这个同名油猴脚本即可。

1. 在准备使用的 Chrome 或 Edge 中安装 [Tampermonkey（篡改猴）](https://www.tampermonkey.net/index.php?locale=zh)。
2. 打开浏览器扩展管理页面（Chrome：`chrome://extensions`；Edge：`edge://extensions`），进入 Tampermonkey 详情，开启“允许用户脚本”。没有该选项时，开启扩展页面的“开发者模式”。[官方说明](https://www.tampermonkey.net/faq.php?locale=zh&q=Q209)
3. 在 Tampermonkey 的网站访问设置中允许访问 `https://www.giseis.com`。
4. 打开 [脚本安装／更新链接](https://raw.githubusercontent.com/haojiao/GISeis_-_V1.6.4/main/tampermonkey_scripts/GISeis%20%E6%B5%8B%E9%87%8F%E8%B4%A8%E6%A3%80%E5%8A%A9%E6%89%8B%20V1.6.4.user.js)，确认安装或更新。
5. 在油猴管理面板确认脚本已启用，版本列显示 **1.6.8**。已有用户更新后应保留一个同名脚本。

也可以下载 [ZIP 安装包](https://raw.githubusercontent.com/haojiao/GISeis_-_V1.6.4/main/tampermonkey_scripts.zip)，在“油猴管理面板 → 实用工具 → ZIP 导入”中选择文件，确认导入／覆盖已有安装。[官方导入说明](https://www.tampermonkey.net/faq.php?locale=zh&q=Q106)

## 使用

1. 登录 GISeis，打开 [测量质检页面](https://www.giseis.com/html/M_CHK/Q_Check_Survey.html)。旧入口 `/Fun/OpenCheck_Chk_Sur` 也继续支持。
2. 刷新页面，等待约 2 秒出现助手面板，默认状态为“等待开始”。
3. 输入本轮质检数量，点击“开始审核”。需要中断时点击“停止审核”。

线号仍检查 4 位数字格式；点号不再因格式不同而判错，但线点明显填反、归算编号缺失或不一致、照片和视频都缺失时仍会填写原因。无需启动审核即可自动填写原因；点击“开始审核”才会提交。手动编辑或清空不通过原因后，该记录由用户接管，脚本不会补回；若清空后仍运行自动审核，脚本会暂停并要求先填写原因。

油猴版和独立扩展版均在上一条审核确认完成后，至少等待 **4 秒**才提交下一条，通过与不通过共用此间隔。

## 视频记录停止的修复

1.6.8 用原始线号、点号及附件来源共同区分记录。同一线点的照片与视频完全替换并稳定后，也能确认上一条已切换；播放器时间、缓冲状态、poster 和归算值更新不单独作为成功信号。确认最多等待 20 秒，不等待视频播放结束或缓冲完成。仍未确认时停止且不自动重复点击。

已安装独立扩展的用户，请用新版覆盖原加载目录，在扩展管理页重新加载并刷新质检页面，确认面板显示 **V1.6.8**。油猴用户重新安装脚本或导入更新后的油猴 ZIP。

## 面板不显示时

- 独立扩展没有成功加载：确认选择的目录直接包含 `manifest.json`，而不是 ZIP 文件或外层目录。
- 独立扩展已加载但页面没有面板：确认扩展已启用、已获得 `www.giseis.com` 网站访问权限，并刷新原先打开的质检页面。
- 独立扩展文件更新后没有生效：在扩展管理页重新加载扩展，再刷新质检页面。
- 油猴菜单提示“篡改猴没有访问此页面的权限”：在浏览器扩展详情中授予 `www.giseis.com` 网站访问权限，并刷新质检页面。
- 油猴管理面板的版本列仍是 1.6.4、1.6.5、1.6.6 或 1.6.7：重新安装／导入上面的 1.6.8 更新。更早版本未匹配 `/html/M_CHK/Q_Check_Survey.html`。
- 管理面板找不到脚本：在当前浏览器和当前用户配置中完成脚本安装。
- 打开的是 GitHub、登录页面或 `/dashboard/workplace` 工作台：在实际质检页面或其匹配的 iframe 内检查助手是否出现。
- 以上设置正确仍不显示：提供完整质检地址、安装方式、版本（扩展管理页或油猴管理面板）及该页面 F12 控制台的报错，便于继续定位。

## 开发者构建扩展安装包

修改用户脚本后，在项目根目录运行：

```powershell
node tools/build-extension.mjs
```

构建脚本同步 `browser_extension` 中的程序和版本信息，并生成 `dist/GISeis_测量质检助手_浏览器扩展_V1.6.8.zip`。普通使用者只需解压安装包，不需要安装 Node.js 或运行构建命令。

扩展内容脚本运行在浏览器的隔离上下文中。开发者查看 `window.GISeisQC` 调试接口时，需要在质检页面 DevTools 控制台的执行上下文下拉框中选择本扩展；仅在普通网页上下文查询不到该变量，不能据此判断扩展未运行。父子审核页面都符合匹配规则时，由可访问的匹配祖先创建面板并读取其下的同源 iframe，避免重复启动。

本机已安装 Chrome 和 Edge 时，可运行浏览器兼容性检查：

```powershell
node tools/test-extension.mjs
# 仅检查其中一个浏览器：
node tools/test-extension.mjs --browser=edge
```

测试只使用临时未登录浏览器和拦截生成的模拟质检页面，验证扩展加载、页面按钮事件、手动原因编辑和 iframe 等场景；不会提交真实 GISeis 审核记录。截图与结果保存在 `.tmp/extension-tests`，不进入分发安装包。

审核规则、参数和实现细节见 [技术文档](GISeis_测量质检助手_V1.6.4_技术文档.md)。
