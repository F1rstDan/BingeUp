import { afterEach, describe, expect, it } from 'vitest';
import { appendContentHost, contentSurfaceRoot, followFullscreen } from '@/content/ui-surface';

function setFullscreenElement(element: Element | null): void {
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    value: element,
  });
}

afterEach(() => {
  Reflect.deleteProperty(document, 'fullscreenElement');
  document.querySelectorAll('[data-test-ui-surface]').forEach((element) => element.remove());
});

describe('内容脚本界面宿主', () => {
  it('优先挂载到非视频全屏容器', () => {
    const fullscreen = document.createElement('div');
    document.body.appendChild(fullscreen);
    setFullscreenElement(fullscreen);
    const host = document.createElement('div');
    host.dataset.testUiSurface = '';

    expect(contentSurfaceRoot()).toBe(fullscreen);
    appendContentHost(host);
    expect(host.parentElement).toBe(fullscreen);
  });

  it('全屏元素是视频时回退到文档根节点', () => {
    const video = document.createElement('video');
    document.body.appendChild(video);
    setFullscreenElement(video);

    expect(contentSurfaceRoot()).toBe(document.documentElement);
  });

  it('全屏切换时迁移宿主并在停止后解除监听', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    setFullscreenElement(first);
    const host = document.createElement('div');
    host.dataset.testUiSurface = '';
    appendContentHost(host);
    const stop = followFullscreen(host);

    setFullscreenElement(second);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(host.parentElement).toBe(second);

    stop();
    setFullscreenElement(first);
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(host.parentElement).toBe(second);
  });
});
