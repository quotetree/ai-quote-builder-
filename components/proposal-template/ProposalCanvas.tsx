"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { alignBox, resizeWidth, nudgeDelta } from "./alignment";
import { ProposalRecipient, ResizeHandle, TemplatePage } from "./proposalTemplateTypes";
import { QuoteWithProfile } from "./QuoteBlock";
import ProposalPage, {
  PAGE_HEIGHT,
  PAGE_SCALE,
  PAGE_WIDTH,
} from "./ProposalPage";
import ProposalPageSeparator from "./ProposalPageSeparator";

interface DragState {
  before: TemplatePage[];
  page: number;
  startX: number;
  startY: number;
  moved: boolean;
  elementId: string;
}

interface ResizeState {
  before: TemplatePage[];
  page: number;
  moved: boolean;
  elementId: string;
  handle: ResizeHandle;
  startClientX: number;
  startClientY: number;
  startEl: { x: number; y: number; w: number; h: number; elementType?: string };
}

interface ProposalCanvasProps {
  scale?: number;
  pages: TemplatePage[];
  activePageIndex: number;
  selectedElementId: string | null;
  isReadOnly?: boolean;
  overflowedElementIds?: Set<string>;
  onAddToNextPage?: (elementId: string) => void;
  onSelectElement: (id: string) => void;
  onDeselectElement: () => void;
  onMoveElement: (elementId: string, dx: number, dy: number, pageIndex: number, absolute?: boolean) => void;
  onCommitMove: (elementId: string, pageIndex: number, before: TemplatePage[]) => void;
  onResizeElement: (id: string, w: number, h: number, x: number, y: number, pageIndex: number) => void;
  onCommitResize: (id: string, pageIndex: number, before: TemplatePage[]) => void;
  onAlignImage: (id: string, targetX: number) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onContentChange: (id: string, content: string) => void;
  onFieldFontSize?: (id: string, size: number) => void;
  onCustomVarSync?: (variableName: string, content: string) => void;
  onHeightChange: (id: string, height: number) => void;
  onInsertAfter: (id: string, anchorX: number, anchorY: number) => void;
  onRequestAddElement?: (anchorX: number, anchorY: number) => void;
  /** Called when any page is clicked so the modal can sync activePageIndex */
  onSetActivePage?: (pageIndex: number) => void;
  onVariableNameChange?: (id: string, name: string) => void;
  onInsertPage: (atIndex: number) => void;
  onDuplicatePage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onUploadFile?: (atIndex: number, files: FileList) => void;
  recipients?: ProposalRecipient[];
  onChangeQuote?: (elementId: string) => void;
  quoteDataMap?: Record<string, QuoteWithProfile>;
  onAddQuotePage?: (atIndex: number) => void;
  onChangeQuotePage?: (pageIndex: number, currentQuoteId: string) => void;
}

export default function ProposalCanvas({
  pages,
  scale = PAGE_SCALE,
  activePageIndex,
  selectedElementId,
  isReadOnly = false,
  overflowedElementIds,
  onAddToNextPage,
  onSelectElement,
  onDeselectElement,
  onMoveElement,
  onCommitMove,
  onResizeElement,
  onCommitResize,
  onAlignImage,
  onDuplicateElement,
  onDeleteElement,
  onContentChange,
  onFieldFontSize,
  onCustomVarSync,
  onHeightChange,
  onInsertAfter,
  onRequestAddElement,
  onSetActivePage,
  onVariableNameChange,
  onInsertPage,
  onDuplicatePage,
  onDeletePage,
  onUploadFile,
  recipients = [],
  onChangeQuote,
  quoteDataMap,
  onAddQuotePage,
  onChangeQuotePage,
}: ProposalCanvasProps) {
  const dragRef = useRef<DragState | null>(null);
  const [guides, setGuides] = useState<{ page: number; vertical?: number; horizontal?: number }>();
  const resizeDragRef = useRef<ResizeState | null>(null);
  // One ref per page — used to scroll the canvas to the active page
  const pageRefsMap = useRef<Map<number, HTMLDivElement | null>>(new Map());

  const handleMoveStart = useCallback(
    (elementId: string, startX: number, startY: number) => {
      const page = pages.findIndex((p) => p.elements.some((el) => el.id === elementId));
      if (page >= 0) dragRef.current = { elementId, page, startX, startY, before: pages, moved: false };
    }, [pages]
  );

  const handleResizeStart = useCallback(
    (
      elementId: string,
      handle: ResizeHandle,
      clientX: number,
      clientY: number,
      startEl: { x: number; y: number; w: number; h: number }
    ) => {
      const page = pages.findIndex((p) => p.elements.some((el) => el.id === elementId));
      if (page >= 0) resizeDragRef.current = { elementId, handle, startClientX: clientX, startClientY: clientY, startEl, before: pages, page, moved: false };
    },
    [pages]
  );

  // Scroll to the active page whenever it changes (e.g. clicked from field manager)
  useEffect(() => {
    const el = pageRefsMap.current.get(activePageIndex);
    if (el && !dragRef.current && !resizeDragRef.current) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [activePageIndex]);

  // After the page scrolls, bring the selected element into view within the canvas.
  // Runs after selectedElementId changes (e.g. field manager click) with a short
  // delay so the page-level scroll above can settle first.
  useEffect(() => {
    if (!selectedElementId) return;
    const timer = setTimeout(() => {
      if (dragRef.current || resizeDragRef.current) return;
      const el = document.querySelector(`[data-element-id="${selectedElementId}"]`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 120);
    return () => clearTimeout(timer);
  }, [selectedElementId]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      // --- Move ---
      const drag = dragRef.current;
      if (drag) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) < 2) return;
        const page = drag.before[drag.page];
        const box = page.elements.find((item) => item.id === drag.elementId)!;
        const target = alignBox(box, page.elements, PAGE_WIDTH, page.pageHeight ?? PAGE_HEIGHT,
          dx / scale, dy / scale, scale, e.altKey, e.shiftKey);
        drag.moved = true;
        setGuides({ page: drag.page, vertical: target.vertical, horizontal: target.horizontal });
        onMoveElement(box.id, target.x, target.y, drag.page, true);
      }
      if (resizeDragRef.current) {
        const gesture = resizeDragRef.current;
        const { elementId, handle, startClientX, startClientY, startEl } = gesture;
        const rawDx = (e.clientX - startClientX) / scale;
        const rawDy = (e.clientY - startClientY) / scale;
        gesture.moved = true;
        if (startEl.elementType === "text" || startEl.elementType === "custom_variable") {
          const { x, w } = resizeWidth(startEl, handle === "nw" || handle === "sw" || handle === "w", rawDx, PAGE_WIDTH);
          let y = startEl.y;
          let h = startEl.h;
          if (startEl.elementType === "custom_variable" && handle !== "w" && handle !== "e") {
            const top = handle === "nw" || handle === "ne";
            const floor = (gesture.before[gesture.page].pageHeight ?? PAGE_HEIGHT) - 40;
            h = Math.min(top ? y + h - 32 : floor - y, Math.max(16, Math.round(h + (top ? -rawDy : rawDy))));
            if (top) y += startEl.h - h;
          }
          onResizeElement(elementId, w, h, x, y, gesture.page);
          return;
        }
        const freeResize = startEl.elementType !== "image";

        let newW: number;
        let newH: number;
        let newX = startEl.x;
        let newY = startEl.y;

        if (freeResize) {
          // Free-form: width and height resize independently
          newW = (handle === "sw" || handle === "nw")
            ? Math.max(40, startEl.w - rawDx)
            : Math.max(40, startEl.w + rawDx);
          newH = (handle === "nw" || handle === "ne")
            ? Math.max(20, startEl.h - rawDy)
            : Math.max(20, startEl.h + rawDy);
          if (handle === "sw" || handle === "nw") newX = startEl.x + startEl.w - newW;
          if (handle === "nw" || handle === "ne") newY = startEl.y + startEl.h - newH;
        } else {
          // Aspect-ratio locked (images): use horizontal axis as primary
          const ratio = startEl.h > 0 ? startEl.w / startEl.h : 1;
          const delta = (handle === "sw" || handle === "nw") ? -rawDx : rawDx;
          newW = Math.max(40, startEl.w + delta);
          newH = newW / ratio;
          if (handle === "sw" || handle === "nw") newX = startEl.x + startEl.w - newW;
          if (handle === "nw" || handle === "ne") newY = startEl.y + startEl.h - newH;
        }

        onResizeElement(elementId, newW, newH, Math.max(0, newX), Math.max(0, newY), gesture.page);
      }
    };

    const onMouseUp = () => {
      const drag = dragRef.current;
      const resize = resizeDragRef.current;
      if (drag?.moved) onCommitMove(drag.elementId, drag.page, drag.before);
      if (resize?.moved) onCommitResize(resize.elementId, resize.page, resize.before);
      dragRef.current = resizeDragRef.current = null;
      setGuides(undefined);
    };

    window.addEventListener("blur", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("blur", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [scale, activePageIndex, onMoveElement, onCommitMove, onResizeElement, onCommitResize]);

  return (
    <div
      onKeyDown={(event) => {
        if (isReadOnly || !selectedElementId || event.metaKey || event.ctrlKey || event.altKey) return;
        const target = event.target as HTMLElement;
        if (event.key === "Escape" && target.isContentEditable) {
          target.closest("[data-element-id]")?.querySelector<HTMLButtonElement>("[data-move]")?.focus();
          return;
        }
        if (!target.closest("[data-move]") || event.nativeEvent.isComposing || dragRef.current || resizeDragRef.current) return;
        const delta = nudgeDelta(event.key, event.shiftKey);
        if (!delta) return;
        const pageIndex = pages.findIndex(page => page.elements.some(el => el.id === selectedElementId));
        if (pageIndex < 0 || target.closest("[data-element-id]")?.getAttribute("data-element-id") !== selectedElementId) return;
        event.preventDefault();
        event.stopPropagation();
        onMoveElement(selectedElementId, delta.dx, delta.dy, pageIndex);
        onCommitMove(selectedElementId, pageIndex, pages);
      }}
      className="flex-1 overflow-auto bg-gray-100 flex flex-col py-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDeselectElement();
      }}
    >
      {pages.map((page, idx) => (
        <div
          key={page.id}
          ref={(el) => { pageRefsMap.current.set(idx, el); }}
        >
          {/* Separator above every page (including the first) */}
          {!isReadOnly ? (
            <ProposalPageSeparator
              insertAtIndex={idx}
              managePageIndex={idx}
              onInsertBlankPage={onInsertPage}
              onDuplicatePage={onDuplicatePage}
              onDeletePage={onDeletePage}
              onUploadFile={onUploadFile}
              onAddQuotePage={onAddQuotePage}
              managedPageQuoteId={pages[idx]?.quoteId}
              onChangeQuotePage={onChangeQuotePage}
            />
          ) : (
            /* Read-only page break — visible gap + page label (skip above page 1) */
            <div
              className={`flex items-center bg-gray-100 px-5 ${
                idx === 0 ? "h-4" : "h-10"
              }`}
            >
              {idx > 0 && (
                <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest">
                  Page {idx + 1}
                </span>
              )}
            </div>
          )}

          {/* Page wrapper — sized to visual dimensions so no dead space below */}
          {(() => {
            const ph  = page.pageHeight ?? PAGE_HEIGHT;
            const pvh = Math.round(ph * scale);

            // ── Background-image pages (uploaded images / PDF pages) ──────────
            // width=100% + height=auto preserves aspect ratio — no distortion,
            // no fixed height, separator appears flush below the image.
            if (page.backgroundImage) {
              const isActiveBgPage = idx === activePageIndex;
              return (
                <div
                  className="mx-auto shadow-lg relative bg-white"
                  style={{ width: Math.round(PAGE_WIDTH * scale) }}
                  onMouseDown={() => {
                    if (!isReadOnly) onSetActivePage?.(idx);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={page.backgroundImage}
                    alt=""
                    draggable={false}
                    style={{
                      display: "block",
                      width: "100%",
                      height: "auto",
                      pointerEvents: "none",
                      userSelect: "none",
                    }}
                  />

                  {/* Active-page highlight ring (matches normal page selection feel) */}
                  {isActiveBgPage && !isReadOnly && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ outline: "2px solid #3b82f6", outlineOffset: -2, zIndex: 10 }}
                    />
                  )}

                  {/* "Add element" button — always visible on the imported page when active or empty */}
                  {!isReadOnly && page.elements.length === 0 && (
                    <div className="absolute inset-x-0 top-0 flex justify-center pt-3 z-20">
                      <button
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetActivePage?.(idx);
                          const rect = e.currentTarget.getBoundingClientRect();
                          onRequestAddElement?.(rect.left + rect.width / 2, rect.top);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white/90 hover:bg-white text-gray-800 text-sm font-medium rounded-lg shadow transition-colors select-none border border-gray-200"
                      >
                        <svg width="15" height="15" viewBox="0 0 15 15" fill="none"><path d="M7.5 1v13M1 7.5h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                        Add element
                      </button>
                    </div>
                  )}

                  {/* Overlay elements (text boxes, signatures, etc.) scaled to PAGE_SCALE */}
                  {page.elements.length > 0 && (
                    <div
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: PAGE_WIDTH,
                        height: ph,
                        transform: `scale(${scale})`,
                        transformOrigin: "top left",
                        pointerEvents: isReadOnly ? "none" : "auto",
                      }}
                    >
                      <ProposalPage guides={guides?.page === idx ? guides : undefined}
                        page={page}
                        pageIndex={idx}
                        isActive={isActiveBgPage}
                        isReadOnly={isReadOnly}
                        pageHeight={ph}
                        transparent
                        selectedElementId={selectedElementId}
                        overflowedElementIds={overflowedElementIds}
                        onAddToNextPage={onAddToNextPage}
                        onSelectElement={(id) => { onSetActivePage?.(idx); onSelectElement(id); }}
                        onDeselect={onDeselectElement}
                        onMoveStart={handleMoveStart}
                        onResizeStart={handleResizeStart}
                        onAlignImage={onAlignImage}
                        onDuplicateElement={onDuplicateElement}
                        onDeleteElement={onDeleteElement}
                        onContentChange={onContentChange}
                        onFieldFontSize={onFieldFontSize}
                        onCustomVarSync={onCustomVarSync}
                        onHeightChange={onHeightChange}
                        onInsertAfter={onInsertAfter}
                        onVariableNameChange={onVariableNameChange}
                        recipients={recipients}
                        onChangeQuote={onChangeQuote}
                        quoteDataMap={quoteDataMap}
                        onRequestAddElement={(x: number, y: number) => {
                          onSetActivePage?.(idx);
                          onRequestAddElement?.(x, y);
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            }

            // ── Normal pages — keep the existing scale-transform approach ─────
            return (
              <div
                className="mx-auto overflow-visible"
                style={{ width: Math.round(PAGE_WIDTH * scale), height: pvh }}
              >
                <div
                  style={{
                    width: PAGE_WIDTH,
                    height: ph,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                  }}
                >
                  <ProposalPage guides={guides?.page === idx ? guides : undefined}
                    page={page}
                    pageIndex={idx}
                    isActive={idx === activePageIndex}
                    isReadOnly={isReadOnly}
                    pageHeight={ph}
                    selectedElementId={selectedElementId}
                    overflowedElementIds={overflowedElementIds}
                    onAddToNextPage={onAddToNextPage}
                    onSelectElement={(id) => { onSetActivePage?.(idx); onSelectElement(id); }}
                    onDeselect={onDeselectElement}
                    onMoveStart={handleMoveStart}
                    onResizeStart={handleResizeStart}
                    onAlignImage={onAlignImage}
                    onDuplicateElement={onDuplicateElement}
                    onDeleteElement={onDeleteElement}
                    onContentChange={onContentChange}
                    onFieldFontSize={onFieldFontSize}
                    onCustomVarSync={onCustomVarSync}
                    onHeightChange={onHeightChange}
                    onInsertAfter={onInsertAfter}
                    onVariableNameChange={onVariableNameChange}
                    recipients={recipients}
                    onChangeQuote={onChangeQuote}
                    quoteDataMap={quoteDataMap}
                    onRequestAddElement={(x: number, y: number) => {
                      onSetActivePage?.(idx);
                      onRequestAddElement?.(x, y);
                    }}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      ))}

      {/* Bottom gap in read-only mode */}
      {isReadOnly && <div className="h-4 bg-gray-100" />}

      {/* Bottom separator — no page label since there is no page below */}
      {!isReadOnly && pages.length > 0 && (
          <ProposalPageSeparator
            insertAtIndex={pages.length}
            managePageIndex={pages.length - 1}
            isBottom
            onInsertBlankPage={onInsertPage}
            onDuplicatePage={onDuplicatePage}
            onDeletePage={onDeletePage}
            onUploadFile={onUploadFile}
            onAddQuotePage={onAddQuotePage}
            managedPageQuoteId={pages[pages.length - 1]?.quoteId}
            onChangeQuotePage={onChangeQuotePage}
          />
      )}
    </div>
  );
}
