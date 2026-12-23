# GitHub Pages 部署指南

## 步骤 1: 初始化 Git 仓库（如果还没有）

```bash
git init
git add .
git commit -m "Initial commit: Hugo notes"
```

## 步骤 2: 连接到你的 GitHub 仓库

```bash
# 添加远程仓库
git remote add origin https://github.com/ManJack1/Manjack1.github.io.git

# 推送到主分支
git branch -M main
git push -u origin main
```

## 步骤 3: 在 GitHub 上启用 Pages

1. 访问你的仓库: https://github.com/ManJack1/Manjack1.github.io
2. 点击 **Settings** (设置)
3. 在左侧菜单中点击 **Pages**
4. 在 **Source** (源) 下选择 **GitHub Actions**

## 步骤 4: 推送更改触发自动部署

每次你推送更改到 `main` 分支时，GitHub Actions 会自动：
1. 构建你的 Hugo 网站
2. 部署到 GitHub Pages

```bash
# 做出更改后
git add .
git commit -m "Update content"
git push
```

## 步骤 5: 访问你的网站

部署完成后，你的网站将在以下地址可用：
**https://manjack1.github.io/**

## 工作流程

### 发布 Markdown 笔记

运行 `hugo new content posts/my-note.md`，然后在 `content/posts/my-note.md` 中填写标题、分类和标签。保留模板生成的日期，写好后将 `draft` 改为 `false`。

```toml
+++
title = "Python 的函数参数"
date = 2026-03-24T10:00:00+08:00
categories = ["计算机科学"]
tags = ["CS61A", "python"]
draft = false
+++
```

分类适合存放学习方向，标签适合标注课程或知识点。新增分类会自动进入首页筛选和分类页。归档按发布日期分月，缺少发布日期时使用 `lastmod`。首页默认按更新时间排序。可以用 `linkTitle` 为笔记设置易读的显示标题。

正文里写 `[[CS61A-00]]` 或 `[[CS61A-00|课程环境配置]]` 即可引用已有笔记，也可以写 `[课程环境配置](CS61A-00.md)`。双括号支持文件名（省略扩展名）或唯一标题。构建后，图谱会显示引用箭头，被引用的笔记底部会列出反向链接。图谱中取消勾选「分类」和「标签」，就能单独查看正文引用。

运行 `hugo server -D` 可以在本机预览草稿。运行 `hugo --minify` 可以检查正式构建。通过 ox-hugo 写作时，记得在 Org 源文件里维护分类和标签，避免重新导出时覆盖 Markdown 中的手动修改。

### 阅读信息和访问量

新建和修改笔记后，Hugo 会在构建时通过 `layouts/partials/reading.html` 统计正文、英文单词和配图，生成字数及预计阅读时间。无需填写额外字段。算法说明见[关于页](content/about.md)。

统计数字只在文章页显示。标题下方显示字数、预计时长和阅读量，页脚显示全站访问量和访客数。

正式站点使用 `hugo.toml` 中的 `params.viewCounter` 连接[不蒜子](https://busuanzi.9420.ltd/)。`assets/js/views.js` 仅对当前页面发一次 POST，列表只在选择「阅读最多」时用 GET 查询各篇阅读量。统计按域名和固定链接区分，改名时保留文章网址可延续计数。预览、筛选、排序及图谱更新不增加阅读量。

将 `viewCounter` 设为空字符串可关闭统计。变更服务时同步更新关于页的说明。服务被拦截或没有响应时，页面会隐藏访问量，字数和预计时长仍然可见。

### 用 Emacs 写笔记

本机 Hugo 0.172.4 默认不读取 `.org` 正文。建议按 [Emacs 配置指南](EMACS-ORG-SETUP.md) 的第一种方式，在 `content-org/` 写作并用 ox-hugo 导出到 `content/posts/`。双链示例适用于导出后的 Markdown。导出时也可以让 Org 链接生成指向其他笔记的普通 Markdown 链接。

下面的直接写入方式只适用于已支持原生 Org 渲染的 Hugo 环境。

1. 在 Emacs 中创建新的 `.org` 文件:
   ```bash
   emacs content/posts/my-new-post.org
   ```

2. 添加前置信息:
   ```org
   #+TITLE: 我的新文章
   #+DATE: 2026-03-21
   #+DRAFT: false
   #+CATEGORIES: 计算机科学
   #+TAGS: hugo blogging

   * 内容开始

   在这里写你的文章内容...
   ```

3. 本地预览:
   ```bash
   hugo server -D
   ```
   访问 http://localhost:1313 查看预览

4. 提交并推送:
   ```bash
   git add .
   git commit -m "Add new post: my-new-post"
   git push
   ```

### 配置自定义域名（可选）

如果你想使用自定义域名（如 blog.example.com）：

1. 在仓库根目录创建 `static/CNAME` 文件:
   ```bash
   echo "blog.example.com" > static/CNAME
   ```

2. 在你的域名 DNS 设置中添加 CNAME 记录指向 `manjack1.github.io`

3. 在 `hugo.toml` 中更新 `baseURL`:
   ```toml
   baseURL = 'https://blog.example.com/'
   ```

## 故障排查

### 检查部署状态

1. 访问仓库的 **Actions** 标签页
2. 查看最新的工作流运行
3. 如果失败，点击查看详细日志

### 常见问题

**问题**: 网站显示 404
**解决**: 确保在 GitHub Settings > Pages 中选择了 "GitHub Actions" 作为源

**问题**: 样式没有加载
**解决**: 检查 `hugo.toml` 中的 `baseURL` 设置是否正确

**问题**: 部署失败
**解决**: 查看 Actions 日志，确保所有依赖正确安装

## 有用的命令

```bash
# 本地预览（包括草稿）
hugo server -D

# 构建生产版本
hugo --minify

# 创建新文章
hugo new posts/my-post.md

# 查看 Hugo 版本
hugo version

# 清理构建缓存
hugo --cleanDestinationDir
```

## 资源

- [Hugo 文档](https://gohugo.io/documentation/)
- [GitHub Pages 文档](https://docs.github.com/en/pages)
- [GitHub Actions 文档](https://docs.github.com/en/actions)
