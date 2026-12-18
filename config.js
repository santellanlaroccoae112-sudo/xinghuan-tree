'use strict';
(() => {
  window.STAR_RING_CONFIG = {
    apiBase: 'https://nryhbevmhncqjuwrsvsc.supabase.co/functions/v1/gifts',
    maxCipherBytes: 8 * 1024 * 1024,
    ttlDays: 30,
    repoName: 'xinghuan-tree',
    repoUrl: 'https://github.com/santellanlaroccoae112-sudo/xinghuan-tree',
    doubaoZipUrl: 'https://github.com/santellanlaroccoae112-sudo/xinghuan-tree/releases/latest/download/xinghuan-doubao-workshop.zip'
  };

  const query = new URLSearchParams(location.search);
  // 在页面内容解析前切换身份，避免收礼人看到制作表单。
  if (query.has('g') && document.body) document.body.className = 'view loading';
  if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
    const raw = query.get('api') || '';
    if (/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/?$/.test(raw)) {
      try {
        const url = new URL(raw);
        if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
          window.STAR_RING_CONFIG.apiBase = url.origin;
        }
      } catch { /* 端口无效，保留原配置 */ }
    }
  }
})();
