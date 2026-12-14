# PDF.js 6.4.299

来源：https://github.com/mozilla/pdf.js/releases/tag/v6.4.299
许可：Apache-2.0，详见LICENSE；CMaps与字体保留其各自许可。

为了继续支持双击离线网页，将官方构建包封装为经典脚本：保留原代码，移除ES模块export/source-map声明，以本地位置替代import.meta.url。解析和渲染算法未修改，API和Worker来自同一版本。Worker源码以字符串随包保存，按需建立Blob Worker；CMaps与字体以离线字节提供。无CDN或外部数据服务。
