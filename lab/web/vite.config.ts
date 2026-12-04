import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 开发服务器。
 *
 * ★ 关键：用 proxy 把 /api 转发到本地 mock，而不是让浏览器直连。
 *
 * 为什么？
 *   1. 浏览器直连会被 CORS 拦（mock 没配 CORS 头），proxy 是服务端转发，没有 CORS 问题。
 *   2. 更重要：真实 API 需要 API key。**key 绝对不能出现在浏览器代码里**——
 *      你打进 bundle 的任何字符串，用户按 F12 就能看到。
 *      所以真实项目的做法一定是「浏览器 → 你自己的后端 → 模型 API」。
 *      这个 proxy 就是那个后端的最小替身。
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5273,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:39001',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
})
