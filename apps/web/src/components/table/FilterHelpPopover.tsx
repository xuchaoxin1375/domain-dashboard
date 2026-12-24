import { Icon } from "../../lib/icons.js";

export function FilterHelpPopover({ onClose }: { onClose: () => void }) {
  return (
    <div className="filter-help-pop" role="dialog" aria-label="操作说明">
      <div className="filter-help-head">
        <strong>操作说明</strong>
        <button
          className="filter-help-close"
          type="button"
          aria-label="关闭操作说明"
          title="关闭操作说明"
          onClick={onClose}
        >
          <Icon name="x" size={12} />
        </button>
      </div>
      <p>
        悬停或键盘聚焦条目可点「仅看此项」，把当前字段收窄为该值；窄屏向左滑动条目，或按 Tab
        聚焦该操作。
      </p>
      <p>
        全选、反选、重复项和唯一项只作用于当前搜索可见选项：重复项为出现次数大于 1
        的值，唯一项为出现次数等于 1 的值。
      </p>
      <p>「原序」保留字段默认顺序；名称与计数排序再次点击可反转方向。</p>
    </div>
  );
}
