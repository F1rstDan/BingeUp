/**
 * 内容脚本界面宿主必须跟随浏览器全屏元素，否则宿主页进入 Top Layer 后，
 * 挂在地文档根节点上的遮罩和提示会被全屏画面完全盖住。
 */
export function contentSurfaceRoot(): HTMLElement {
  const fullscreen = document.fullscreenElement;
  if (fullscreen instanceof HTMLElement && fullscreen.tagName !== 'VIDEO') {
    return fullscreen;
  }
  return document.documentElement;
}

export function appendContentHost(host: HTMLElement): void {
  contentSurfaceRoot().appendChild(host);
}

export function followFullscreen(host: HTMLElement, onChange?: () => void): () => void {
  const handleFullscreenChange = (): void => {
    const root = contentSurfaceRoot();
    if (host.parentNode !== root) {
      root.appendChild(host);
      onChange?.();
    }
  };
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
}
