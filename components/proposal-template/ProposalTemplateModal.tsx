"use client";

import { fieldSize } from "./alignment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlignHorizontalJustifyCenter, AlignHorizontalJustifyStart, AlignHorizontalJustifyEnd, ArrowRight, CheckCircle2, ChevronDown, Download, ExternalLink, Eye, FileEdit, Link2, ImageIcon, Type, Plus, Save, Search, Users, X } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { useOrganizationRole } from "@/hooks/useOrganizationRole";
import { useProposalTemplate } from "@/hooks/useProposalTemplate";
import { downloadProposal } from "@/lib/proposal/downloadProposal";
import { cloneProposalPagesForQuote, ElementType, ProposalRecipient, ProposalSignatureStatus, TemplatePage, QUOTE_PLACEHOLDER_ID } from "./proposalTemplateTypes";
import ProposalPage, { PAGE_HEIGHT, PAGE_WIDTH, PAGE_SCALE } from "./ProposalPage";
import ProposalEditorToolbar from "./ProposalEditorToolbar";
import ProposalCanvas from "./ProposalCanvas";
import ProposalQuickAdd, { QuoteOption } from "./ProposalQuickAdd";
import ProposalFieldManager from "./ProposalFieldManager";
import ProposalRecipientsPanel from "./ProposalRecipientsPanel";
import ProposalShareLinkModal from "./ProposalShareLinkModal";
import ProposalGeneratorModal, { ProposalOption } from "./ProposalGeneratorModal";
import {
  STANDARD_VARIABLE_NAMES,
  clearStandardFieldContent,
  getStandardFieldValues,
  isStandardVariable,
  mergeStandardFields,
} from "@/lib/proposal/standardFields";

import { pdfRenderScale } from "@/lib/proposal/imageQuality";

type ActiveTab = "editor" | "view" | "recipients";

// ── Module-level pure async helpers (no hooks — safe to call anywhere) ────────

/**
 * Calls /api/quotes/pdf (real or mock), renders each PDF page to a PNG canvas
 * via pdf.js, and uploads to Supabase storage.  Returns the public URLs and
 * document heights so callers can build TemplatePage objects.
 */
async function uploadQuotePNGs(
  quoteId: string,
  organizationId: string,
  supabase: ReturnType<typeof createClient>,
  mock = false
): Promise<{ urls: string[]; heights: number[] }> {
  const res = await fetch("/api/quotes/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(mock ? { mock: true } : { quoteId }),
  });
  if (!res.ok) throw new Error(`PDF generation failed: ${res.statusText}`);
  const pdfBlob = await res.blob();

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const pdf = await pdfjs.getDocument({ data: await pdfBlob.arrayBuffer() }).promise;
  const numPages = pdf.numPages;

  const urls: string[] = [];
  const heights: number[] = [];
  const stamp = Date.now();

  for (let p = 1; p <= numPages; p++) {
    const pdfPage = await pdf.getPage(p);
    const baseVp = pdfPage.getViewport({ scale: 1 });
    const viewport = pdfPage.getViewport({ scale: pdfRenderScale(baseVp.width, baseVp.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await pdfPage.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), "image/png")
    );
    const filePath = `${organizationId}/${stamp}-quote-${quoteId}-p${p}.png`;
    const { error: upErr } = await supabase.storage
      .from("proposal-assets")
      .upload(filePath, blob, { contentType: "image/png", upsert: true });
    if (upErr) throw upErr;
    urls.push(supabase.storage.from("proposal-assets").getPublicUrl(filePath).data.publicUrl);
    heights.push(1056);
  }

  return { urls, heights };
}

/**
 * Replaces every run of QUOTE_PLACEHOLDER_ID pages in `pages` with real quote
 * pages (built from the supplied PNG urls / heights / metadata).
 * Pure — does not touch React state.
 */
function replacePlaceholdersInPages(
  pages: TemplatePage[],
  urls: string[],
  heights: number[],
  quoteId: string,
  quoteName: string,
  quoteNumber: string
): TemplatePage[] {
  const result: TemplatePage[] = [];
  let i = 0;
  while (i < pages.length) {
    if (pages[i].quoteId === QUOTE_PLACEHOLDER_ID) {
      urls.forEach((url, j) => {
        result.push({
          id: crypto.randomUUID(),
          elements: [],
          backgroundImage: url,
          pageHeight: heights[j],
          quoteId,
          quoteName,
          quoteNumber,
        });
      });
      // Skip all consecutive placeholder pages (multi-page placeholder runs)
      while (i < pages.length && pages[i].quoteId === QUOTE_PLACEHOLDER_ID) i++;
    } else {
      result.push(pages[i]);
      i++;
    }
  }
  return result;
}

function proposalHasContent(pages: TemplatePage[]): boolean {
  return pages.some(
    (p) =>
      Boolean(p.backgroundImage) ||
      (Array.isArray(p.elements) && p.elements.length > 0)
  );
}

export interface ProposalAutoSaveStatus {
  saving: boolean;
  saved: boolean;
}

interface ProposalTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** When true, renders inline (no fixed overlay) to fill its parent container. */
  inline?: boolean;
  /** When provided, load/save targets quote_proposals for this quote instead of proposal_templates. */
  quoteId?: string;
  /** Used as the PDF filename when downloading (no extension needed). */
  quoteName?: string;
  /** When provided, quotes from this project are loaded for the quote element picker. */
  projectId?: string;
  quoteNumber?: string;
  initialPreview?: boolean;
  /** A first project draft is a copy, never the editable organization template. */
  startFromTemplate?: boolean;
  projectAction?: React.ReactNode;
  onChooseQuote?: () => void;
  draftKey?: string;
  onCreated?: (proposalId: string) => void;
  /** Inline proposal builder: reports autosave state for the header "Saving…" / "Saved" label. */
  onAutoSaveStatusChange?: (status: ProposalAutoSaveStatus) => void;
}

const PROPOSAL_AUTOSAVE_DELAY_MS = 800;

export default function ProposalTemplateModal({
  isOpen,
  onClose,
  inline,
  quoteId,
  quoteName,
  projectId,
  quoteNumber,
  initialPreview,
  startFromTemplate,
  projectAction,
  onChooseQuote,
  draftKey,
  onCreated,
  onAutoSaveStatusChange,
}: ProposalTemplateModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const { organizationId, loading: organizationLoading } = useOrganizationRole();

  const [canvasScale, setCanvasScale] = useState(PAGE_SCALE);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialPreview ? "view" : "editor");
  // The parent updates its count on the first insert. Don't reload over the open editor.
  const [firstDraft] = useState(!!startFromTemplate);
  const draftEdited = useRef(false);
  const createdCallback = useRef(onCreated);
  createdCallback.current = onCreated;
  const [loadFailed, setLoadFailed] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [insertAfterId, setInsertAfterId] = useState<string | null>(null);
  // Standard fields (Client.Name, Client.Company, Sender.Name, Sender.Company,
  // Installation.Address) are always present and auto-filled from the project.
  const DEFAULT_CUSTOM_VARIABLES = mergeStandardFields(["Client.Email", "Project.Title", "Project.Date"]);
  const [customVariables, setCustomVariables] = useState<string[]>(DEFAULT_CUSTOM_VARIABLES);
  // Standard-field values from the current project's client details, keyed by variable name.
  const [projectFieldValues, setProjectFieldValues] = useState<Record<string, string>>({});
  // Element ids already auto-filled this session, so a user who clears a field isn't overridden.
  const autoFilledIdsRef = useRef<Set<string>>(new Set());
  // Whether the initial load from localStorage has happened yet (prevents
  // saving the default list back to storage before reading what's stored).
  const varsLoadedRef = useRef(false);
  const [quickAddAnchor, setQuickAddAnchor] = useState<{ x: number; y: number } | null>(null);
  const [commandStates, setCommandStates] = useState({
    bold: false, italic: false, underline: false,
    justifyLeft: false, justifyCenter: false, justifyRight: false,
    fontSize: 14,
  });

  // Saved selection state so font-size changes can be applied after the dropdown steals focus
  const savedRangeRef = useRef<Range | null>(null);
  const savedEditableRef = useRef<HTMLElement | null>(null);
  // Tracks which element ids have content that exceeds their page height
  const [overflowedElementIds, setOverflowedElementIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const isProjectDraft = firstDraft && !templateId;
  const [downloadingPDF, setDownloadingPDF] = useState(false);

  // E-signature recipients
  const [recipients, setRecipients] = useState<ProposalRecipient[]>([]);
  // Tracks whether recipients have been loaded from DB — skips auto-save on initial population
  const recipientsLoadedRef = useRef(false);
  // Tracks whether pages have been loaded or persisted — skips page auto-save until then
  const pagesLoadedRef = useRef(false);
  const [proposalSaving, setProposalSaving] = useState(false);
  const [proposalSaved, setProposalSaved] = useState(true);
  const autosaveReadyRef = useRef(false);
  /** JSON snapshot after load — skip autosave until content diverges from this. */
  const pristineSnapshotRef = useRef<string | null>(null);
  // Share-link modal
  const [shareLinkOpen, setShareLinkOpen] = useState(false);
  // Signature status (refreshed after links are generated or on load)
  const [signatureStatus, setSignatureStatus] = useState<ProposalSignatureStatus | null>(null);
  // Existing signer links loaded from DB (populated when a signing request has already been sent)
  const [existingSignerLinks, setExistingSignerLinks] = useState<Array<{
    email: string; name: string; firma_user_id: string; signing_url: string; signed_at?: string;
  }>>([]);
  // Completed signing: URLs stored by Firma webhook
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);
  const [auditTrailUrl, setAuditTrailUrl] = useState<string | null>(null);
  // Edit-document confirmation modal
  const [editDocumentModalOpen, setEditDocumentModalOpen] = useState(false);
  // Send / Actions dropdown open state
  const [preparingLink, setPreparingLink] = useState(false);
  const [sendDropdownOpen, setSendDropdownOpen] = useState(false);
  const sendDropdownRef = useRef<HTMLDivElement>(null);

  // Quote element: available quotes for the picker
  const [availableQuotes, setAvailableQuotes] = useState<QuoteOption[]>([]);
  // When set, shows a picker to change the quote on an existing element
  const [changeQuoteElementId, setChangeQuoteElementId] = useState<string | null>(null);
  const [changeQuoteSearch, setChangeQuoteSearch] = useState("");
  // When set, shows a picker to add a new quote page at this index
  const [addQuotePageAtIndex, setAddQuotePageAtIndex] = useState<number | null>(null);
  const [addQuotePageSearch, setAddQuotePageSearch] = useState("");
  // "Change quote page" — replaces an existing quote background-image page
  const [changeQuotePageIndex, setChangeQuotePageIndex] = useState<number | null>(null);
  const [changeQuotePageOldId, setChangeQuotePageOldId] = useState<string>("");
  const [changeQuotePageSearch, setChangeQuotePageSearch] = useState("");
  const [showProposalGenerator, setShowProposalGenerator] = useState(false);
  const [orgProposals, setOrgProposals] = useState<ProposalOption[]>([]);
  const [loadingOrgProposals, setLoadingOrgProposals] = useState(false);
  const [currentQuoteMeta, setCurrentQuoteMeta] = useState<{
    quote_number: string;
    quote_name: string;
    project_name: string;
  } | null>(null);
  const {
    pages,
    activePageIndex,
    setActivePageIndex,
    selectedElementId,
    selectedElement,
    canUndo,
    canRedo,
    undo,
    redo,
    addElement,
    insertElementAfter,
    updateElementHeight,
    addTextToNextPage,
    insertPageAt,
    duplicatePage,
    deletePage,
    moveElement,
    commitMove,
    resizeElement,
    commitResize,
    updateElementStyles,
    updateElementContent,
    updateElementVariableName,
    syncCustomVarContentByName,
    fillCustomVarElements,
    duplicateElement,
    deleteElement,
    setSelectedElementId,
    resetPages,
    insertPagesWithBackground,
    insertQuotePages,
    replaceQuotePages,
  } = useProposalTemplate();

  // Derive overflow state for non-text elements from page state.
  // Text overflow is handled in real-time by handleHeightChange (using scrollHeight).
  // All other element types are checked here after each state change.
  useEffect(() => {
    const PAGE_FLOOR = PAGE_HEIGHT - 40;
    setOverflowedElementIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const page of pages) {
        for (const el of page.elements) {
          if (el.type === "text") continue; // text handled by handleHeightChange
          const atLimit = el.y + el.h >= PAGE_FLOOR;
          if (atLimit && !next.has(el.id)) { next.add(el.id); changed = true; }
          if (!atLimit && next.has(el.id)) { next.delete(el.id); changed = true; }
        }
      }
      return changed ? next : prev;
    });
  }, [pages]);

  const [uploading, setUploading] = useState(false);

  /**
   * Uploads one or more files (images or PDFs) and inserts them as proposal pages.
   * PDFs are converted page-by-page to PNG via pdf.js before uploading.
   */
  const handleUploadFile = async (atIndex: number, files: FileList) => {
    if (!organizationId) return;

    const ALLOWED_IMAGE = ["image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"];
    const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

    setUploading(true);
    const toastId = toast.loading("Uploading…");

    try {
      // Collect all page background URLs across every chosen file
      const allUrls: string[] = [];
      const allPageHeights: number[] = [];
      const stamp = Date.now();

      for (let fi = 0; fi < files.length; fi++) {
        const file = files[fi];

        if (file.size > MAX_FILE_SIZE) {
          toast.error(`"${file.name}" exceeds the 50 MB limit.`, { id: toastId });
          setUploading(false);
          return;
        }

        if (file.type === "application/pdf") {
          // ── PDF → render each page to PNG via pdf.js ──
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

          const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
          const numPages = pdf.numPages;

          toast.loading(`Converting PDF (${numPages} page${numPages > 1 ? "s" : ""})…`, { id: toastId });

          for (let p = 1; p <= numPages; p++) {
            const pdfPage = await pdf.getPage(p);
            const baseVp = pdfPage.getViewport({ scale: 1 });
            const viewport = pdfPage.getViewport({ scale: pdfRenderScale(baseVp.width, baseVp.height) });

            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await pdfPage.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;

            const blob = await new Promise<Blob>((res) =>
              canvas.toBlob((b) => res(b!), "image/png")
            );

            const filePath = `${organizationId}/${stamp}-f${fi}-p${p}.png`;
            const { error: upErr } = await supabase.storage
              .from("proposal-assets")
              .upload(filePath, blob, { contentType: "image/png", upsert: true });
            if (upErr) throw upErr;

            const pdfPageUrl = supabase.storage.from("proposal-assets").getPublicUrl(filePath).data.publicUrl;
            allUrls.push(pdfPageUrl);
            allPageHeights.push(1056); // PDF pages are always full height
          }
        } else if (ALLOWED_IMAGE.includes(file.type)) {
          // ── Image → measure dims from local File first (reliable), then upload ──

          // Measure natural dimensions from the local file — never fails due to CDN/CORS
          const localObjectUrl = URL.createObjectURL(file);
          const { natW, natH } = await new Promise<{ natW: number; natH: number }>((resolve) => {
            const img = new window.Image();
            img.onload = () => {
              resolve({ natW: img.naturalWidth, natH: img.naturalHeight });
              URL.revokeObjectURL(localObjectUrl);
            };
            img.onerror = () => {
              resolve({ natW: 816, natH: 1056 });
              URL.revokeObjectURL(localObjectUrl);
            };
            img.src = localObjectUrl;
          });

          // Upload to Supabase Storage
          const ext = file.name.split(".").pop() ?? "png";
          const filePath = `${organizationId}/${stamp}-f${fi}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from("proposal-assets")
            .upload(filePath, file, { contentType: file.type, upsert: true });
          if (upErr) throw upErr;

          const publicUrl = supabase.storage
            .from("proposal-assets")
            .getPublicUrl(filePath).data.publicUrl;

          // Page height = exact scaled image height — no padding, edge-to-edge
          const PAGE_W = 816;
          const PAGE_H = 1056;
          const fittedH = Math.min(PAGE_H, Math.max(80, Math.round(PAGE_W * natH / Math.max(natW, 1))));

          allUrls.push(publicUrl);
          allPageHeights.push(fittedH);
        } else {
          toast.error(
            `Unsupported file type: "${file.name}". Use PDF, PNG, JPG, GIF, or WebP.`,
            { id: toastId }
          );
          setUploading(false);
          return;
        }
      }

      // Single call — inserts all pages at the target position, with heights
      insertPagesWithBackground(atIndex, allUrls, allPageHeights);
      toast.success(
        `Inserted ${allUrls.length} page${allUrls.length > 1 ? "s" : ""}.`,
        { id: toastId }
      );
    } catch (err: unknown) {
      console.error("Upload error:", err);
      toast.error(err instanceof Error ? err.message : "Upload failed.", { id: toastId });
    } finally {
      setUploading(false);
    }
  };

  // Load template / proposal on open
  useEffect(() => {
    if (!isOpen || !organizationId) return;
    let mounted = true;
    recipientsLoadedRef.current = false;

    const load = async () => {
      setInitializing(true);
      setLoadFailed(false);
      setTemplateId(null);
      setShowProposalGenerator(false);
      pagesLoadedRef.current = false;
      autosaveReadyRef.current = false;
      pristineSnapshotRef.current = null;
      autoFilledIdsRef.current = new Set();
      setProposalSaved(true);
      setProposalSaving(false);
      let deferAutosave = false;
      try {
        if (firstDraft) {
          // Delay insert and any metered quote PDF rendering until the first Save.
          deferAutosave = true;
          draftEdited.current = false;
          let seed: TemplatePage[] = [];
          setRecipients([]);
          if (draftKey) {
            try {
              const local = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
              if (Array.isArray(local?.pages) && local.pages.length) {
                seed = local.pages;
                draftEdited.current = true;
              }
              if (Array.isArray(local?.recipients)) setRecipients(local.recipients);
            } catch { /* Storage is optional. */ }
          }
          setShowProposalGenerator(!draftEdited.current);
          resetPages(seed);
          recipientsLoadedRef.current = true;
          pagesLoadedRef.current = true;
          setProposalSaved(false);
        } else if (quoteId) {
          // ── Quote-specific proposal ──
          const { data, error } = await supabase
            .from("quote_proposals")
            .select("id, pages, recipients")
            .eq("quote_id", quoteId)
            .maybeSingle();

          if (error && error.code !== "42P01") throw error;

          if (mounted && data) {
            setTemplateId(data.id);
            const parsed: TemplatePage[] = Array.isArray(data.pages) ? data.pages : [];

            // Populate recipients immediately so the Recipients tab is ready
            // before (and regardless of) any slow PNG-generation work below.
            const parsedRecipients: ProposalRecipient[] = Array.isArray(data.recipients)
              ? data.recipients
              : [];
            setRecipients(parsedRecipients);
            // Mark as loaded so the auto-save effect doesn't fire for this initial set
            recipientsLoadedRef.current = true;

            pagesLoadedRef.current = true;

            // If there are placeholder pages, await the real quote PNG generation
            // before releasing the loading state so the user never sees a flash
            // of the placeholder quote image.
            const hasPlaceholders = parsed.some((p) => p.quoteId === QUOTE_PLACEHOLDER_ID);
            if (hasPlaceholders && organizationId) {
              try {
                const { data: q } = await supabase
                  .from("quotes")
                  .select("quote_number, quote_name")
                  .eq("id", quoteId)
                  .single();
                if (q && mounted) {
                  const { urls, heights } = await uploadQuotePNGs(quoteId, organizationId, supabase);
                  if (mounted) {
                    resetPages(replacePlaceholdersInPages(parsed, urls, heights, quoteId, q.quote_name, q.quote_number));
                  }
                } else if (parsed.length > 0 && mounted) {
                  resetPages(parsed);
                }
              } catch (err) {
                console.warn("[load] Placeholder replacement failed:", err);
                if (parsed.length > 0 && mounted) resetPages(parsed);
              }
            } else {
              resetPages(parsed);
            }

            pristineSnapshotRef.current = JSON.stringify({
              pages: parsed,
              recipients: parsedRecipients,
            });

            // Load existing signature status, signer links, and completed-doc URLs
            const { data: sig } = await supabase
              .from("proposal_signatures")
              .select("status, all_signers_data, signed_pdf_url, audit_trail_url")
              .eq("proposal_id", data.id)
              .maybeSingle();
            if (mounted) {
              if (sig?.status) {
                setSignatureStatus(sig.status as ProposalSignatureStatus);
              } else {
                setSignatureStatus(null);
              }
              if (Array.isArray(sig?.all_signers_data)) {
                setExistingSignerLinks(sig!.all_signers_data as typeof existingSignerLinks);
              } else {
                setExistingSignerLinks([]);
              }
              setSignedPdfUrl((sig as Record<string, unknown> | null)?.signed_pdf_url as string ?? null);
              setAuditTrailUrl((sig as Record<string, unknown> | null)?.audit_trail_url as string ?? null);
            }
          } else if (mounted) {
            // First-time proposal — show generator picker instead of auto-seeding
            const { data: q } = await supabase
              .from("quotes")
              .select("quote_number, quote_name, projects(project_name)")
              .eq("id", quoteId)
              .single();
            if (q) {
              const proj = q.projects as { project_name?: string } | null;
              setCurrentQuoteMeta({
                quote_number: q.quote_number ?? "",
                quote_name: q.quote_name ?? "",
                project_name: proj?.project_name ?? "",
              });
            }
            setRecipients([]);
            recipientsLoadedRef.current = true;
            deferAutosave = true;
            setShowProposalGenerator(true);
          }
        } else {
          // ── Org-level template (original path — unchanged) ──
          const { data, error } = await supabase
            .from("proposal_templates")
            .select("id, pages")
            .eq("organization_id", organizationId)
            .maybeSingle();

          // Ignore "table does not exist" errors (migration not yet applied)
          if (error && error.code !== "42P01") throw error;
          if (mounted && data) {
            setTemplateId(data.id);
            const parsed: TemplatePage[] = Array.isArray(data.pages) ? data.pages : [];
            if (parsed.length > 0) resetPages(parsed);
          }
        }
      } catch (err: any) {
        console.warn("Could not load proposal:", err?.message ?? err);
        if (mounted) setLoadFailed(true);
      } finally {
        if (mounted) {
          setInitializing(false);
          if (quoteId && !deferAutosave) {
            autosaveReadyRef.current = true;
            setProposalSaved(true);
            setProposalSaving(false);
          }
        }
      }
    };

    load();
    return () => { mounted = false; };
  }, [isOpen, organizationId, quoteId, supabase, resetPages, firstDraft, draftKey]);

  // A project can exist before its first quote. Keep the draft through a trip
  // to Drive and through quote selection, without modifying proposal_templates.
  useEffect(() => {
    if (!draftKey || !isProjectDraft || showProposalGenerator || initializing || loadFailed || !pagesLoadedRef.current) return;
    // Simply viewing the template must not pin an old copy if Personalization changes.
    if (canUndo || recipients.length) draftEdited.current = true;
    if (!draftEdited.current) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ pages, recipients }));
    } catch {
      toast.error("Draft storage is unavailable. Save before leaving.", { id: "proposal-storage" });
    }
  }, [draftKey, isProjectDraft, showProposalGenerator, initializing, loadFailed, pages, recipients, canUndo]);

  const persistQuoteProposal = useCallback(
    async (
      pagesToSave: TemplatePage[],
      recipientsToSave: ProposalRecipient[]
    ): Promise<boolean> => {
      if (!quoteId || !organizationId) return false;
      try {
        const payload = {
          pages: pagesToSave,
          recipients: recipientsToSave,
          updated_at: new Date().toISOString(),
        };
        if (templateId) {
          const { error } = await supabase
            .from("quote_proposals")
            .update(payload)
            .eq("id", templateId);
          if (error) throw error;
        } else {
          const { data, error } = await supabase
            .from("quote_proposals")
            .insert({
              quote_id: quoteId,
              organization_id: organizationId,
              ...payload,
            })
            .select("id")
            .single();
          if (error) throw error;
          if (data) {
            setTemplateId(data.id);
            if (draftKey) {
              try { sessionStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
            }
            createdCallback.current?.(data.id);
          }
        }
        pagesLoadedRef.current = true;
        return true;
      } catch (err) {
        console.error("[persistQuoteProposal]", err);
        return false;
      }
    },
    [quoteId, organizationId, templateId, supabase, draftKey]
  );

  const startLocalDraft = useCallback((seed: TemplatePage[]) => {
    draftEdited.current = true;
    autoFilledIdsRef.current.clear();
    resetPages(seed);
    setProposalSaved(false);
    setShowProposalGenerator(false);
  }, [resetPages]);

  const applyOrgTemplateSeed = useCallback(async () => {
    if ((!quoteId && !isProjectDraft) || !organizationId) return;
    setInitializing(true);
    try {
      const { data: orgTpl, error } = await supabase
        .from("proposal_templates")
        .select("pages")
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (error) throw error;
      const seedPages: TemplatePage[] = Array.isArray(orgTpl?.pages) ? orgTpl!.pages : [];

      if (!quoteId) return startLocalDraft(seedPages);

      const { data: q } = await supabase
        .from("quotes")
        .select("quote_number, quote_name")
        .eq("id", quoteId)
        .single();

      if (!q) throw new Error("Quote not found");
      const seedHasPlaceholders = seedPages.some((p) => p.quoteId === QUOTE_PLACEHOLDER_ID);
      let finalPages: TemplatePage[] = seedPages;
      if (seedHasPlaceholders) {
        const { urls, heights } = await uploadQuotePNGs(quoteId, organizationId, supabase);
        finalPages = replacePlaceholdersInPages(
          seedPages,
          urls,
          heights,
          quoteId,
          q.quote_name,
          q.quote_number
        );
      }

      resetPages(finalPages);
      recipientsLoadedRef.current = true;
      setShowProposalGenerator(false);

      const saved = await persistQuoteProposal(finalPages, recipients);
      if (!saved) {
        setProposalSaved(false);
        toast.error("Proposal loaded but could not be saved. Use Save before leaving.");
      } else {
        autosaveReadyRef.current = true;
        pristineSnapshotRef.current = JSON.stringify({ pages: finalPages, recipients });
        setProposalSaved(true);
        setProposalSaving(false);
      }
    } catch (err) {
      console.warn("[applyOrgTemplateSeed]", err);
      toast.error("Could not load proposal template");
    } finally {
      setInitializing(false);
    }
  }, [quoteId, organizationId, supabase, resetPages, persistQuoteProposal, recipients, isProjectDraft, startLocalDraft]);

  const applyFromExistingProposal = useCallback(
    async (sourceProposalId: string) => {
      if ((!quoteId && !isProjectDraft) || !organizationId) return;
      setInitializing(true);
      try {
        const { data: source, error } = await supabase
          .from("quote_proposals")
          .select("pages, quote_id, quotes(quote_number, quote_name)")
          .eq("organization_id", organizationId)
          .eq("id", sourceProposalId)
          .single();
        if (error || !source) throw error ?? new Error("Proposal not found");

        const sourcePages: TemplatePage[] = Array.isArray(source.pages) ? source.pages : [];


        if (!quoteId) {
          const seed = cloneProposalPagesForQuote(sourcePages, "", "");
          return startLocalDraft(clearStandardFieldContent(seed));
        }

        const { data: targetQ } = await supabase
          .from("quotes")
          .select("quote_number, quote_name")
          .eq("id", quoteId)
          .single();
        if (!targetQ) throw new Error("Quote not found");

        // Standard fields (client, sender, address) belong to the source project — blank them
        // so they're re-filled from THIS project instead of carrying over another client's details.
        let cloned = clearStandardFieldContent(
          cloneProposalPagesForQuote(
            sourcePages,
            targetQ.quote_name ?? "",
            targetQ.quote_number ?? ""
          )
        );

        const hasPlaceholders = cloned.some((p) => p.quoteId === QUOTE_PLACEHOLDER_ID);
        if (hasPlaceholders) {
          const { urls, heights } = await uploadQuotePNGs(quoteId, organizationId, supabase);
          cloned = replacePlaceholdersInPages(
            cloned,
            urls,
            heights,
            quoteId,
            targetQ.quote_name,
            targetQ.quote_number
          );
        }

        resetPages(cloned);
        recipientsLoadedRef.current = true;
        setShowProposalGenerator(false);

        const saved = await persistQuoteProposal(cloned, recipients);
        if (!saved) {
          setProposalSaved(false);
          toast.error("Proposal copied but could not be saved. Use Save before leaving.");
          return;
        } else {
          autosaveReadyRef.current = true;
          pristineSnapshotRef.current = JSON.stringify({ pages: cloned, recipients });
          setProposalSaved(true);
          setProposalSaving(false);
        }

        const srcQuotes = source.quotes as { quote_number?: string } | null;
        toast.success(
          srcQuotes?.quote_number
            ? `Started from proposal #${srcQuotes.quote_number}`
            : "Proposal copied"
        );
      } catch (err) {
        console.warn("[applyFromExistingProposal]", err);
        toast.error("Could not copy proposal");
      } finally {
        setInitializing(false);
      }
    },
    [quoteId, organizationId, supabase, resetPages, persistQuoteProposal, recipients, isProjectDraft, startLocalDraft]
  );

  // Fill project name for current quote when not returned from the quotes join
  useEffect(() => {
    if (!showProposalGenerator || !projectId || currentQuoteMeta?.project_name) return;
    let mounted = true;
    (async () => {
      const { data } = await supabase
        .from("projects")
        .select("project_name")
        .eq("id", projectId)
        .maybeSingle();
      if (mounted && data?.project_name) {
        setCurrentQuoteMeta((prev) =>
          ({ quote_name: prev?.quote_name ?? quoteName ?? "", quote_number: prev?.quote_number ?? quoteNumber ?? "", project_name: data.project_name })
        );
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showProposalGenerator, projectId, currentQuoteMeta?.project_name, supabase, quoteName, quoteNumber]);

  // Load org proposals for the first-time generator picker
  useEffect(() => {
    if (!showProposalGenerator || !organizationId) return;
    let mounted = true;
    (async () => {
      setLoadingOrgProposals(true);
      try {
        let query = supabase
          .from("quote_proposals")
          .select("id, quote_id, quotes!inner(quote_number, quote_name, projects(project_name))")
          .eq("organization_id", organizationId)
          .order("updated_at", { ascending: false });
        if (quoteId) query = query.neq("quote_id", quoteId);
        const { data, error } = await query;
        if (error) throw error;
        if (mounted && data) {
          setOrgProposals(
            data.map((row) => {
              const q = row.quotes as {
                quote_number?: string;
                quote_name?: string;
                projects?: { project_name?: string } | null;
              };
              return {
                id: row.id as string,
                quote_id: row.quote_id as string,
                quote_number: q?.quote_number ?? "",
                quote_name: q?.quote_name ?? "",
                project_name: q?.projects?.project_name ?? "",
              };
            })
          );
        }
      } catch (err) {
        if (mounted) toast.error("Could not load previous proposals. Try again.");
      } finally {
        if (mounted) setLoadingOrgProposals(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showProposalGenerator, organizationId, quoteId, supabase]);

  // Load available quotes for the quote element picker
  useEffect(() => {
    if (!isOpen || !organizationId) return;
    let mounted = true;
    const fetchQuotes = async () => {
      try {
        let query = supabase
          .from("quotes")
          .select("id, quote_number, quote_name")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false });

        if (projectId) {
          query = supabase
            .from("quotes")
            .select("id, quote_number, quote_name")
            .eq("project_id", projectId)
            .order("created_at", { ascending: false });
        }

        const { data } = await query;
        if (mounted && data) {
          setAvailableQuotes(
            data.map((q: any) => ({
              id: q.id,
              quote_number: q.quote_number ?? "",
              quote_name: q.quote_name ?? "",
            }))
          );
        }
      } catch {
        // non-fatal
      }
    };
    fetchQuotes();
    return () => { mounted = false; };
  }, [isOpen, organizationId, projectId, supabase]);

  // Keep toolbar button states + current font size in sync with cursor/selection
  useEffect(() => {
    if (!isOpen) return;
    const update = () => {
      try {
        const sel = document.getSelection();
        if (sel && sel.rangeCount > 0) {
          // Save range so we can restore it after the font-size dropdown steals focus
          savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          const focused = document.activeElement;
          if (focused instanceof HTMLElement && focused.contentEditable === "true") {
            savedEditableRef.current = focused;
          }

          // Detect the computed font size at the cursor anchor
          const anchorNode = sel.anchorNode;
          const el =
            anchorNode?.nodeType === Node.TEXT_NODE
              ? (anchorNode as Text).parentElement
              : (anchorNode as HTMLElement | null);
          const rawSize = el ? parseFloat(window.getComputedStyle(el).fontSize) : NaN;
          const detectedSize = !isNaN(rawSize) ? Math.round(rawSize) : null;

          setCommandStates({
            bold: document.queryCommandState("bold"),
            italic: document.queryCommandState("italic"),
            underline: document.queryCommandState("underline"),
            justifyLeft: document.queryCommandState("justifyLeft"),
            justifyCenter: document.queryCommandState("justifyCenter"),
            justifyRight: document.queryCommandState("justifyRight"),
            fontSize: detectedSize ?? selectedElement?.styles.fontSize ?? 14,
          });
        }
      } catch {
        // queryCommandState can throw in some browsers — ignore
      }
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [isOpen, selectedElement]);

  // ── Custom variable persistence via localStorage ───────────────────────────
  // Load saved variables once organizationId is available.
  // Falls back to DEFAULT_CUSTOM_VARIABLES if nothing is stored yet.
  useEffect(() => {
    if (!organizationId) return;
    try {
      const stored = localStorage.getItem(`proposal_vars_${organizationId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Older saved lists predate the standard fields — make sure they're always included.
          setCustomVariables(mergeStandardFields(parsed));
        }
      }
    } catch {
      // ignore parse errors — defaults stay
    }
    varsLoadedRef.current = true;
  }, [organizationId]);

  // Persist whenever the list changes (after initial load so we don't overwrite storage with defaults).
  useEffect(() => {
    if (!organizationId || !varsLoadedRef.current) return;
    try {
      localStorage.setItem(`proposal_vars_${organizationId}`, JSON.stringify(customVariables));
    } catch {
      // storage quota exceeded — ignore
    }
  }, [customVariables, organizationId]);

  // ── Standard fields: load the project's client details ─────────────────────
  // Only for quote-specific proposals. Reads with select("*") so this still works
  // (returning no values) if the client-details migration hasn't been applied yet.
  useEffect(() => {
    if (!isOpen || (!quoteId && !projectId)) {
      setProjectFieldValues({});
      return;
    }
    let mounted = true;
    (async () => {
      try {
        let resolvedProjectId = projectId;
        if (!resolvedProjectId && quoteId) {
          const { data: q } = await supabase
            .from("quotes")
            .select("project_id")
            .eq("id", quoteId)
            .maybeSingle();
          resolvedProjectId = (q?.project_id as string | undefined) ?? undefined;
        }
        if (!resolvedProjectId) return;

        const { data } = await supabase
          .from("projects")
          .select("*")
          .eq("id", resolvedProjectId)
          .maybeSingle();
        if (mounted) setProjectFieldValues(getStandardFieldValues(data));
      } catch (err) {
        console.warn("[standard fields] could not load project details:", err);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isOpen, quoteId, projectId, supabase]);

  // ── Standard fields: auto-fill matching variable elements ───────────────────
  // Fills empty Client/Sender/Installation variable elements from the project.
  // Never overwrites content the user already typed, never re-fills a field the
  // user later cleared, and leaves sent/signed documents untouched.
  useEffect(() => {
    const documentLocked =
      signatureStatus === "sent" || signatureStatus === "viewed" || signatureStatus === "completed";
    if ((!quoteId && !projectId) || initializing || showProposalGenerator || documentLocked || activeTab === "view") return;
    if (Object.keys(projectFieldValues).length === 0) return;

    const targets: Record<string, string> = {};
    for (const page of pages) {
      for (const el of page.elements) {
        if (el.type !== "custom_variable" || !el.variableName) continue;
        if (autoFilledIdsRef.current.has(el.id)) continue;
        const value = projectFieldValues[el.variableName];
        if (!value) continue;
        autoFilledIdsRef.current.add(el.id);
        if ((el.content ?? "").trim()) continue; // user content wins
        targets[el.id] = value;
      }
    }
    if (Object.keys(targets).length > 0) fillCustomVarElements(targets);
  }, [pages, projectFieldValues, quoteId, projectId, initializing, showProposalGenerator, signatureStatus, fillCustomVarElements, activeTab]);

  // Flush pending edits when switching to another project section before the debounce fires.
  const pendingSave = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => () => { void pendingSave.current?.(); }, []);

  // Auto-save proposal (pages + recipients) whenever content changes
  useEffect(() => {
    pendingSave.current = null;
    if (!quoteId || !organizationId || initializing || loadFailed || isProjectDraft) return;
    if (signatureStatus === "sent" || signatureStatus === "viewed" || signatureStatus === "completed") return;
    if (!autosaveReadyRef.current) return;
    if (!pagesLoadedRef.current) return;
    if (!recipientsLoadedRef.current) return;
    if (!templateId) return;

    const snapshot = JSON.stringify({ pages, recipients });
    if (pristineSnapshotRef.current !== null && snapshot === pristineSnapshotRef.current) {
      return;
    }
    pristineSnapshotRef.current = null;

    setProposalSaved(false);
    setProposalSaving(true);

    let stale = false;
    const save = async () => {
      pendingSave.current = null;
      const ok = await persistQuoteProposal(pages, recipients);
      if (stale) return;
      setProposalSaving(false);
      if (ok) {
        setProposalSaved(true);
      }
    };
    pendingSave.current = save;
    const timer = setTimeout(save, PROPOSAL_AUTOSAVE_DELAY_MS);

    return () => { stale = true; clearTimeout(timer); };
  }, [pages, recipients, quoteId, organizationId, persistQuoteProposal, initializing, loadFailed, isProjectDraft, signatureStatus, templateId]);

  useEffect(() => {
    if (!quoteId || !onAutoSaveStatusChange) return;
    onAutoSaveStatusChange({ saving: proposalSaving || loading, saved: proposalSaved });
  }, [quoteId, proposalSaving, proposalSaved, loading, onAutoSaveStatusChange]);

  // Close send dropdown on outside click
  useEffect(() => {
    if (!sendDropdownOpen) return;
    const handle = (e: MouseEvent) => {
      if (sendDropdownRef.current && !sendDropdownRef.current.contains(e.target as Node)) {
        setSendDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [sendDropdownOpen]);

  /**
   * Calls /api/firma/sync-status which polls the Firma API directly,
   * updates Supabase if anything changed, and returns the latest state.
   *
   * This is the primary refresh path — it works regardless of whether
   * webhooks are configured or reachable (local dev, wrong secret, etc.).
   */
  const refreshSignatureStatus = useCallback(async () => {
    if (!quoteId) return;
    try {
      const res = await fetch("/api/firma/sync-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteId }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.status) {
        setSignatureStatus(data.status as ProposalSignatureStatus);
      }
      if (Array.isArray(data.all_signers_data) && data.all_signers_data.length > 0) {
        setExistingSignerLinks(data.all_signers_data as typeof existingSignerLinks);
      }
      if (data.signed_pdf_url !== undefined) setSignedPdfUrl(data.signed_pdf_url ?? null);
      if (data.audit_trail_url !== undefined) setAuditTrailUrl(data.audit_trail_url ?? null);
    } catch {
      // Non-fatal — stale state is acceptable; next poll will retry
    }
  }, [quoteId]);

  // Poll for status changes every 20 s while the document is pending.
  // Stops once status reaches a terminal state (completed/declined/expired).
  // Also fires immediately on open so stale DB state is refreshed without
  // waiting a full 20-second cycle.
  //
  // For completed documents: do a one-shot sync-status call so the signed
  // PDF URL is always fetched from Firma on open, even if it was missing
  // from the DB row we loaded above (webhook can fire before Firma finishes
  // generating the final bundle).
  useEffect(() => {
    if (!isOpen || !quoteId) return;
    if (signatureStatus === "sent" || signatureStatus === "viewed") {
      void refreshSignatureStatus();
      const id = setInterval(refreshSignatureStatus, 20_000);
      return () => clearInterval(id);
    }
    if (signatureStatus === "completed") {
      void refreshSignatureStatus();
    }
  }, [isOpen, quoteId, signatureStatus, refreshSignatureStatus]);

  const handleSave = async () => {
    if (inline && !quoteId) {
      toast.error("Create a quote in Drive to save this proposal.");
      return;
    }
    if (!organizationId) {
      toast.error("No organization found.");
      return;
    }
    setLoading(true);
    try {
      if (quoteId) {
        let finalPages = pages;
        if (isProjectDraft && pages.some((page) => page.quoteId === QUOTE_PLACEHOLDER_ID)) {
          const { urls, heights } = await uploadQuotePNGs(quoteId, organizationId, supabase);
          finalPages = replacePlaceholdersInPages(pages, urls, heights, quoteId, quoteName ?? "", quoteNumber ?? "");
        }
        const ok = await persistQuoteProposal(finalPages, recipients);
        if (!ok) throw new Error("Failed to save proposal");
        if (finalPages !== pages) resetPages(finalPages);
        autosaveReadyRef.current = true;
        pristineSnapshotRef.current = JSON.stringify({ pages: finalPages, recipients });
        setProposalSaved(true);
        setProposalSaving(false);
        toast.success("Proposal saved!");
      } else {
        // ── Save to proposal_templates (org-level, original path — unchanged) ──
        if (templateId) {
          const { error } = await supabase
            .from("proposal_templates")
            .update({ pages, updated_at: new Date().toISOString() })
            .eq("id", templateId);
          if (error) throw error;
        } else {
          const { data, error } = await supabase
            .from("proposal_templates")
            .insert({ organization_id: organizationId, pages })
            .select("id")
            .single();
          if (error) throw error;
          setTemplateId(data.id);
        }
        toast.success("Template saved!");
      }
    } catch (err: any) {
      console.error("Failed to save proposal", err);
      const msg = err?.message ?? "";
      if (msg.includes("relation") && msg.includes("does not exist")) {
        toast.error("Database table not found. Please run the required migration in Supabase first.");
      } else {
        toast.error(msg || "Failed to save");
      }
    } finally {
      setLoading(false);
    }
  };

  /**
   * Silently persists the current page state to the database without showing
   * user-facing toasts. Used before PDF export so the server reads latest data.
   * Returns true on success, false on failure.
   */
  const doSilentSave = async (): Promise<boolean> => {
    if (!proposalHasContent(pages)) return false;
    return persistQuoteProposal(pages, recipients);
  };

  const handleDownloadPDF = async () => {
    if (!quoteId || isProjectDraft) return;
    setDownloadingPDF(true);
    try {
      if (!isDocumentLocked && !proposalSaved && !(await doSilentSave())) {
        toast.error("Could not save proposal before export. Add content and try again.");
        return;
      }
      await downloadProposal(quoteId, quoteName ?? "proposal", signatureStatus === "completed");
    } finally {
      setDownloadingPDF(false);
    }
  };

  const handleStyleChange = (styles: Partial<NonNullable<typeof selectedElement>["styles"]>) => {
    if (!selectedElementId) return;
    updateElementStyles(selectedElementId, styles, activePageIndex);
    // List formatting is applied via execCommand("insertUnorderedList/insertOrderedList")
    // in ProposalEditorToolbar — scoped to the cursor's paragraph or active selection,
    // not the entire element content.
  };

  /**
   * Apply a font size only to the currently selected text.
   * Uses the execCommand("fontSize") + font-to-span replacement trick because
   * execCommand does not natively support arbitrary pixel sizes.
   */
  const handleFontSizeChange = (size: number) => {
    // Custom variable elements have no contentEditable — font size is an element-level style.
    if (selectedElement?.type === "custom_variable") {
      handleStyleChange({ fontSize: size });
      return;
    }

    const editable = savedEditableRef.current;
    const range = savedRangeRef.current;
    if (!editable || !range) return;

    // Restore focus + selection (dropdown click cleared both)
    editable.focus();
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }

    // Let the browser wrap the selection in a <font size="7"> element
    document.execCommand("fontSize", false, "7");

    // Replace every such <font> tag with a <span style="font-size: Xpx">
    editable.querySelectorAll('font[size="7"]').forEach((font) => {
      const span = document.createElement("span");
      span.style.fontSize = `${size}px`;
      while (font.firstChild) span.appendChild(font.firstChild);
      font.parentNode?.replaceChild(span, font);
    });

    // Sync the new HTML back to state
    if (selectedElementId) {
      updateElementContent(selectedElementId, editable.innerHTML, activePageIndex);
    }

    // Update the toolbar size indicator
    setCommandStates((prev) => ({ ...prev, fontSize: size }));
  };

  /** Snap a selected image element to left / center / right of the page. */
  const handleAlignImage = (id: string, targetX: number) => {
    const el = selectedElement;
    if (!el) return;
    moveElement(id, targetX - el.x, 0, activePageIndex);
    commitMove(id, activePageIndex);
  };

  const handleAddElement = (type: ElementType) => {
    if (insertAfterId) {
      insertElementAfter(insertAfterId, type, activePageIndex);
      setInsertAfterId(null);
    } else {
      addElement(type, activePageIndex);
    }
    setShowQuickAdd(false);
  };

  /** Called when the user picks a quote in the QuickAdd quote_picker sub-view. */
  const handleAddQuote = (pickedQuoteId: string, pickedQuoteName: string, pickedQuoteNumber: string) => {
    const content = JSON.stringify({
      quoteId: pickedQuoteId,
      quoteName: pickedQuoteName,
      quoteNumber: pickedQuoteNumber,
    });
    if (insertAfterId) {
      insertElementAfter(insertAfterId, "quote", activePageIndex, content);
      setInsertAfterId(null);
    } else {
      addElement("quote", activePageIndex, content);
    }
    setShowQuickAdd(false);
  };

  /** Called when the user clicks "Change Quote" on an existing quote element. */
  const handleChangeQuoteElement = (elementId: string) => {
    setChangeQuoteElementId(elementId);
    setChangeQuoteSearch("");
  };

  /** Confirms a new quote selection for the currently-editing element. */
  const handleConfirmChangeQuote = (pickedQuoteId: string, pickedQuoteName: string, pickedQuoteNumber: string) => {
    if (!changeQuoteElementId) return;
    const content = JSON.stringify({
      quoteId: pickedQuoteId,
      quoteName: pickedQuoteName,
      quoteNumber: pickedQuoteNumber,
    });
    updateElementContent(changeQuoteElementId, content, activePageIndex);
    setChangeQuoteElementId(null);
  };

  /**
   * User-triggered PDF → PNG pipeline (quote page button, Change Quote).
   * Delegates the heavy lifting to the module-level `uploadQuotePNGs` helper.
   */
  const renderAndInsertQuotePages = async (opts: {
    atIndex: number;
    quoteId: string;
    quoteName: string;
    quoteNumber: string;
    mock?: boolean;
    replaceOldQuoteId?: string;
  }) => {
    if (!organizationId) return;
    setUploading(true);
    const toastId = toast.loading(opts.mock ? "Generating quote placeholder…" : "Generating quote page…");
    try {
      const { urls, heights } = await uploadQuotePNGs(opts.quoteId, organizationId, supabase, opts.mock);
      if (opts.replaceOldQuoteId === opts.quoteId) {
        // A shorter quote must not silently discard annotations on removed pages.
        for (let i = opts.atIndex; i < pages.length && pages[i].quoteId === opts.quoteId; i++) {
          if (i >= opts.atIndex + urls.length && pages[i].elements.length) {
            toast.error("The refreshed quote has fewer pages. Move fields off the extra pages first.", { id: toastId });
            return;
          }
        }
      }
      if (opts.replaceOldQuoteId) {
        replaceQuotePages(opts.atIndex, opts.replaceOldQuoteId, urls, heights, opts.quoteId, opts.quoteName, opts.quoteNumber);
      } else {
        insertQuotePages(opts.atIndex, urls, heights, opts.quoteId, opts.quoteName, opts.quoteNumber);
      }
      toast.success(opts.mock ? "Quote placeholder added!" : `Quote page${heights.length > 1 ? "s" : ""} added!`, { id: toastId });
    } catch (err: any) {
      console.error("[Quote page]", err);
      toast.error(err?.message ?? "Failed to generate quote page", { id: toastId });
    } finally {
      setUploading(false);
    }
  };

  /** Called when user clicks "Quote page" in a page separator.
   *  - Template mode (no quoteId prop): inserts a mock placeholder immediately.
   *  - Project proposal with a linked quote: opens the quote picker. */
  const handleRequestAddQuotePage = (atIndex: number) => {
    if (!quoteId) {
      // Template builder — insert placeholder with mock PDF, no picker needed
      renderAndInsertQuotePages({
        atIndex,
        quoteId: QUOTE_PLACEHOLDER_ID,
        quoteName: "Quote Placeholder",
        quoteNumber: "SAMPLE-001",
        mock: true,
      });
    } else {
      // Linked proposal — show picker
      setAddQuotePageAtIndex(atIndex);
      setAddQuotePageSearch("");
    }
  };

  /** Opens the quote picker to replace an existing quote background-image page */
  const handleChangeQuotePage = (pageIndex: number, currentQuoteId: string) => {
    setChangeQuotePageIndex(pageIndex);
    setChangeQuotePageOldId(currentQuoteId);
    setChangeQuotePageSearch("");
  };

  const handleConfirmChangeQuotePage = async (pickedId: string, pickedName: string, pickedNumber: string) => {
    if (changeQuotePageIndex === null) return;
    const idx = changeQuotePageIndex;
    const oldId = changeQuotePageOldId;
    setChangeQuotePageIndex(null);
    setChangeQuotePageOldId("");
    await renderAndInsertQuotePages({
      atIndex: idx,
      quoteId: pickedId,
      quoteName: pickedName,
      quoteNumber: pickedNumber,
      replaceOldQuoteId: oldId,
    });
  };

  const handleConfirmAddQuotePage = async (
    pickedQuoteId: string,
    pickedQuoteName: string,
    pickedQuoteNumber: string,
    replaceFromIndex?: number,
    oldQuoteId?: string
  ) => {
    if (addQuotePageAtIndex === null && replaceFromIndex === undefined) return;
    const atIndex = replaceFromIndex ?? addQuotePageAtIndex!;
    setAddQuotePageAtIndex(null);
    await renderAndInsertQuotePages({
      atIndex,
      quoteId: pickedQuoteId,
      quoteName: pickedQuoteName,
      quoteNumber: pickedQuoteNumber,
      replaceOldQuoteId: oldQuoteId,
    });
  };

  /** Insert a custom_variable element into the active page. */
  const handleAddVariableToDoc = (variableName: string) => {
    const id = insertAfterId
      ? insertElementAfter(insertAfterId, "custom_variable", activePageIndex)
      : addElement("custom_variable", activePageIndex);
    setInsertAfterId(null);
    if (id) updateElementVariableName(id, variableName);
    setShowQuickAdd(false);
  };

  /** Persist a newly created variable name to the org-level list. */
  const handleSaveNewVariable = (name: string) => {
    setCustomVariables((prev) => (prev.includes(name) ? prev : [...prev, name]));
  };

  /** Remove a custom variable from the org-level list. */
  const handleDeleteVariable = (name: string) => {
    if (isStandardVariable(name)) return; // standard fields are permanent
    setCustomVariables((prev) => prev.filter((v) => v !== name));
  };

  /** Rename a custom variable in the org-level list. */
  const handleRenameVariable = (oldName: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    // Standard fields can't be renamed, and no other variable may take a standard name.
    if (isStandardVariable(oldName) || isStandardVariable(trimmed)) return;
    setCustomVariables((prev) =>
      prev.map((v) => (v === oldName ? trimmed : v))
    );
  };

  const handleInsertAfter = (elementId: string, anchorX: number, anchorY: number) => {
    setInsertAfterId(elementId);
    setQuickAddAnchor({ x: anchorX, y: anchorY });
    setShowQuickAdd(true);
  };

  /**
   * Called whenever a text element auto-resizes.
   * Locks the stored height at the page boundary and tracks which elements are overflowing
   * so the warning bar can be shown.
   */
  const handleHeightChange = (id: string, height: number) => {
    // Search every page — avoids a stale activePageIndex/pages closure returning undefined
    let elementY = 0;
    let pageBottom = PAGE_HEIGHT - 40;
    for (const page of pages) {
      const found = page.elements.find((e) => e.id === id);
      if (found) { elementY = found.y; pageBottom = (page.pageHeight ?? PAGE_HEIGHT) - 40; break; }
    }
    const isOverflowing = height > pageBottom - elementY;

    // Cap the stored height so the element never extends past the page in state
    const cappedHeight = Math.min(height, pageBottom - elementY);
    updateElementHeight(id, Math.max(40, cappedHeight), activePageIndex);

    // Track overflow state for the warning bar
    setOverflowedElementIds((prev) => {
      if (isOverflowing === prev.has(id)) return prev; // no change
      const next = new Set(prev);
      isOverflowing ? next.add(id) : next.delete(id);
      return next;
    });
  };

  /** Creates a matching text box on the page after the overflowed element's page. */
  const handleAddToNextPage = (elementId: string) => {
    // Find the element to copy its styles
    let styles = pages[activePageIndex]?.elements.find((e) => e.id === elementId)?.styles;
    if (!styles) {
      for (const page of pages) {
        const found = page.elements.find((e) => e.id === elementId);
        if (found) { styles = found.styles; break; }
      }
    }
    // Remove from overflow set (it will stay locked, warning gone)
    setOverflowedElementIds((prev) => {
      const next = new Set(prev);
      next.delete(elementId);
      return next;
    });
    addTextToNextPage(activePageIndex, styles ?? { fontSize: 14, fontFamily: "Inter", bold: false, italic: false, underline: false, color: "#000000", align: "left", listType: "none" });
  };

  /** Invalidates the stored signing request and unlocks the document for editing. */
  const handleEditDocument = async () => {
    setEditDocumentModalOpen(false);

    // Unlock locally — pages and signing field placements are intentionally kept
    // so the user can edit content and resend without re-placing every field.
    setSignatureStatus(null);
    setExistingSignerLinks([]);
    setSignedPdfUrl(null);
    setAuditTrailUrl(null);

    // Clear the proposal_signatures row so the document is fully unlocked
    if (templateId) {
      try {
        await fetch(`/api/firma/create-signing-request?proposalId=${templateId}`, {
          method: "DELETE",
        });
      } catch (err) {
        console.error("[edit document] Failed to clear signing request:", err);
      }
    }
  };

  if (!isOpen) return null;
  if (inline && (loadFailed || (!organizationLoading && !organizationId))) {
    return <div className="p-8 text-sm text-gray-600" role="alert">Could not load the proposal. <button onClick={() => window.location.reload()} className="underline">Retry</button></div>;
  }

  const headerLabel = quoteId ? "Quote Proposal" : "Proposal Template";
  const saveLabel = uploading ? "Uploading…" : loading ? "Saving…" : inline || quoteId ? "Save Proposal" : "Save Template";

  // Document is locked while a signing request is active (sent, viewed, or completed).
  // Edit document must be confirmed to break the lock.
  const isDocumentLocked = signatureStatus === "sent" || signatureStatus === "viewed" || signatureStatus === "completed";

  const sigStatusColors: Record<ProposalSignatureStatus, string> = {
    draft:     "bg-gray-100 text-gray-600",
    sent:      "bg-blue-100 text-blue-700",
    viewed:    "bg-yellow-100 text-yellow-700",
    completed: "bg-green-100 text-green-700",
    declined:  "bg-red-100 text-red-600",
    expired:   "bg-gray-100 text-gray-500",
    failed:    "bg-red-50 text-red-500",
  };
  const sigStatusLabel: Record<ProposalSignatureStatus, string> = {
    draft: "Draft", sent: "Sent", viewed: "Viewed",
    completed: "Completed", declined: "Declined", expired: "Expired", failed: "Failed",
  };

  const innerContent = (
    <div className={inline
      ? "bg-white dark:bg-gray-900 flex flex-col w-full h-full overflow-hidden"
      : "bg-white sm:rounded-xl shadow-2xl flex flex-col w-full max-w-6xl h-[100dvh] sm:h-[92vh] overflow-hidden"
    }>
        {/* Tab bar */}
        <div className="flex flex-wrap items-center justify-between border-b border-gray-200 px-2 sm:px-4 bg-white flex-shrink-0">
          <div className="flex items-center gap-1 py-1 max-w-full overflow-x-auto whitespace-nowrap">
            <button
              onClick={() => setActiveTab("editor")}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t transition-colors ${
                activeTab === "editor"
                  ? "text-gray-900 border-b-2 border-gray-900"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <FileEdit size={15} />
              PDF Editor
            </button>
            <button
              onClick={() => { setActiveTab("view"); setSelectedElementId(null); }}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t transition-colors ${
                activeTab === "view"
                  ? "text-gray-900 border-b-2 border-gray-900"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <Eye size={15} />
              PDF View
            </button>
            {/* Recipients tab — only shown when editing a quote proposal */}
            {(quoteId || (inline && projectId)) && (
              <button
                onClick={() => { setActiveTab("recipients"); setSelectedElementId(null); }}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t transition-colors ${
                  activeTab === "recipients"
                    ? "text-gray-900 border-b-2 border-gray-900"
                    : "text-gray-500 hover:text-gray-700"
                }`}
              >
                <Users size={15} />
                Recipients
                {recipients.length > 0 && (
                  <span className="ml-0.5 bg-gray-200 text-gray-700 text-xs font-semibold rounded-full w-4 h-4 flex items-center justify-center">
                    {recipients.length}
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 py-1">
            {inline && isProjectDraft && !initializing && (
              <button className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
                disabled={loading || uploading || loadFailed}
                onClick={() => {
                  if ((canUndo || draftEdited.current) && !confirm("Choosing a template will replace your draft pages. Continue?")) return;
                  setShowProposalGenerator(true);
                }}>Choose template</button>
            )}
            {inline && (isProjectDraft || initializing || !quoteId) && projectAction}
            {inline && (isProjectDraft || initializing || !quoteId) ? null : inline ? (
              <div className="relative flex items-center gap-2" ref={sendDropdownRef}>
                {/* Signature status badge */}
                {signatureStatus && (
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${sigStatusColors[signatureStatus]}`}>
                    {sigStatusLabel[signatureStatus]}
                  </span>
                )}

                {projectAction}
                {isDocumentLocked ? (
                  /* ── Actions dropdown (document locked / already sent) ── */
                  <>
                    <button
                      onClick={() => setSendDropdownOpen((v) => !v)}
                      className="flex items-center gap-1.5 text-sm font-semibold text-white bg-[#2d4a2d] hover:bg-[#243d24] transition-colors px-3.5 py-1.5 rounded-md"
                    >
                      Actions
                      <ChevronDown size={12} strokeWidth={2.5} />
                    </button>

                    {sendDropdownOpen && (
                      <div className="absolute right-0 top-full mt-1 z-50 w-52 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl overflow-hidden">
                        {/* Completed: signed PDF + audit trail; Sent/Viewed: share link */}
                        {signatureStatus === "completed" ? (
                          <>
                            {quoteId && (
                              <a
                                href={`/api/firma/download-signed?quoteId=${quoteId}&view=1`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setSendDropdownOpen(false)}
                                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                              >
                                <Download size={14} className="text-gray-400" />
                                View signed document
                              </a>
                            )}
                            {auditTrailUrl && (
                              <a
                                href={auditTrailUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setSendDropdownOpen(false)}
                                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                              >
                                <ExternalLink size={14} className="text-gray-400" />
                                Audit trail
                              </a>
                            )}
                          </>
                        ) : (
                          <button
                            onClick={() => {
                              setSendDropdownOpen(false);
                              setShareLinkOpen(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                          >
                            <Link2 size={14} className="text-gray-400" />
                            Share via link
                          </button>
                        )}
                        {/* Download PDF — always available regardless of signature status */}
                        <button
                          onClick={() => {
                            setSendDropdownOpen(false);
                            handleDownloadPDF();
                          }}
                          disabled={downloadingPDF}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          <Download size={14} className="text-gray-400" />
                          {downloadingPDF ? "Generating…" : "Download PDF"}
                        </button>
                        <button
                          onClick={() => {
                            setSendDropdownOpen(false);
                            setEditDocumentModalOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                        >
                          <FileEdit size={14} className="text-gray-400" />
                          Edit document
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  /* ── Send dropdown (document editable / not yet sent) ── */
                  <>
                    <button
                      onClick={() => setSendDropdownOpen((v) => !v)}
                      aria-expanded={sendDropdownOpen}
                      disabled={downloadingPDF || uploading || preparingLink}
                      className={`flex items-center gap-1.5 text-sm font-semibold text-white bg-[#2d4a2d] hover:bg-[#243d24] disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${projectAction && !preparingLink && !downloadingPDF ? "h-8 w-24 justify-center" : "px-3.5 py-1.5"} rounded-md`}
                    >
                      {preparingLink ? "Saving…" : downloadingPDF ? "Generating PDF…" : "Send"}
                      <ChevronDown size={12} strokeWidth={2.5} />
                    </button>

                    {sendDropdownOpen && (
                      <div className="absolute right-0 top-full mt-1 z-50 w-60 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl overflow-hidden">
                        <div className="border-b border-gray-100 px-4 py-3 text-xs text-gray-500">
                          {pages.length} {pages.length === 1 ? "page" : "pages"} · {recipients.length} {recipients.length === 1 ? "recipient" : "recipients"}
                          <button type="button" className="block mt-1 text-emerald-700 font-medium hover:underline"
                            onClick={() => {
                              setSendDropdownOpen(false);
                              setSelectedElementId(null);
                              setActiveTab("recipients");
                            }}>
                            {recipients.length ? "Review recipients" : "Add recipients"}
                          </button>
                        </div>
                        <button
                          onClick={() => {
                            setSendDropdownOpen(false);
                            handleDownloadPDF();
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                        >
                          <Download size={14} className="text-gray-400" />
                          {downloadingPDF ? "Generating…" : "Download PDF"}
                        </button>
                        <button
                          onClick={() => {
                            setSendDropdownOpen(false);
                            setPreparingLink(true);
                            doSilentSave().then((ok) => {
                              if (ok) setShareLinkOpen(true);
                              else toast.error("Save the proposal before sharing.");
                            }).catch(() => toast.error("Unable to save. Please try again."))
                              .finally(() => setPreparingLink(false));
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                        >
                          <Link2 size={14} className="text-gray-400" />
                          Share signing link
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <span className="text-xs text-gray-400">{headerLabel}</span>
                <button
                  onClick={onClose}
                  className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                  title="Close"
                >
                  <X size={16} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Toolbar (editor only) — greyed out while document is locked */}
        {activeTab === "editor" && (
          <ProposalEditorToolbar
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            selectedStyles={selectedElement?.styles ?? null}
            onStyleChange={handleStyleChange}
            onFontSizeChange={handleFontSizeChange}
            commandStates={selectedElement?.type === "custom_variable" ? undefined : commandStates}
            disabled={isDocumentLocked}
          />
        )}

        {/* Document-state banner */}
        {isDocumentLocked && (
          signatureStatus === "completed" ? (
            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-green-50 border-b border-green-100 flex-shrink-0">
              <CheckCircle2 size={15} className="text-green-600 flex-shrink-0" />
              <p className="text-sm font-medium text-green-800">
                {"It's a wrap! This document has been completed by all participants."}
              </p>
            </div>
          ) : signatureStatus === "viewed" ? (
            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border-b border-amber-100 flex-shrink-0">
              <ArrowRight size={14} className="text-amber-500 flex-shrink-0" />
              <p className="text-sm text-amber-800">
                The document has been opened by a recipient and is awaiting signatures.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border-b border-amber-100 flex-shrink-0">
              <ArrowRight size={14} className="text-amber-500 flex-shrink-0" />
              <p className="text-sm text-amber-800">
                The document has been sent. Click the links to share and sign the document.
              </p>
            </div>
          )
        )}

        {/* Body */}
        <div className="flex flex-1 overflow-hidden relative">
          {activeTab === "recipients" ? (
            /* ── Recipients panel — always rendered immediately, no loading gate ── */
            <div className="flex-1 overflow-hidden">
              <ProposalRecipientsPanel
                recipients={recipients}
                onChange={setRecipients}
                organizationId={organizationId}
              />
            </div>
          ) : initializing ? (
            <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
              Loading template…
            </div>
          ) : signatureStatus === "completed" && quoteId ? (
            /* ── Completed: show the signed PDF instead of the editable draft ── */
            <div className="flex-1 overflow-auto bg-gray-100 flex flex-col items-center">
              <div className="w-full max-w-[850px] mx-auto py-5 px-4 flex flex-col gap-3 min-h-full">
                <div className="flex items-center justify-between px-1">
                  <p className="text-sm font-medium text-gray-600">Completed signed document</p>
                  <a
                    href={`/api/firma/download-signed?quoteId=${quoteId}&view=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-blue-600 hover:underline"
                  >
                    Open in new tab
                    <ExternalLink size={11} />
                  </a>
                </div>
                <iframe
                  src={`/api/firma/download-signed?quoteId=${quoteId}&view=1`}
                  title="Signed document"
                  className="w-full flex-1 min-h-[800px] rounded-lg border border-gray-200 shadow bg-white"
                />
              </div>
            </div>
          ) : (
            <>
              <ProposalCanvas
                scale={canvasScale}
                pages={pages}
                activePageIndex={activePageIndex}
                selectedElementId={selectedElementId}
                isReadOnly={isDocumentLocked || activeTab === "view" || (isProjectDraft && loading)}
                overflowedElementIds={overflowedElementIds}
                onAddToNextPage={handleAddToNextPage}
                onSelectElement={setSelectedElementId}
                onDeselectElement={() => setSelectedElementId(null)}
                onMoveElement={moveElement}
                onCommitMove={commitMove}
                onResizeElement={resizeElement}
                onCommitResize={commitResize}
                onAlignImage={handleAlignImage}
                onDuplicateElement={duplicateElement}
                onDeleteElement={deleteElement}
                onContentChange={(id, content) =>
                  updateElementContent(id, content, activePageIndex)
                }
                onFieldFontSize={(id, fontSize) => updateElementStyles(id, { fontSize }, activePageIndex)}
                onCustomVarSync={syncCustomVarContentByName}
                onVariableNameChange={(id, name) =>
                  updateElementVariableName(id, name, activePageIndex)
                }
                onHeightChange={handleHeightChange}
                onInsertAfter={handleInsertAfter}
                onRequestAddElement={(anchorX, anchorY) => {
                  setQuickAddAnchor({ x: anchorX, y: anchorY });
                  setInsertAfterId(null);
                  setShowQuickAdd(true);
                }}
                onSetActivePage={setActivePageIndex}
                onInsertPage={insertPageAt}
                onDuplicatePage={duplicatePage}
                onDeletePage={deletePage}
                onUploadFile={handleUploadFile}
                recipients={recipients}
                onChangeQuote={handleChangeQuoteElement}
                onAddQuotePage={handleRequestAddQuotePage}
                onChangeQuotePage={handleChangeQuotePage}
              />

              {/* Right panel */}
              {activeTab === "editor" && (
                <ProposalFieldManager
                  pages={pages}
                  selectedElementId={selectedElementId}
                  onSelectElement={setSelectedElementId}
                  onNavigateToPage={setActivePageIndex}
                />
              )}
            </>
          )}
        </div>


        {/* Change Quote picker overlay */}
        {changeQuoteElementId && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl w-80 max-h-[70vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
                <span className="text-sm font-semibold text-gray-700">Change Quote</span>
                <button
                  onClick={() => setChangeQuoteElementId(null)}
                  className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="px-3 py-2 flex-shrink-0">
                <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                  <Search size={13} className="text-gray-400 flex-shrink-0" />
                  <input
                    autoFocus
                    type="text"
                    value={changeQuoteSearch}
                    onChange={(e) => setChangeQuoteSearch(e.target.value)}
                    placeholder="Search quotes…"
                    className="flex-1 text-sm bg-transparent focus:outline-none text-gray-700 placeholder-gray-400"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-2 pb-2 min-h-0">
                {availableQuotes
                  .filter(
                    (q) =>
                      q.quote_name.toLowerCase().includes(changeQuoteSearch.toLowerCase()) ||
                      q.quote_number.toLowerCase().includes(changeQuoteSearch.toLowerCase())
                  )
                  .map((q) => (
                    <button
                      key={q.id}
                      onClick={() => handleConfirmChangeQuote(q.id, q.quote_name, q.quote_number)}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-green-50 transition-colors"
                    >
                      <p className="text-sm font-medium text-gray-800 truncate">
                        #{q.quote_number} — {q.quote_name}
                      </p>
                    </button>
                  ))}
                {availableQuotes.length === 0 && (
                  <p className="text-xs text-gray-400 italic text-center py-6">No quotes found.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Add Quote Page picker overlay */}
        {addQuotePageAtIndex !== null && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl w-80 max-h-[70vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
                <span className="text-sm font-semibold text-gray-700">Select a Quote</span>
                <button
                  onClick={() => setAddQuotePageAtIndex(null)}
                  className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                >
                  <X size={14} />
                </button>
              </div>
              {/* Current quote shortcut */}
              {quoteId && (() => {
                const current = availableQuotes.find((q) => q.id === quoteId);
                return current ? (
                  <div className="px-3 pt-3 pb-2 flex-shrink-0">
                    <button
                      onClick={() => handleConfirmAddQuotePage(current.id, current.quote_name, current.quote_number)}
                      className="w-full flex items-center gap-2 px-3 py-2.5 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors text-left"
                    >
                      <Plus size={14} className="flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate leading-tight">Use current quote</p>
                        <p className="text-xs text-green-200 truncate leading-tight">
                          #{current.quote_number} — {current.quote_name}
                        </p>
                      </div>
                    </button>
                  </div>
                ) : null;
              })()}
              <div className="px-3 py-2 flex-shrink-0">
                <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                  <Search size={13} className="text-gray-400 flex-shrink-0" />
                  <input
                    autoFocus
                    type="text"
                    value={addQuotePageSearch}
                    onChange={(e) => setAddQuotePageSearch(e.target.value)}
                    placeholder="Search quotes…"
                    className="flex-1 text-sm bg-transparent focus:outline-none text-gray-700 placeholder-gray-400"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-2 pb-2 min-h-0">
                {availableQuotes
                  .filter(
                    (q) =>
                      q.quote_name.toLowerCase().includes(addQuotePageSearch.toLowerCase()) ||
                      q.quote_number.toLowerCase().includes(addQuotePageSearch.toLowerCase())
                  )
                  .map((q) => (
                    <button
                      key={q.id}
                      onClick={() => handleConfirmAddQuotePage(q.id, q.quote_name, q.quote_number)}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-green-50 transition-colors"
                    >
                      <p className="text-sm font-medium text-gray-800 truncate">
                        #{q.quote_number} — {q.quote_name}
                      </p>
                    </button>
                  ))}
                {availableQuotes.length === 0 && (
                  <p className="text-xs text-gray-400 italic text-center py-6">No quotes found.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Change Quote Page picker overlay */}
        {changeQuotePageIndex !== null && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl w-80 max-h-[70vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
                <span className="text-sm font-semibold text-gray-700">Change Quote</span>
                <button
                  onClick={() => setChangeQuotePageIndex(null)}
                  className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="px-3 py-2 flex-shrink-0">
                <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                  <Search size={13} className="text-gray-400 flex-shrink-0" />
                  <input
                    autoFocus
                    type="text"
                    value={changeQuotePageSearch}
                    onChange={(e) => setChangeQuotePageSearch(e.target.value)}
                    placeholder="Search quotes…"
                    className="flex-1 text-sm bg-transparent focus:outline-none text-gray-700 placeholder-gray-400"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-2 pb-2 min-h-0">
                {availableQuotes
                  .filter(
                    (q) =>
                      q.quote_name.toLowerCase().includes(changeQuotePageSearch.toLowerCase()) ||
                      q.quote_number.toLowerCase().includes(changeQuotePageSearch.toLowerCase())
                  )
                  .map((q) => (
                    <button
                      key={q.id}
                      onClick={() => handleConfirmChangeQuotePage(q.id, q.quote_name, q.quote_number)}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-green-50 transition-colors"
                    >
                      <p className="text-sm font-medium text-gray-800 truncate">
                        #{q.quote_number} — {q.quote_name}{q.id === changeQuotePageOldId && " (Refresh)"}
                      </p>
                    </button>
                  ))}
                {availableQuotes.length === 0 && (
                  <p className="text-xs text-gray-400 italic text-center py-6">No quotes found.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* First-time proposal generator */}
        {showProposalGenerator && (quoteId || isProjectDraft) && (
          <ProposalGeneratorModal
            currentProjectName={currentQuoteMeta?.project_name}
            currentQuoteName={currentQuoteMeta?.quote_name ?? quoteName}
            proposals={orgProposals}
            loading={loadingOrgProposals || initializing}
            onUseOrgTemplate={() => void applyOrgTemplateSeed()}
            onSelectProposal={(id) => void applyFromExistingProposal(id)}
            onClose={() => {
              if (!templateId && (!isProjectDraft || !draftEdited.current)) {
                onClose();
              } else {
                setShowProposalGenerator(false);
              }
            }}
          />
        )}

        {/* Edit document confirmation modal */}
        {editDocumentModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Edit this document?
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {"The current signing link will be invalidated. Your signature and initials fields will stay in place, but you'll need to resend the document so recipients can sign the updated version."}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setEditDocumentModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleEditDocument}
                  className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                >
                  Edit document
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div data-footer className="flex flex-wrap gap-2 items-center justify-between px-3 sm:px-5 py-2 border-t border-gray-200 bg-white flex-shrink-0">
          {/* Add element — hidden while document is locked */}
          {activeTab === "editor" && !isDocumentLocked ? (
            <div className="flex items-center gap-3 relative">
              <button
                onClick={(e) => {
                  // Anchor to the footer bar so the popover appears just above it, centered
                  const rect = e.currentTarget.closest("footer, [data-footer]")?.getBoundingClientRect()
                    ?? e.currentTarget.getBoundingClientRect();
                  setQuickAddAnchor({ x: window.innerWidth / 2, y: rect.top });
                  setInsertAfterId(null);
                  setShowQuickAdd((v) => !v);
                }}
                className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors"
                title="Add element"
              >
                <Plus size={15} />
                Add element
              </button>

              <div className="hidden lg:flex items-center gap-1 border-l pl-2">
                {([{ type: "text", label: "Text", Icon: Type }, { type: "image", label: "Image", Icon: ImageIcon }] as const).map(({ type, label, Icon }) => (
                  <button type="button" key={type} title={`Add ${label.toLowerCase()} to this page`}
                    className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
                    onClick={() => {
                      setShowQuickAdd(false);
                      setInsertAfterId(null);
                      addElement(type, activePageIndex);
                    }}>
                    <Icon size={15} />{label}
                  </button>
                ))}
              </div>
              {showQuickAdd && quickAddAnchor && (
                <ProposalQuickAdd
                  anchorX={quickAddAnchor.x}
                  anchorY={quickAddAnchor.y}
                  customVariables={customVariables}
                  lockedVariables={STANDARD_VARIABLE_NAMES}
                  onAdd={handleAddElement}
                  onClose={() => { setShowQuickAdd(false); setInsertAfterId(null); }}
                  onAddVariable={handleAddVariableToDoc}
                  onSaveNewVariable={handleSaveNewVariable}
                  onDeleteVariable={handleDeleteVariable}
                  onRenameVariable={handleRenameVariable}
                  quotes={availableQuotes}
                  currentQuoteId={quoteId}
                  onAddQuote={handleAddQuote}
                />
              )}
            </div>
          ) : (
            <div />
          )}

          {activeTab === "editor" && !isDocumentLocked && (
            <div className="flex items-center gap-2 text-xs text-gray-600">
              {selectedElement && selectedElement.type !== "quote" && (
                <>
                  {(selectedElement.type === "text" || selectedElement.type === "custom_variable") && (
                    <span className="hidden xl:inline text-gray-500" title="Shift + arrow moves 10 px. Enter edits. Escape returns to positioning.">
                      ↑ ↓ ← → Nudge · Shift ×10
                    </span>
                  )}
                  <span className="hidden lg:inline tabular-nums text-gray-500">
                    X {Math.round(selectedElement.x)} · Y {Math.round(selectedElement.y)} · W {Math.round(selectedElement.w)}
                  </span>
                  {selectedElement.type === "custom_variable" && (
                    <button type="button" className="rounded-md border px-2 py-1.5 text-emerald-800 hover:bg-emerald-50"
                      onClick={() => {
                        const { id, x, y, variableName, content, styles } = selectedElement;
                        const size = fieldSize(variableName ?? "", content ?? "", styles);
                        const floor = (pages[activePageIndex].pageHeight ?? PAGE_HEIGHT) - 40;
                        resizeElement(id, Math.min(size.w, PAGE_WIDTH - x), Math.min(size.h, floor - y), x, y, activePageIndex);
                        commitResize(id, activePageIndex, pages);
                      }}>Fit to text</button>
                  )}
                  <div className="flex rounded-md border border-gray-200 bg-white" role="group" aria-label="Align element on page">
                    {[
                      { label: "Align box left", Icon: AlignHorizontalJustifyStart, x: 40 },
                      { label: "Center box", Icon: AlignHorizontalJustifyCenter, x: (PAGE_WIDTH - selectedElement.w) / 2 },
                      { label: "Align box right", Icon: AlignHorizontalJustifyEnd, x: PAGE_WIDTH - 40 - selectedElement.w },
                    ].map(({ label, Icon, x }) => (
                      <button key={label} type="button" title={label} aria-label={label}
                        className="p-2 hover:bg-emerald-50 hover:text-emerald-800"
                        onClick={() => handleAlignImage(selectedElement.id, x)}>
                        <Icon size={15} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              <select aria-label="Canvas zoom" title="Canvas zoom" value={canvasScale}
                className="h-8 rounded-md border border-gray-200 bg-white px-2 tabular-nums"
                onChange={(event) => setCanvasScale(Number(event.target.value))}>
                {[0.5, 0.67, PAGE_SCALE, 1, 1.25, 1.5, 2].map((scale) => (
                  <option key={scale} value={scale}>{Math.round(scale * 100)}%</option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={onChooseQuote ?? handleSave}
            disabled={initializing || loadFailed || loading || uploading || isDocumentLocked || (inline && !quoteId && !onChooseQuote)}
            className="flex items-center gap-2 px-5 py-2 bg-green-600 text-white text-sm font-semibold rounded-lg hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            <Save size={15} />
            {onChooseQuote ? "Attach quote" : saveLabel}
          </button>
        </div>
      </div>
  );

  const shareLinkModal = quoteId ? (
    <ProposalShareLinkModal
      isOpen={shareLinkOpen}
      onClose={() => setShareLinkOpen(false)}
      quoteId={quoteId}
      quoteName={quoteName}
      recipients={recipients}
      pages={pages}
      existingLinks={existingSignerLinks}
      currentSignatureStatus={signatureStatus}
      onLinksGenerated={(status, links) => {
        setSignatureStatus(status);
        if (links && links.length > 0) setExistingSignerLinks(links);
      }}
      onRefreshStatus={() => { void refreshSignatureStatus(); }}
    />
  ) : null;

  if (inline) return <>{innerContent}{shareLinkModal}</>;

  return (
    <>
      {shareLinkModal}
      <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
        {innerContent}
      </div>
    </>
  );
}
