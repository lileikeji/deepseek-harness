// 在进程启动最早阶段预加载 sharp 的 CJS 入口，
// 避免 Node 24 + sharp 0.35 在 web 启动时 ERR_DLOPEN_FAILED。
// 路径动态查找，防止 sharp 版本升级后硬编码路径失效。
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = 'E:/deepseek-harness';

function findSharpDir() {
  const candidates = [
    path.join(projectRoot, 'node_modules', 'sharp'),
    path.join(projectRoot, 'node_modules', '.pnpm', 'node_modules', 'sharp'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const pnpmDir = path.join(projectRoot, 'node_modules', '.pnpm');
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (!entry.startsWith('sharp@')) continue;
      const p = path.join(pnpmDir, entry, 'node_modules', 'sharp');
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const sharpDir = findSharpDir();
if (!sharpDir) {
  console.error('[preload-sharp] 未找到 sharp，跳过预加载（web 可能随后报 ERR_DLOPEN_FAILED）');
} else {
  try {
    require(path.join(sharpDir, 'dist', 'index.cjs'));
  } catch (error) {
    console.error('[preload-sharp] 预加载失败：', error.message);
  }
}
