import { CalendarPlus, Compass } from 'lucide-react';
import type { IcsUrlInfo } from '../api';

interface IosCalendarSubscribeBannerProps {
  ics: IcsUrlInfo;
}

/**
 * iOS-only one-tap Apple Calendar subscription CTA & browser-environment guidance.
 * Renders nothing on non-iOS devices so desktop/Android layouts stay unchanged.
 */
export function IosCalendarSubscribeBanner({ ics }: IosCalendarSubscribeBannerProps) {
  if (!ics.isIos || ics.isLocalhost) return null;

  const deviceLabel = ics.isIpad ? 'iPad' : 'iPhone';

  if (ics.isIosInAppBrowser) {
    return (
      <div className="rounded-xl border border-[#FF9500]/30 bg-[#FF9500]/10 px-3 py-2.5 flex items-start gap-2 text-xs text-[#9A4E00] leading-relaxed">
        <Compass className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" strokeWidth={1.8} />
        <div className="min-w-0">
          <div className="font-semibold text-[#7C3A00]">
            当前为应用内置浏览器，系统会拦截一键拉起日历
          </div>
          <p className="mt-0.5">
            请点右上角「···」选择「在默认浏览器（Safari）中打开」，即可一键订阅到 {deviceLabel}{' '}
            日历；或直接复制下方地址手动粘贴。
          </p>
        </div>
      </div>
    );
  }

  if (!ics.isHttps) {
    return (
      <div className="rounded-xl border border-[#FF9500]/25 bg-[#FF9500]/10 px-3 py-2 text-xs text-[#9A4E00] leading-relaxed">
        提示：当前通过 HTTP 访问，{deviceLabel} 一键拉起订阅需使用 HTTPS
        域名；可先复制下方地址到系统日历手动添加，或下载 .ics 导入。
      </div>
    );
  }

  if (!ics.canOneTapIosSubscribe) return null;

  return (
    <div className="rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.05] p-3 space-y-2">
      <a
        href={ics.webcalUrl}
        className="btn-md btn-primary w-full justify-center no-underline"
      >
        <CalendarPlus className="w-4 h-4 shrink-0" strokeWidth={1.9} />
        <span>一键拉起 {deviceLabel} 日历订阅</span>
      </a>
      <p className="text-[11.5px] text-[#3A3A3C] leading-relaxed">
        {ics.hasCustomPort
          ? '点击后将唤起苹果「日历」确认订阅，已申报归档自动停催；若因当前自定义端口未能自动拉起，请点击下方「复制地址」并在日历 App 中手动粘贴。'
          : '点击后将直接唤起苹果「日历」确认订阅，后续征期变动与已申报归档停催自动同步。'}
      </p>
    </div>
  );
}
