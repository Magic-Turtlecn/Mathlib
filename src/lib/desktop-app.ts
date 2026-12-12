/**
 * 桌面壳（packaging/desktop）通过 desktop-preload.js 向网页注入的桥接接口 window.mathlibDesktop。
 * 在普通浏览器环境中不存在，调用前通过 getDesktopAppBridge() 判断。
 */
export interface DesktopAppBridge {
    isDesktop: boolean;
    checkForUpdates(): Promise<void> | void;
}

type WindowWithDesktopBridge = Window & {
    mathlibDesktop?: DesktopAppBridge;
};

export function getDesktopAppBridge(): DesktopAppBridge | null {
    if (typeof window === 'undefined') return null;
    const win = window as WindowWithDesktopBridge;
    return win.mathlibDesktop?.isDesktop ? win.mathlibDesktop : null;
}
