import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 筛选面板内层浮层（导出菜单 / 操作说明）状态与 Esc / 点外关闭：
 * 打开一个关闭另一个；Esc 与点外只关闭内层并回焦对应触发按钮，不关闭筛选面板本身。
 */
export function useFilterPanelOverlays() {
  const [exportOpen, setExportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const helpButtonRef = useRef<HTMLButtonElement>(null);

  const closeExport = useCallback((focus = false) => {
    setExportOpen(false);
    if (focus) {
      window.requestAnimationFrame(() => exportButtonRef.current?.focus());
    }
  }, []);

  const closeHelp = useCallback((focus = false) => {
    setHelpOpen(false);
    if (focus) {
      window.requestAnimationFrame(() => helpButtonRef.current?.focus());
    }
  }, []);

  const closeOverlays = useCallback(() => {
    setExportOpen(false);
    setHelpOpen(false);
  }, []);

  const toggleExport = useCallback(() => {
    setHelpOpen(false);
    setExportOpen((open) => !open);
  }, []);

  const toggleHelp = useCallback(() => {
    setExportOpen(false);
    setHelpOpen((open) => !open);
  }, []);

  const handleInnerEscape = useCallback((): boolean => {
    if (exportOpen) {
      closeExport(true);
      return true;
    }
    if (helpOpen) {
      closeHelp(true);
      return true;
    }
    return false;
  }, [closeExport, closeHelp, exportOpen, helpOpen]);

  const handleInnerEscapeRef = useRef(handleInnerEscape);
  handleInnerEscapeRef.current = handleInnerEscape;

  useEffect(() => {
    if (!exportOpen && !helpOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        exportOpen &&
        !target.closest(".filter-export-menu") &&
        !target.closest('[data-filter-action="export-toggle"]')
      ) {
        setExportOpen(false);
      }
      if (
        helpOpen &&
        !target.closest(".filter-help-pop") &&
        !target.closest('[data-filter-action="toggle-help"]')
      ) {
        setHelpOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      if (handleInnerEscapeRef.current()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [exportOpen, helpOpen]);

  return {
    exportOpen,
    helpOpen,
    exportButtonRef,
    helpButtonRef,
    toggleExport,
    toggleHelp,
    closeExport,
    closeHelp,
    closeOverlays,
    handleInnerEscape,
  };
}
