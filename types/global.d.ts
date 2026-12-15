/**
 * 全局类型补充（仅供 tsc checkJs 体检，运行时不存在）。
 * - window 上挂的第三方全局：Supabase 配置 / SDK、SheetJS。
 * - elements 表是手写 getElementById 集合，tsc 只知道是 HTMLElement，
 *   表单控件的 value/disabled 等属性在这里放行，避免满屏误报。
 */
interface Window {
  SUPABASE_CONFIG?: { url?: string; anonKey?: string; calendarOrigin?: string };
  supabase?: any;
  XLSX?: any;
}

interface HTMLElement {
  value?: any;
  disabled?: boolean;
  checked?: boolean;
  autocomplete?: string;
  required?: boolean;
  type?: string;
}

interface Element {
  dataset?: DOMStringMap;
  click?: () => void;
  focus?: (options?: FocusOptions) => void;
  style?: CSSStyleDeclaration;
  offsetHeight?: number;
  offsetWidth?: number;
  offsetLeft?: number;
}

interface EventTarget {
  closest?: (selector: string) => Element | null;
}

interface Event {
  key?: string;
}
