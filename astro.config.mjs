import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { percentInlineMath } from './src/lib/micromark-percent-math.mjs';

// 行内数学用 %%…%%：不会跟“$0.018”这类美元金额冲突，
// 也能避免被 MDX 的 {} 或强调 _ 拆开，整个当“数学原文”交给 rehype-katex。
// 独立成行的大公式仍用 $$…$$。
function remarkPercentInline() {
  const data = this.data();
  data.micromarkExtensions ||= [];
  data.micromarkExtensions.push(percentInlineMath());
  return () => {};
}

// 把正文 markdown 表格包一层 .ai-table-wrap：超宽时可横向滚动（组件内的表格是组件渲染的，不在 AST 里，不受影响）
function rehypeWrapTables() {
  const walk = (node) => {
    if (!node.children) return;
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (child.type === 'element' && child.tagName === 'table') {
        node.children[i] = {
          type: 'element',
          tagName: 'div',
          properties: { className: ['ai-table-wrap'] },
          children: [child],
        };
      } else {
        walk(child);
      }
    }
  };
  return (tree) => walk(tree);
}

export default defineConfig({
  integrations: [mdx()],
  server: { port: 4321 },
  markdown: {
    // 让 **加粗** 紧挨中文标点时也能生效
    // remarkMath 只启用 $$…$$ 块级公式，禁用单个 $ 行内公式，避免与“$0.018”这类美元金额冲突
    remarkPlugins: [remarkCjkFriendly, [remarkMath, { singleDollarTextMath: false }], remarkPercentInline],
    rehypePlugins: [rehypeKatex, rehypeWrapTables],
    shikiConfig: { theme: 'github-light' },
  },
  vite: {
    // 文章从课程目录下的 tinylm/tinylm.json 读取数字（在 site/ 之外）
    server: {
      fs: { allow: ['..'] },
      // dev 时把 /api/* 和 /admin* 代理到本地的运营后台，无需手动切换端口即可直接访问后台
      proxy: {
        '/api': { target: 'http://localhost:8787', changeOrigin: true, xfwd: true },
        '/admin': { target: 'http://localhost:8787', changeOrigin: true, xfwd: true },
      },
    },
  },
});
