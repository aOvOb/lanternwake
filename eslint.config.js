// ESLint 설정(개발 도구. 배포 파일이 아니다). REFACTOR-ESM.md 4.1, 6장 R0.
// R0 단계: 지금 코드(IIFE + window.LW, 일반 script)가 오류 0으로 통과하는 수준만 켠다.
// R2에서 no-var, prefer-const를 켰다. 이후 R5c에 sourceType을 module로 바꾸고 전역 LW를 지운다.
'use strict';

// 브라우저 전역: 외부 패키지(globals) 없이 코드가 쓰는 것만 적는다. 빠졌으면 no-undef가 알려 준다.
const browser = [
  'window', 'document', 'navigator', 'location', 'history', 'localStorage', 'screen', 'console',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'fetch', 'AbortController', 'URLSearchParams', 'URL', 'Image', 'Audio', 'AudioContext', 'webkitAudioContext', 'Blob',
  'Event', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'ResizeObserver', 'matchMedia', 'crypto', 'caches', 'self',
  'Float32Array', 'Float64Array', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Uint32Array', 'Int8Array', 'Int16Array', 'Int32Array',
  'OffscreenCanvas', 'ImageData', 'Path2D', 'TextEncoder', 'TextDecoder', 'FontFace', 'getComputedStyle', 'requestIdleCallback',
  'MediaQueryList', 'Notification', 'alert', 'confirm', 'prompt', 'atob', 'btoa', 'structuredClone', 'queueMicrotask', 'devicePixelRatio', 'isSecureContext', 'DOMMatrix'
];

module.exports = [
  { ignores: ['node_modules/**', 'server/**', 'tools/**', 'deploy/**', 'docs/**', 'img/**', 'icons/**', 'sw.js', 'js/art/engrave.js'] },
  {
    files: ['js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: Object.assign(
        Object.fromEntries(browser.map((n) => [n, 'readonly'])),
        { LW: 'writable' }     // js/config.js가 window.LW로 만든다
      )
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-undef': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      // 드문 분기에서만 터지는 런타임 오류를 미리 막는다(R1-R3 리뷰 권장)
      'no-const-assign': 'error',
      'no-case-declarations': 'error',
      'no-use-before-define': ['error', { functions: false, variables: false }],
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }]
    }
  },
  {
    // spawner.js는 R1 이름 바꾸기 외에는 손대지 않기로 해서 var를 그대로 둔다(REFACTOR-ESM.md 8장). 이 파일만 no-var를 끈다.
    files: ['js/systems/spawner.js'],
    rules: { 'no-var': 'off' }
  }
];
