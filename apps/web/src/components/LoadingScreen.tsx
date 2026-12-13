import { Icon } from "../lib/icons.js";

export function LoadingScreen({ label = "正在加载…" }: { label?: string }) {
  return (
    <div className="loader-screen">
      <Icon name="loader" size={18} className="spin" />
      {label}
    </div>
  );
}
