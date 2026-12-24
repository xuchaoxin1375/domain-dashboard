/** 切换单个值并按给定选项顺序规范化；取消最后一个值后返回 undefined 以删除 URL 参数。 */
export function toggleOrderedFilterValue(
  current: readonly string[] | undefined,
  value: string,
  order: readonly string[],
): string[] | undefined {
  const next = new Set(current ?? []);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return normalizeOrderedFilterValues([...next], order);
}

/** 按选项顺序规范化选中值并去重；空集合返回 undefined 以删除 URL 参数。 */
export function normalizeOrderedFilterValues(
  values: readonly string[] | undefined,
  order: readonly string[],
): string[] | undefined {
  const present = new Set(values ?? []);
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const candidate of order) {
    if (present.has(candidate) && !seen.has(candidate)) {
      ordered.push(candidate);
      seen.add(candidate);
    }
  }
  for (const candidate of values ?? []) {
    if (present.has(candidate) && !seen.has(candidate)) {
      ordered.push(candidate);
      seen.add(candidate);
    }
  }
  return ordered.length > 0 ? ordered : undefined;
}

export function summarizeFilterValues(
  labels: readonly string[],
  limit = 2,
): { text: string; title: string } {
  const title = labels.join("、");
  if (labels.length <= limit) return { text: title, title };
  return { text: `${labels.slice(0, limit).join("、")} 等 ${labels.length} 项`, title };
}
