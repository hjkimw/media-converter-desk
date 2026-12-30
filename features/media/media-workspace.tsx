"use client";

import { saveAs } from "file-saver";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SlotNumber } from "@/components/ui/slot-number";
import { BrandMark, CatGraphic } from "@/components/ui/graphics";
import {
  ArrowRightIcon,
  CloseIcon,
  ErrorCircleIcon,
  GitHubIcon,
  HelpIcon,
  ImageIcon,
  SettingsIcon,
  VideoIcon,
} from "@/components/ui/icons";
import { PROJECT_AUTHOR, PROJECT_AUTHOR_URL, PROJECT_NAME } from "@/constants/project";
import { DownloadPanel } from "@/features/download/download-panel";
import { ImageSettingsPanel } from "@/features/image/image-settings-panel";
import { ArchiveNameField, ArchiveNamingPanel } from "@/features/media/archive-naming-panel";
import { BatchFileList, type BatchFileListHandle } from "@/features/media/batch-file-list";
import { OutputNamingPanel } from "@/features/media/output-naming-panel";
import { PreviewPanel } from "@/features/media/preview-panel";
import { QualityGuideBanner } from "@/features/media/quality-guide-banner";
import { ZoomMarginHint } from "@/features/media/zoom-hint";
import { QuickPreview } from "@/features/media/quick-preview";
import { OnboardingGuide } from "@/features/onboarding/onboarding-guide";
import { ThemeToggle } from "@/features/theme/theme-toggle";
import { FileUploader } from "@/features/upload/file-uploader";
import { VideoSettingsPanel } from "@/features/video/video-settings-panel";
import { MOBILE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useModal } from "@/hooks/use-modal";
import { useSavedSession } from "@/hooks/use-saved-session";
import { processVideoInBrowser } from "@/lib/ffmpeg/client";
import { processImageInBrowser } from "@/lib/image/process-image";
import { createUniqueArchivePath, getArchiveFilename, getZipOutputPath } from "@/lib/media/archive";
import { getDownloadDeliveryMode } from "@/lib/media/download-selection";
import { createOutputFilename } from "@/lib/media/filenames";
import { getMediaFolderKey, getMediaFolderLabel } from "@/lib/media/folders";
import { formatBytes, formatPercentChange } from "@/lib/media/format";
import { extractMediaMetadata } from "@/lib/media/metadata";
import {
  DEFAULT_LEFT_PANEL_WIDTH,
  MAX_LEFT_PANEL_WIDTH,
  MIN_LEFT_PANEL_WIDTH,
  clampLeftPanelWidth,
  readStoredInspectorOpen,
  readStoredLeftPanelWidth,
  writeStoredInspectorOpen,
  writeStoredLeftPanelWidth,
} from "@/lib/media/panel-layout";
import { getImageSettingsSummary, getVideoSettingsSummary } from "@/lib/media/settings-summary";
import { isOnboardingDismissed } from "@/lib/onboarding";
import { getBrowserVideoDecision } from "@/lib/video/capability";
import { validateMediaFile } from "@/lib/validation/media-validation";
import { useMediaStore } from "@/stores/media-store";
import { cn } from "@/lib/utils";
import type {
  ApiError,
  ImageMetadata,
  ImageProcessOptions,
  MediaType,
  ProcessResult,
  UploadedMedia,
  VideoMetadata,
  VideoProcessOptions,
} from "@/types/media";

const PANEL_RESIZE_STEP = 16;

type UploadErrorItem = {
  id: string;
  fileName: string;
  error: ApiError;
};

/** 담아 둔 목록을 떠나지 않도록 새 탭으로 엽니다. */
const AUTHOR_LINK_PROPS = {
  "aria-label": `@${PROJECT_AUTHOR} GitHub 프로필 새 탭에서 열기`,
  href: PROJECT_AUTHOR_URL,
  rel: "noopener noreferrer",
  target: "_blank",
};

function AuthorLabel({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-[13px] font-semibold leading-5 text-muted-foreground transition-colors group-hover:text-ink",
        className,
      )}
    >
      <GitHubIcon className="size-4 shrink-0" />@{PROJECT_AUTHOR}
    </span>
  );
}

export function MediaWorkspace() {
  const [uploadErrors, setUploadErrors] = useState<UploadErrorItem[]>([]);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>();
  const [isInspectorOpen, setInspectorOpen] = useState(false);
  const [isRemoveCheckedConfirmOpen, setRemoveCheckedConfirmOpen] = useState(false);
  const [isRemoveAllConfirmOpen, setRemoveAllConfirmOpen] = useState(false);
  const [folderKeyPendingRemoval, setFolderKeyPendingRemoval] = useState<string>();
  const [isGuideOpen, setGuideOpen] = useState(false);
  const [isPreviewOpen, setPreviewOpen] = useState(false);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const unsavedCount = useSavedSession();
  const layoutRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const listRef = useRef<BatchFileListHandle>(null);
  const items = useMediaStore((state) => state.items);
  const selectedId = useMediaStore((state) => state.selectedId);
  const imageOptions = useMediaStore((state) => state.imageOptions);
  const videoOptions = useMediaStore((state) => state.videoOptions);
  const filenameTemplate = useMediaStore((state) => state.filenameTemplate);
  const archiveName = useMediaStore((state) => state.archiveName);
  const addItems = useMediaStore((state) => state.addItems);
  const removeItem = useMediaStore((state) => state.removeItem);
  const clearItems = useMediaStore((state) => state.clearItems);
  const updateItemName = useMediaStore((state) => state.updateItemName);
  const renameFolderGroup = useMediaStore((state) => state.renameFolderGroup);
  const reorderGroups = useMediaStore((state) => state.reorderGroups);
  const reorderItems = useMediaStore((state) => state.reorderItems);
  const selectItem = useMediaStore((state) => state.selectItem);
  const updateStatus = useMediaStore((state) => state.updateStatus);
  const updateProgress = useMediaStore((state) => state.updateProgress);
  const setResult = useMediaStore((state) => state.setResult);
  const setError = useMediaStore((state) => state.setError);
  const setMetadata = useMediaStore((state) => state.setMetadata);
  const updateImageOptions = useMediaStore((state) => state.updateImageOptions);
  const updateVideoOptions = useMediaStore((state) => state.updateVideoOptions);
  const updateFilenameTemplate = useMediaStore((state) => state.updateFilenameTemplate);
  const updateArchiveName = useMediaStore((state) => state.updateArchiveName);
  const renameResults = useMediaStore((state) => state.renameResults);

  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId),
    [items, selectedId],
  );
  const checkedItems = useMemo(() => items.filter((item) => checkedIds.has(item.id)), [checkedIds, items]);
  const isProcessing = items.some((item) => item.status === "processing" || item.status === "pending");
  // 미지원 파일은 확장자를 못 읽어 image로 분류되므로(getFallbackMediaType) 집계에서 제외합니다.
  const convertibleItems = items.filter((item) => !isUnsupportedMediaItem(item));
  const imageCount = convertibleItems.filter((item) => item.type === "image").length;
  const videoCount = convertibleItems.filter((item) => item.type === "video").length;
  const convertedItems = items.filter((item) => item.result);
  const convertedCount = convertedItems.length;
  const convertedInputSize = convertedItems.reduce((total, item) => total + item.size, 0);
  const totalInputSize = items.reduce((total, item) => total + item.size, 0);
  const totalOutputSize = items.reduce((total, item) => total + (item.result?.size ?? 0), 0);
  const selectedSize = checkedItems.reduce((total, item) => total + item.size, 0);
  const unconvertedItems = checkedItems.filter((item) =>
    needsConversion(item, item.type === "image" ? imageOptions : videoOptions),
  );
  const checkedConvertedCount = checkedItems.length - unconvertedItems.length;
  const checkedFailedCount = checkedItems.filter((item) => item.status === "failed").length;
  const checkedPendingCount = unconvertedItems.length - checkedFailedCount;
  const conversionTargets = unconvertedItems.filter(
    (item) => item.status !== "pending" && item.status !== "processing" && !isUnsupportedMediaItem(item),
  );
  const downloadableItems = checkedItems.filter((item): item is UploadedMedia & { result: ProcessResult } => Boolean(item.result));
  const downloadableCount = downloadableItems.length;
  const selectedOutputFormat =
    selectedItem?.type === "image" ? imageOptions.outputFormat : selectedItem?.type === "video" ? videoOptions.outputFormat : undefined;
  const hasItems = items.length > 0;
  const isPreviewSheetOpen = isMobile && isPreviewOpen;
  const currentPanelWidth = leftPanelWidth ?? DEFAULT_LEFT_PANEL_WIDTH;
  // 저장값을 읽기 전에는 비워 두어, 첫 페인트 전에 <html>에 적용한 너비가 그대로 보이게 합니다.
  const workspaceStyle =
    leftPanelWidth === undefined ? undefined : ({ "--source-panel-width": `${leftPanelWidth}px` } as CSSProperties);

  useModal({ isOpen: isPreviewSheetOpen, containerRef: previewRef, onClose: () => setPreviewOpen(false) });

  // 화면을 넓혔다가 다시 좁혔을 때 시트가 저절로 열려 있지 않게 합니다.
  useEffect(() => {
    if (!isMobile) {
      setPreviewOpen(false);
    }
  }, [isMobile]);

  useEffect(() => {
    try {
      setLeftPanelWidth(readStoredLeftPanelWidth(window.localStorage));
      setInspectorOpen(readStoredInspectorOpen(window.localStorage));
    } catch {
      setLeftPanelWidth(DEFAULT_LEFT_PANEL_WIDTH);
      setInspectorOpen(false);
    }
  }, []);

  useEffect(() => {
    setCheckedIds((current) => {
      const itemIds = new Set(items.map((item) => item.id));
      const next = new Set<string>();

      current.forEach((id) => {
        if (itemIds.has(id)) {
          next.add(id);
        }
      });

      return next.size === current.size ? current : next;
    });
  }, [items]);

  const handleFilesSelected = useCallback(
    (files: File[]) => {
      const addedItems = files.map(toUploadedMedia);

      setUploadErrors(addedItems.flatMap(({ error, id, name }) => (error ? [{ id, fileName: name, error }] : [])));
      addItems(addedItems);
    },
    [addItems],
  );

  const readMetadata = useCallback(
    async (item: UploadedMedia) => {
      const metadata = await extractMediaMetadata(item);

      setMetadata(item.id, metadata);
      return metadata;
    },
    [setMetadata],
  );

  // 정보를 읽는 동안 목록이 밀리지 않도록 파일부터 모두 보여주고, 정보는 여기서 하나씩 이어 읽습니다.
  const unreadItem = items.find((item) => item.status === "idle" && !item.metadata);

  useEffect(() => {
    if (!unreadItem) {
      return;
    }

    readMetadata(unreadItem).catch((error: unknown) =>
      setError(unreadItem.id, {
        code: "metadata_failed",
        message: "파일 메타데이터를 읽지 못했습니다.",
        detail: error instanceof Error ? error.message : undefined,
      }),
    );
  }, [readMetadata, setError, unreadItem]);

  const openPreview = useCallback(
    (id: string) => {
      selectItem(id);
      setPreviewOpen(isMobile);
    },
    [isMobile, selectItem],
  );

  const scrollToSourceItem = useCallback(
    (id: string) => {
      selectItem(id);
      listRef.current?.revealItem(id);
    },
    [selectItem],
  );

  const processMediaItem = useCallback(
    async (item: UploadedMedia, outputIndex?: number): Promise<ProcessResult | undefined> => {
      updateStatus(item.id, "pending", 2);
      try {
        // 추가하자마자 변환을 누르면 아직 정보를 읽기 전일 수 있습니다.
        const metadata = item.metadata ?? (await readMetadata(item));

        if (item.type === "image") {
          updateStatus(item.id, "processing", 8);
          const result = await processImageInBrowser(item.file, imageOptions, metadata as ImageMetadata, (progress) =>
            updateProgress(item.id, progress),
          );
          const namedResult = applyOutputFilename(result, item, outputIndex, filenameTemplate);
          setResult(item.id, { ...namedResult, options: imageOptions });
          return namedResult;
        }

        const videoMetadata = metadata as VideoMetadata;
        const decision = getBrowserVideoDecision({
          fileSize: item.size,
          duration: videoMetadata.duration,
          isMobile: isLikelyMobile(),
        });

        if (decision.mode === "server_recommended") {
          setError(item.id, {
            code: "server_recommended",
            message: decision.reason,
            detail: "MVP에서는 서버 FFmpeg와 대용량 큐가 스텁으로만 준비되어 있습니다.",
          });
          return undefined;
        }

        updateStatus(item.id, "processing", 6);
        const result = await processVideoInBrowser(item.file, videoOptions, videoMetadata, (progress) =>
          updateProgress(item.id, progress),
        );
        const namedResult = applyOutputFilename(result, item, outputIndex, filenameTemplate);
        setResult(item.id, { ...namedResult, options: videoOptions });
        return namedResult;
      } catch (error) {
        setError(item.id, {
          code: "processing_failed",
          message: item.type === "image" ? "이미지 변환에 실패했습니다." : "영상 변환에 실패했습니다.",
          detail: error instanceof Error ? error.message : String(error),
        });
        return undefined;
      }
    },
    [filenameTemplate, imageOptions, readMetadata, setError, setResult, updateProgress, updateStatus, videoOptions],
  );

  const downloadSingleItem = useCallback(
    async (id: string) => {
      const item = items.find((candidate) => candidate.id === id);

      if (!item || item.status === "pending" || item.status === "processing") {
        return;
      }

      const existingResult = item.result;
      if (existingResult) {
        saveAs(existingResult.blob, existingResult.outputName);
      }
    },
    [items],
  );

  const convertCheckedItems = async () => {
    for (const item of conversionTargets) {
      await processMediaItem(item, items.findIndex((candidate) => candidate.id === item.id) + 1);
    }
  };

  const downloadCheckedItems = useCallback(async () => {
    if (downloadableItems.length === 0) {
      return;
    }

    const deliveryMode = getDownloadDeliveryMode(downloadableItems.length);

    if (deliveryMode === "none") {
      return;
    }

    if (deliveryMode === "single") {
      const [{ result }] = downloadableItems;
      saveAs(result.blob, result.outputName);
      return;
    }

    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const usedPaths = new Set<string>();

    downloadableItems.forEach((item) => {
      zip.file(createUniqueArchivePath(getZipOutputPath(item), usedPaths), item.result.blob);
    });

    const blob = await zip.generateAsync({ type: "blob" });
    saveAs(blob, getArchiveFilename(archiveName));
  }, [archiveName, downloadableItems]);

  const toggleCheckedItem = useCallback((id: string) => {
    setCheckedIds((current) => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }, []);

  const toggleAllChecked = useCallback(
    (checked: boolean) => {
      setCheckedIds(checked ? new Set(items.map((item) => item.id)) : new Set());
    },
    [items],
  );

  const folderPendingRemoval = useMemo(() => {
    if (!folderKeyPendingRemoval) {
      return undefined;
    }

    const groupItems = items.filter((item) => getMediaFolderKey(item.file) === folderKeyPendingRemoval);

    return {
      count: groupItems.length,
      label: (groupItems[0] && getMediaFolderLabel(groupItems[0].file)) ?? folderKeyPendingRemoval,
    };
  }, [folderKeyPendingRemoval, items]);

  const removeFolderItems = useCallback(() => {
    const idsToRemove = items
      .filter((item) => getMediaFolderKey(item.file) === folderKeyPendingRemoval)
      .map((item) => item.id);

    idsToRemove.forEach(removeItem);
    setCheckedIds((current) => {
      const next = new Set(current);
      idsToRemove.forEach((id) => next.delete(id));
      return next;
    });
    setFolderKeyPendingRemoval(undefined);
  }, [folderKeyPendingRemoval, items, removeItem]);

  const removeCheckedItems = useCallback(() => {
    checkedItems.forEach((item) => removeItem(item.id));
    setUploadErrors((current) => current.filter((error) => !checkedIds.has(error.id)));
    setRemoveCheckedConfirmOpen(false);
  }, [checkedIds, checkedItems, removeItem]);

  const removeAllItems = useCallback(() => {
    clearItems();
    setCheckedIds(new Set());
    setUploadErrors([]);
    setRemoveAllConfirmOpen(false);
  }, [clearItems]);

  const applyTemplateToCheckedResults = useCallback(() => {
    renameResults([...checkedIds]);
  }, [checkedIds, renameResults]);

  const openInspector = useCallback(() => {
    setInspectorOpen(true);
    try {
      writeStoredInspectorOpen(window.localStorage, true);
    } catch {
      // Settings still opens when browser storage is unavailable.
    }
  }, []);

  const closeInspector = useCallback(() => {
    setInspectorOpen(false);
    try {
      writeStoredInspectorOpen(window.localStorage, false);
    } catch {
      // Settings still closes when browser storage is unavailable.
    }
  }, []);

  const commitLeftPanelWidth = useCallback((width: number) => {
    setLeftPanelWidth(width);
    try {
      writeStoredLeftPanelWidth(window.localStorage, width);
    } catch {
      // Width remains in memory when browser storage is unavailable.
    }
  }, []);

  const startLeftPanelResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      let nextWidth = currentPanelWidth;
      const startX = event.clientX;

      const handleMove = (moveEvent: PointerEvent) => {
        nextWidth = clampLeftPanelWidth(currentPanelWidth + moveEvent.clientX - startX);
        // 끄는 동안 상태를 바꾸면 매 프레임 목록과 미리보기가 다시 그려져 손을 따라오지 못합니다.
        layoutRef.current?.style.setProperty("--source-panel-width", `${nextWidth}px`);
      };

      const handleEnd = () => {
        commitLeftPanelWidth(nextWidth);
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleEnd);
        window.removeEventListener("pointercancel", handleEnd);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleEnd);
      window.addEventListener("pointercancel", handleEnd);
    },
    [commitLeftPanelWidth, currentPanelWidth],
  );

  const resizeLeftPanelByKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;

    if (direction !== 0) {
      event.preventDefault();
      commitLeftPanelWidth(clampLeftPanelWidth(currentPanelWidth + direction * PANEL_RESIZE_STEP));
    }
  };

  /*
   * 최초 접속 안내는 마운트 뒤에 판별합니다. 서버에는 쿠키가 없어
   * 렌더 중에 확인하면 하이드레이션이 어긋납니다.
   */
  useEffect(() => {
    setGuideOpen(!isOnboardingDismissed());
  }, []);

  return (
    <main className="flex min-h-[100svh] flex-col md:h-[100dvh] md:min-h-[600px]">
      <header className="safe-x mx-auto flex h-16 w-full max-w-[1760px] shrink-0 items-center gap-3">
        <BrandMark className="size-9 shrink-0 max-sm:hidden" />
        {/* 작업자는 부제가 보이는 너비에서는 제목 옆에, 그보다 좁으면 부제 자리에, 고양이가 바깥 여백으로 나가는 너비부터는 고양이 아래에 둡니다. */}
        <div className="min-w-0 flex-1 lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-x-3">
          <h1 className="truncate text-base font-bold leading-6 text-ink max-[359px]:text-sm sm:text-lg sm:leading-7">{PROJECT_NAME}</h1>
          <a
            {...AUTHOR_LINK_PROPS}
            // 보이는 크기는 한 줄에 맞추고, 누를 수 있는 영역만 44px로 넓힙니다.
            className="group relative block w-fit rounded-xs after:absolute after:-inset-3 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring min-[2048px]:hidden"
          >
            <AuthorLabel />
          </a>
          <p className="truncate text-sm leading-5 text-muted-foreground max-lg:hidden lg:col-span-2">
            이미지 용량은 가볍게 줄이고, 포맷은 원하는 대로 바꾸세요.
          </p>
        </div>
        {/* 배경 없는 버튼은 아이콘이 화면 가장자리와 줄이 맞도록 남는 여백만큼 당깁니다. */}
        <div className="-mr-2 flex shrink-0 items-center sm:gap-1">
          <Button
            aria-expanded={isInspectorOpen}
            className="max-sm:w-11 max-sm:px-0"
            size="sm"
            title="변환 설정 열기"
            onClick={isInspectorOpen ? closeInspector : openInspector}
          >
            <SettingsIcon />
            <span className="max-sm:sr-only">변환 설정</span>
          </Button>
          <Button aria-label="사용법 보기" size="icon" title="사용법 보기" variant="ghost" onClick={() => setGuideOpen(true)}>
            <HelpIcon />
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <div
        className={cn(
          "safe-x mx-auto flex w-full max-w-[1760px] flex-1 flex-col gap-3 md:grid md:min-h-0 md:grid-cols-[minmax(0,52fr)_minmax(0,48fr)] md:grid-rows-[minmax(0,1fr)_auto] md:pb-4",
          "xl:grid-cols-[var(--source-panel-width,640px)_12px_minmax(0,1fr)] xl:gap-x-0",
          // 모바일에서는 고정 실행 바에 마지막 파일이 가리지 않도록 그 높이만큼 비웁니다.
          hasItems ? "pb-[208px]" : "pb-4",
        )}
        ref={layoutRef}
        style={workspaceStyle}
      >
        <aside data-testid="source-panel" className="flex min-h-0 min-w-0 flex-col gap-3 xl:row-span-2">
          <FileUploader isCompact={hasItems} onFilesSelected={handleFilesSelected} />
          {uploadErrors.length > 0 ? (
            <div
              className="flex max-h-40 shrink-0 flex-col overflow-y-auto rounded-md bg-destructive-soft px-4 py-2 text-sm leading-5 text-destructive-deep"
              role="alert"
            >
              {uploadErrors.map((error) => (
                <div key={error.id} className="flex items-start gap-2 py-1">
                  <ErrorCircleIcon className="mt-px size-[18px] shrink-0" />
                  <p className="min-w-0">
                    <button
                      aria-label={`${error.fileName} 위치로 이동`}
                      className="break-all rounded-xs text-left font-semibold underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      type="button"
                      onClick={() => scrollToSourceItem(error.id)}
                    >
                      {error.fileName}
                    </button>{" "}
                    {error.error.message}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
          {hasItems ? (
            <section
              aria-label="파일 목록"
              data-testid="source-queue-card"
              className="flex flex-col rounded-lg bg-card md:min-h-0 md:flex-1 md:overflow-hidden"
            >
              {/* 아래 도구 줄이 요약이 아닌 폴더 목록과 한 묶음으로 보이도록, 도구 줄 위를 아래보다 넓게 띄웁니다. */}
              <div className="shrink-0 px-4 pb-7 pt-5 [container-type:inline-size] sm:px-5">
                {/* 목록이 넓으면 결과 zip 이름을 제목과 같은 줄에, 좁으면 이름이 잘리지 않게 다음 줄에 둡니다. */}
                <div className="flex flex-wrap items-center justify-between gap-3 @min-[460px]:flex-nowrap">
                  <div className="shrink-0">
                    <h2 className="text-xl font-bold leading-7 text-ink">
                      파일 목록{" "}
                      <span className="text-link" data-testid="metric-total">
                        {items.length}
                      </span>
                    </h2>
                    <p className="mt-0.5 flex items-center gap-3 text-[13px] leading-5 text-muted-foreground">
                      <span className="inline-flex items-center gap-1" data-testid="metric-images">
                        <ImageIcon className="size-4" />
                        이미지 {imageCount}
                      </span>
                      <span className="inline-flex items-center gap-1" data-testid="metric-videos">
                        <VideoIcon className="size-4" />
                        영상 {videoCount}
                      </span>
                    </p>
                  </div>
                  <ArchiveNameField
                    archiveName={archiveName}
                    className="basis-full @min-[460px]:basis-[312px]"
                    onArchiveNameChange={updateArchiveName}
                  />
                </div>
                {/*
                  결과가 나와도 앞의 두 값이 밀리지 않도록, 길어지는 결과 칸을 맨 뒤에 넓게 둡니다.
                  목록 너비를 끌어서 바꿀 수 있으므로 화면이 아닌 목록 폭을 기준으로 나눕니다.
                */}
                <dl className="mt-3 grid grid-cols-[auto_auto_1fr] gap-x-2 rounded-md bg-secondary/60 px-3 py-3 [@container_(min-width:480px)]:grid-cols-[1fr_1fr_2fr] [@container_(min-width:480px)]:gap-x-3 [@container_(min-width:480px)]:px-4">
                  <SummaryMetric label="변환 완료" testId="metric-converted">
                    {/* 변환 중 자릿수가 늘어도 뒤의 값이 밀리지 않게 합니다. */}
                    <SlotNumber minWidth={`${String(items.length).length}ch`} value={convertedCount} />
                    <span className="font-medium text-muted-foreground">/{items.length}</span>
                  </SummaryMetric>
                  <SummaryMetric
                    label="원본 용량"
                    note={
                      // 6px은 칸 사이 간격의 절반. 두 값의 한가운데에 놓이게 합니다.
                      <ArrowRightIcon className="ml-2 size-4 shrink-0 text-faint [@container_(min-width:480px)]:mx-auto [@container_(min-width:480px)]:translate-x-1.5" />
                    }
                    testId="metric-input-total-size"
                  >
                    {formatBytes(totalInputSize)}
                  </SummaryMetric>
                  <SummaryMetric
                    label="결과 용량"
                    note={
                      convertedCount > 0 ? (
                        <Badge
                          className="ml-2 [@container_(max-width:479px)]:bg-transparent [@container_(max-width:479px)]:p-0"
                          variant={totalOutputSize > convertedInputSize ? "warning" : "success"}
                        >
                          {formatPercentChange(convertedInputSize, totalOutputSize)}
                        </Badge>
                      ) : null
                    }
                    testId="metric-output-total-size"
                  >
                    {convertedCount > 0 ? formatBytes(totalOutputSize) : <span className="text-faint">-</span>}
                  </SummaryMetric>
                </dl>
              </div>
              <BatchFileList
                ref={listRef}
                checkedIds={checkedIds}
                items={items}
                selectedId={selectedId}
                onDownload={(id) => {
                  void downloadSingleItem(id);
                }}
                onRemove={removeItem}
                onRemoveFolder={setFolderKeyPendingRemoval}
                onRename={updateItemName}
                onRenameFolder={renameFolderGroup}
                onReorderGroup={reorderGroups}
                onReorder={reorderItems}
                onSelect={openPreview}
                onToggleAll={toggleAllChecked}
                onRemoveAll={() => setRemoveAllConfirmOpen(true)}
                onRemoveChecked={() => setRemoveCheckedConfirmOpen(true)}
                onToggleChecked={toggleCheckedItem}
              />
              {unsavedCount > 0 ? (
                <p
                  className="shrink-0 bg-warning-soft px-4 py-2.5 text-[13px] leading-5 text-warning-deep sm:px-5"
                  role="status"
                >
                  파일 {unsavedCount}개는 임시 저장하지 못해, 새로고침하면 목록에서 사라집니다.
                </p>
              ) : null}
            </section>
          ) : (
            <div className="hidden flex-1 rounded-lg bg-card md:restoring:block" />
          )}
        </aside>

        <div
          aria-label="파일 목록 너비 조절"
          aria-orientation="vertical"
          aria-valuemax={MAX_LEFT_PANEL_WIDTH}
          aria-valuemin={MIN_LEFT_PANEL_WIDTH}
          aria-valuenow={currentPanelWidth}
          className="group hidden touch-none cursor-col-resize items-center justify-center focus-visible:outline-hidden xl:row-span-2 xl:flex"
          role="separator"
          tabIndex={0}
          title="끌어서 목록 너비 조절"
          onKeyDown={resizeLeftPanelByKey}
          onPointerDown={startLeftPanelResize}
        >
          <span className="h-12 w-1 rounded-full bg-input/60 transition-colors duration-150 group-hover:bg-link group-focus-visible:bg-link group-focus-visible:ring-2 group-focus-visible:ring-ring group-active:bg-link" />
        </div>

        {isPreviewSheetOpen ? (
          <div aria-hidden="true" className="scrim fixed inset-0 z-[45] animate-fade" onClick={() => setPreviewOpen(false)} />
        ) : null}
        <section
          {...(isPreviewSheetOpen ? { "aria-label": "미리보기", "aria-modal": true, role: "dialog" } : {})}
          className={cn(
            "flex min-h-0 min-w-0 flex-col ease-soft md:relative max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:h-[92dvh] max-md:duration-300",
            // 열 때는 바로 보여야 안쪽으로 포커스를 옮길 수 있고, 닫을 때는 다 내려간 뒤에 숨겨야 합니다.
            isPreviewSheetOpen
              ? "max-md:transition-transform"
              : "max-md:invisible max-md:translate-y-full max-md:transition-[translate,visibility]",
          )}
          data-testid="media-main-panel"
          ref={previewRef}
        >
          <PreviewPanel
            action={
              <Button
                aria-label="미리보기 닫기"
                className="-mt-2 md:hidden"
                size="icon"
                variant="ghost"
                onClick={() => setPreviewOpen(false)}
              >
                <CloseIcon />
              </Button>
            }
            imageOptions={selectedItem?.type === "image" ? imageOptions : undefined}
            item={selectedItem}
            settings={
              selectedItem?.type === "video" ? getVideoSettingsSummary(videoOptions) : getImageSettingsSummary(imageOptions)
            }
            onDownload={(id) => {
              void downloadSingleItem(id);
            }}
            onImageOptionsChange={updateImageOptions}
          />
          {selectedItem ? <ZoomMarginHint /> : null}
          {selectedItem?.type === "video" ? null : <QualityGuideBanner selectedFormat={imageOptions.outputFormat} />}
          {/* 구석에 고정하면 다운로드 버튼을 가리므로 실행 바 위에 앉히고, 바깥 여백이 생기는 너비부터 그 여백의 아래에 둡니다.
              앞은 추천 품질 배너의 가운데(패널 끝 864px + 간격 10px + 배너 절반 144px), 뒤는 배너를 펼치지 못하는 좁은 여백의 가운데입니다.
              창이 낮으면 정보 표가 스크롤되면서 고양이 뒤로 지나가므로 숨깁니다. */}
          <a
            {...AUTHOR_LINK_PROPS}
            className="group absolute -bottom-3 right-2 flex flex-col items-center gap-2 rounded-md transition-[scale] duration-150 ease-soft active:scale-[0.97] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring max-md:hidden xl:right-5 max-[2048px]:[@media(max-height:679px)]:hidden min-[2048px]:fixed min-[2048px]:bottom-4 min-[2048px]:left-[min(50%+1018px,75%+432px)] min-[2048px]:right-auto! min-[2048px]:-translate-x-1/2"
            title={AUTHOR_LINK_PROPS["aria-label"]}
          >
            <CatGraphic className="w-12 lg:w-[60px] xl:w-[76px]" />
            <AuthorLabel className="hidden min-[2048px]:flex" />
          </a>
        </section>

        <DownloadPanel
          className={cn(
            "fixed inset-x-0 bottom-0 z-40 rounded-t-lg shadow-floating md:static md:z-auto md:col-span-2 md:shadow-none xl:col-span-1 xl:col-start-3",
            !hasItems && "max-md:hidden",
          )}
          conversionCount={conversionTargets.length}
          convertedCount={checkedConvertedCount}
          downloadableCount={downloadableCount}
          failedCount={checkedFailedCount}
          isProcessing={Boolean(isProcessing)}
          pendingCount={checkedPendingCount}
          selectedCount={checkedItems.length}
          selectedSize={selectedSize}
          onConvertSelected={() => {
            void convertCheckedItems();
          }}
          onDownloadSelected={() => {
            void downloadCheckedItems();
          }}
        >
          {isMobile && selectedItem ? <QuickPreview item={selectedItem} onOpen={() => setPreviewOpen(true)} /> : null}
        </DownloadPanel>
      </div>

      <InspectorDrawer
        checkedCount={checkedItems.length}
        isOpen={isInspectorOpen}
        outputFormat={selectedOutputFormat}
        selectedItem={selectedItem}
        archiveName={archiveName}
        filenameTemplate={filenameTemplate}
        imageOptions={imageOptions}
        videoOptions={videoOptions}
        onApplyTemplate={applyTemplateToCheckedResults}
        onClose={closeInspector}
        onFilenameTemplateChange={updateFilenameTemplate}
        onArchiveNameChange={updateArchiveName}
        onImageOptionsChange={updateImageOptions}
        onVideoOptionsChange={updateVideoOptions}
      />

      <ConfirmDialog
        confirmLabel={`${checkedItems.length}개 삭제`}
        description={`체크한 ${checkedItems.length}개 항목과 변환 결과가 사라집니다. 이 동작은 되돌릴 수 없습니다.`}
        destructive
        open={isRemoveCheckedConfirmOpen}
        title="선택한 항목을 삭제할까요?"
        onCancel={() => setRemoveCheckedConfirmOpen(false)}
        onConfirm={removeCheckedItems}
      />

      <ConfirmDialog
        confirmLabel={`${items.length}개 삭제`}
        description={`목록에 있는 ${items.length}개 항목과 변환 결과가 모두 사라집니다. 이 동작은 되돌릴 수 없습니다.`}
        destructive
        open={isRemoveAllConfirmOpen}
        title="목록을 모두 삭제할까요?"
        onCancel={() => setRemoveAllConfirmOpen(false)}
        onConfirm={removeAllItems}
      />

      <OnboardingGuide open={isGuideOpen} onClose={() => setGuideOpen(false)} />

      <ConfirmDialog
        confirmLabel="그룹 삭제"
        description={`"${folderPendingRemoval?.label ?? ""}" 그룹의 ${folderPendingRemoval?.count ?? 0}개 항목과 변환 결과가 사라집니다. 이 동작은 되돌릴 수 없습니다.`}
        destructive
        open={Boolean(folderKeyPendingRemoval)}
        title="이 그룹을 삭제할까요?"
        onCancel={() => setFolderKeyPendingRemoval(undefined)}
        onConfirm={removeFolderItems}
      />
    </main>
  );
}

/** 목록 요약의 한 칸. 이름은 작게, 값은 크게 두어 숫자부터 읽히게 합니다. */
function SummaryMetric({
  children,
  label,
  note,
  testId,
}: {
  children: ReactNode;
  label: string;
  note?: ReactNode;
  testId: string;
}) {
  return (
    <div className="min-w-0 whitespace-nowrap" data-testid={testId}>
      <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
      {/* 폭이 모자라면 덧붙인 값이 다음 줄로 넘어가 가려집니다. 상자 밖으로 삐져나오거나 반쯤 잘리지 않습니다. */}
      <dd className={cn("flex h-6 items-center text-base font-bold text-ink", note && "flex-wrap overflow-hidden")}>
        {children}
        {note}
      </dd>
    </div>
  );
}

const INSPECTOR_DESCRIPTIONS: Record<MediaType, string> = {
  image: "추가한 이미지 전체에 적용됩니다.",
  video: "추가한 영상 전체에 적용됩니다.",
};

/** 변환 설정 창. 모바일에서는 아래에서, 넓은 화면에서는 오른쪽에서 나옵니다. */
function InspectorDrawer({
  isOpen,
  selectedItem,
  checkedCount,
  outputFormat,
  archiveName,
  filenameTemplate,
  imageOptions,
  videoOptions,
  onClose,
  onApplyTemplate,
  onArchiveNameChange,
  onFilenameTemplateChange,
  onImageOptionsChange,
  onVideoOptionsChange,
}: {
  isOpen: boolean;
  selectedItem?: UploadedMedia;
  checkedCount: number;
  outputFormat?: string;
  archiveName: string;
  filenameTemplate: string;
  imageOptions: ImageProcessOptions;
  videoOptions: VideoProcessOptions;
  onClose: () => void;
  onApplyTemplate: () => void;
  onArchiveNameChange: (name: string) => void;
  onFilenameTemplateChange: (template: string) => void;
  onImageOptionsChange: (options: Partial<ImageProcessOptions>) => void;
  onVideoOptionsChange: (options: Partial<VideoProcessOptions>) => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);

  useModal({ isOpen, containerRef: panelRef, onClose });

  return (
    <div
      data-state={isOpen ? "open" : "closed"}
      data-testid="settings-drawer"
      className={cn(
        "fixed inset-0 z-[55] duration-300 ease-soft",
        // 여는 순간 보여야 포커스를 옮길 수 있습니다. 닫을 때만 다 내려간 뒤 숨깁니다.
        isOpen ? "transition-none" : "pointer-events-none invisible transition-[visibility]",
      )}
    >
      <div
        aria-hidden="true"
        className={cn("scrim absolute inset-0 transition-opacity duration-200", !isOpen && "opacity-0")}
        onClick={onClose}
      />
      <aside
        aria-labelledby={titleId}
        aria-modal={isOpen}
        className={cn(
          "absolute flex flex-col bg-card shadow-floating transition-transform duration-300 ease-soft max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[92dvh] max-md:rounded-t-lg md:inset-y-0 md:right-0 md:w-[440px] md:rounded-l-lg",
          !isOpen && "max-md:translate-y-full md:translate-x-full",
        )}
        ref={panelRef}
        role="dialog"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-4 pt-6">
          <div className="min-w-0">
            <h2 className="text-xl font-bold leading-7 text-ink" id={titleId}>
              변환 설정
            </h2>
            <p className="mt-0.5 text-sm leading-5 text-muted-foreground">
              {selectedItem
                ? INSPECTOR_DESCRIPTIONS[selectedItem.type]
                : "파일을 추가하면 형식과 크기도 정할 수 있습니다."}
            </p>
          </div>
          <Button aria-label="설정 닫기" className="-mr-2 -mt-2" size="icon" variant="ghost" onClick={onClose}>
            <CloseIcon />
          </Button>
        </div>
        <div className="safe-bottom flex min-h-0 flex-1 flex-col gap-10 overflow-y-auto overscroll-contain px-5 pt-1">
          {selectedItem?.type === "image" ? <ImageSettingsPanel options={imageOptions} onChange={onImageOptionsChange} /> : null}
          {selectedItem?.type === "video" ? <VideoSettingsPanel options={videoOptions} onChange={onVideoOptionsChange} /> : null}
          <OutputNamingPanel
            checkedCount={checkedCount}
            outputFormat={outputFormat}
            selectedItem={selectedItem}
            template={filenameTemplate}
            onApplyToChecked={onApplyTemplate}
            onTemplateChange={onFilenameTemplateChange}
          />
          <ArchiveNamingPanel archiveName={archiveName} onArchiveNameChange={onArchiveNameChange} />
        </div>
      </aside>
    </div>
  );
}

function applyOutputFilename(result: ProcessResult, item: UploadedMedia, index: number | undefined, template: string) {
  return {
    ...result,
    outputName: createOutputFilename({
      originalName: item.name,
      format: getResultFormat(result),
      width: result.width ?? item.metadata?.width,
      height: result.height ?? item.metadata?.height,
      index,
      template,
    }),
  };
}

function getResultFormat(result: ProcessResult) {
  const outputExtension = result.outputName.split(".").pop();

  if (outputExtension) {
    return outputExtension.toLowerCase();
  }

  if (result.mimeType === "image/jpeg") {
    return "jpg";
  }

  return result.mimeType.split("/").pop()?.toLowerCase() || "converted";
}

/** 고른 파일을 목록에 넣을 항목으로 바꿉니다. 지원하지 않는 파일도 이유를 알 수 있게 실패 상태로 넣습니다. */
function toUploadedMedia(file: File): UploadedMedia {
  const validation = validateMediaFile(file);
  const base = { id: createMediaId(), file, name: file.name, size: file.size, progress: 0 };

  return validation.ok
    ? {
        ...base,
        type: validation.mediaType,
        mimeType: file.type,
        objectUrl: URL.createObjectURL(file),
        status: "idle",
        warnings: validation.warnings,
      }
    : {
        ...base,
        type: getFallbackMediaType(file),
        mimeType: file.type || "unknown",
        objectUrl: "",
        status: "failed",
        warnings: [],
        error: validation.error,
      };
}

function createMediaId() {
  return "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isLikelyMobile() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function getFallbackMediaType(file: File): MediaType {
  return file.type.startsWith("video/") ? "video" : "image";
}

/** 결과가 없거나 실패했거나, 지금과 다른 설정으로 만든 결과만 있는지. */
function needsConversion({ result, status }: UploadedMedia, options: ProcessResult["options"]) {
  return status === "failed" || JSON.stringify(result?.options) !== JSON.stringify(options);
}

function isUnsupportedMediaItem(item: UploadedMedia) {
  return item.status === "failed" && item.error?.code === "unsupported_file_type";
}
