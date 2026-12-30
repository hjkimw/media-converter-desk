"use client";

import { useImperativeHandle, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import type { UploadedMedia } from "@/types/media";
import { Button } from "@/components/ui/button";
import { CHECKBOX_BOX_CLASS, Checkbox } from "@/components/ui/checkbox";
import {
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  CollapseIcon,
  DownloadIcon,
  ErrorCircleIcon,
  ExpandIcon,
  FileIcon,
  FilesIcon,
  FolderIcon,
  GripIcon,
  MinusIcon,
  PencilIcon,
  PlayIcon,
  RemoveAllIcon,
  SelectAllIcon,
  SelectNoneIcon,
  TrashIcon,
} from "@/components/ui/icons";
import { Progress } from "@/components/ui/progress";
import { ListMotion } from "@/features/media/list-motion";
import { assignFolderTints, getFolderGuides, type FolderGuide } from "@/lib/media/folder-appearance";
import {
  getMediaFolderKey,
  getMediaSubfolderPath,
  groupItemsBySubfolder,
  groupMediaByFolder,
  LOOSE_MEDIA_GROUP_KEY,
  type MediaFolderGroup,
} from "@/lib/media/folders";
import { formatBytes, formatPercentChange } from "@/lib/media/format";
import type { ReorderPlacement } from "@/lib/media/reorder";
import { canAnimate } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type BatchFileListHandle = {
  /** 접힌 폴더 안에 있어도 펼쳐서 그 항목이 보이게 합니다. */
  revealItem: (id: string) => void;
};

type BatchFileListProps = {
  ref?: Ref<BatchFileListHandle>;
  items: UploadedMedia[];
  selectedId?: string;
  checkedIds: Set<string>;
  onSelect: (id: string) => void;
  onToggleChecked: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
  /** 체크된 항목 일괄 삭제. 선택 액션 옆에 함께 놓습니다. */
  onRemoveChecked?: () => void;
  /** 체크와 상관없이 목록을 비웁니다. */
  onRemoveAll?: () => void;
  onReorder: (sourceId: string, targetId: string, placement?: ReorderPlacement) => void;
  onReorderGroup?: (sourceGroupKey: string, targetGroupKey: string, placement?: ReorderPlacement) => void;
  onRename?: (id: string, name: string) => void;
  onRenameFolder?: (folderKey: string, name: string) => void;
  onDownload: (id: string) => void;
  onRemove: (id: string) => void;
  onRemoveFolder: (folderKey: string) => void;
};

/** 폴더 구분에 쓰는 보라. 선택(파랑)·삭제(빨강)와 한눈에 갈립니다. */
const GROUP_TOOL_CLASS =
  "folder-tint px-2 text-[hsl(var(--folder))] [--tint-hue:268] hover:text-[hsl(var(--folder))]";

export function BatchFileList({
  ref,
  items,
  selectedId,
  checkedIds,
  onSelect,
  onToggleChecked,
  onToggleAll,
  onRemoveChecked,
  onRemoveAll,
  onReorder,
  onReorderGroup,
  onRename,
  onRenameFolder,
  onDownload,
  onRemove,
  onRemoveFolder,
}: BatchFileListProps) {
  const [draggingId, setDraggingId] = useState<string>();
  const [draggingGroupKey, setDraggingGroupKey] = useState<string>();
  const [itemDropTarget, setItemDropTarget] = useState<DropTarget>();
  const [groupDropTarget, setGroupDropTarget] = useState<DropTarget>();
  const listRef = useRef<HTMLDivElement>(null);
  const [folderFolds, setFolderFolds] = useState<FolderFolds>(() => new Map());
  const [editingId, setEditingId] = useState<string>();
  const [editingName, setEditingName] = useState("");
  const [editingFolderKey, setEditingFolderKey] = useState<string>();
  const [editingFolderName, setEditingFolderName] = useState("");
  const folderTintsRef = useRef<ReadonlyMap<string, number>>(new Map());

  useImperativeHandle(ref, () => ({
    revealItem(id) {
      const file = items.find((item) => item.id === id)?.file;

      if (!file) {
        return;
      }

      // 행이 화면에 들어간 다음에야 그 자리로 스크롤할 수 있습니다.
      flushSync(() => setFolderFolds((current) => openFoldersTo(file, current)));
      document.getElementById(`media-row-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
  }));

  if (items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-[15px] leading-6 text-muted-foreground">
        추가한 파일과 폴더가 여기에 표시됩니다.
      </div>
    );
  }

  const selectedVisibleCount = items.filter((item) => checkedIds.has(item.id)).length;
  const allChecked = items.length > 0 && selectedVisibleCount === items.length;
  const busyItems = items.filter((item) => item.status === "pending" || item.status === "processing");
  const isCheckedItemBusy = busyItems.some((item) => checkedIds.has(item.id));
  const groups = groupMediaByFolder(items).map((group) => {
    const subfolders = groupItemsBySubfolder(group.items);

    return {
      ...group,
      subfolders,
      folderKeys: [group.key, ...subfolders.map(({ path }) => getFolderKey(group.key, path))],
    };
  });
  const folderKeys = groups.flatMap((group) => group.folderKeys);
  const topFolderKeys = groups.filter((group) => group.isFolder).map((group) => group.key);
  const folderTints = assignFolderTints(topFolderKeys, folderTintsRef.current);

  // 직전 색을 이어받아야 순서가 바뀌거나 폴더가 지워져도 남은 폴더의 색이 그대로입니다.
  folderTintsRef.current = folderTints;

  const shouldShowGroupHeaders = groups.length > 1 || groups.some((group) => group.isFolder);
  const isFolded = (key: string) => getFold(folderFolds, key) !== "open";
  // 개별 파일은 처음부터 펼쳐져 있으므로, 폴더가 모두 접혀 있으면 다음에 할 일은 펼치기입니다.
  const areAllGroupsCollapsed = folderKeys.every((key) => key === LOOSE_MEDIA_GROUP_KEY || isFolded(key));
  const toggleAllGroups = () => {
    // 새로 만들어, 사라진 그룹의 잔여 키가 쌓이지 않게 합니다.
    setFolderFolds(new Map(folderKeys.map((key) => [key, areAllGroupsCollapsed ? "open" : "files"])));
  };
  /** 최상위 폴더는 그룹 접기와 똑같이, 안쪽 폴더를 접힌 채로 남기고 한꺼번에 여닫습니다. */
  const toggleGroupCollapsed = (group: { key: string; folderKeys: string[] }) => {
    setFolderFolds((current) => {
      const fold = getFold(current, group.key) === "open" ? "files" : "open";

      return new Map([...current, ...group.folderKeys.map((key) => [key, fold] as const)]);
    });
  };
  const toggleSubfolderCollapsed = (key: string) => {
    setFolderFolds((current) => new Map(current).set(key, getFold(current, key) === "open" ? "all" : "open"));
  };
  const startRename = (item: UploadedMedia) => {
    setEditingId(item.id);
    setEditingName(item.name);
  };
  const commitRename = (item: UploadedMedia) => {
    const nextName = editingName.trim();

    if (nextName && nextName !== item.name) {
      onRename?.(item.id, nextName);
    }

    setEditingId(undefined);
    setEditingName("");
  };
  const cancelRename = () => {
    setEditingId(undefined);
    setEditingName("");
  };
  const startFolderRename = (group: MediaFolderGroup<UploadedMedia>) => {
    setEditingFolderKey(group.key);
    setEditingFolderName(group.label);
  };
  const commitFolderRename = (group: MediaFolderGroup<UploadedMedia>) => {
    const nextName = editingFolderName.trim();

    if (nextName && nextName !== group.label) {
      onRenameFolder?.(group.key, nextName);
    }

    setEditingFolderKey(undefined);
    setEditingFolderName("");
  };
  const cancelFolderRename = () => {
    setEditingFolderKey(undefined);
    setEditingFolderName("");
  };
  /*
   * 끄는 동안에는 목록을 건드리지 않고 놓을 위치만 기억합니다.
   * 이동할 때마다 순서를 바꾸면 끌고 있는 행이 포인터를 따라와 스스로를 가려버려
   * (elementFromPoint가 원본 행을 되짚어) 한 칸 이동한 뒤 멈춥니다.
   * 손을 뗄 때 한 번만 적용하면 이벤트가 촘촘하든 성기든 결과가 같아
   * 데스크탑·태블릿·모바일에서 동일하게 동작합니다.
   */
  const handleItemDragMove = (event: PointerEvent<HTMLElement>, sourceId: string) => {
    autoScrollListEdge(listRef.current, event.clientY);

    const target = getPointerDragTarget(event, "mediaRowId");

    // 유효한 자리일 때만 갱신합니다. 자기 행 위를 지날 때 지워버리면
    // 자동 스크롤로 목록이 밀리는 순간 목표를 잃어 아무 데도 못 놓습니다.
    if (target && target.key !== sourceId && !isInOtherSubfolder(items, sourceId, target.key)) {
      setItemDropTarget(target);
    }
  };
  const commitItemDrag = (sourceId: string) => {
    if (itemDropTarget && itemDropTarget.key !== sourceId) {
      onReorder(sourceId, itemDropTarget.key, itemDropTarget.placement);
    }

    cancelItemDrag();
  };
  const cancelItemDrag = () => {
    setDraggingId(undefined);
    setItemDropTarget(undefined);
  };
  const handleGroupDragMove = (event: PointerEvent<HTMLElement>, sourceGroupKey: string) => {
    autoScrollListEdge(listRef.current, event.clientY);

    const target = getPointerDragTarget(event, "mediaGroupKey");

    if (target && target.key !== sourceGroupKey) {
      setGroupDropTarget(target);
    }
  };
  const commitGroupDrag = (sourceGroupKey: string) => {
    if (groupDropTarget && groupDropTarget.key !== sourceGroupKey) {
      onReorderGroup?.(sourceGroupKey, groupDropTarget.key, groupDropTarget.placement);
    }

    cancelGroupDrag();
  };
  const cancelGroupDrag = () => {
    setDraggingGroupKey(undefined);
    setGroupDropTarget(undefined);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col [container-type:inline-size]">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 [container-type:inline-size] sm:px-5">
        <p
          aria-live="polite"
          className={cn(
            "shrink-0 text-[15px] font-semibold text-body sm:text-base",
            shouldShowGroupHeaders ? "[@container_(max-width:362px)]:sr-only" : "[@container_(max-width:298px)]:sr-only",
          )}
        >
          <span className="font-bold text-ink">{selectedVisibleCount}</span>개 선택
        </p>
        {/*
          목록이 좁으면 아이콘을, 더 좁으면 실행 바에도 있는 선택 개수를 빼서 버튼이 한 줄에 들어오게 합니다.
          폴더가 있으면 버튼이 하나 더 많아, 아이콘을 빼기 전에 여백부터 줄입니다.
        */}
        <div
          className={cn(
            "ml-auto flex items-center justify-end",
            shouldShowGroupHeaders
              ? [
                  "[@container_(min-width:516px)]:gap-1 [@container_(max-width:515px)]:[&>button]:gap-1.5 [@container_(max-width:515px)]:[&>button]:px-1.5",
                  "[@container_(max-width:466px)]:[&_svg]:hidden",
                  "[@container_(max-width:272px)]:[&>button]:px-1! [@container_(max-width:272px)]:[&>button]:text-[13px]",
                ]
              : "sm:gap-1 [@container_(max-width:395px)]:[&_svg]:hidden",
          )}
        >
          {onRemoveAll ? (
            <Button
              className="px-2 text-[hsl(var(--remove-all))] hover:bg-destructive-soft hover:text-destructive-deep"
              disabled={busyItems.length > 0}
              size="sm"
              variant="ghost"
              onClick={onRemoveAll}
            >
              <RemoveAllIcon />
              전체 삭제
            </Button>
          ) : null}
          {shouldShowGroupHeaders ? (
            <Button className={GROUP_TOOL_CLASS} size="sm" variant="ghost" onClick={toggleAllGroups}>
              {areAllGroupsCollapsed ? <ExpandIcon /> : <CollapseIcon />}
              {/* 긴 문구의 자리를 늘 잡아 두어, 누를 때마다 버튼 크기가 바뀌지 않게 합니다. */}
              <span className="grid text-left [&>*]:col-start-1 [&>*]:row-start-1">
                <span aria-hidden="true" className="invisible">
                  그룹 펼치기
                </span>
                <span>{areAllGroupsCollapsed ? "그룹 펼치기" : "그룹 접기"}</span>
              </span>
            </Button>
          ) : null}
          <Button
            className="px-2 text-link hover:bg-link-soft hover:text-link-deep"
            size="sm"
            variant="ghost"
            onClick={() => onToggleAll(!allChecked)}
          >
            {allChecked ? <SelectNoneIcon /> : <SelectAllIcon />}
            {allChecked ? "전체 해제" : "전체 선택"}
          </Button>
          {onRemoveChecked ? (
            <Button
              className="px-2 text-destructive hover:bg-destructive-soft hover:text-destructive-deep"
              disabled={selectedVisibleCount === 0 || isCheckedItemBusy}
              size="sm"
              variant="ghost"
              onClick={onRemoveChecked}
            >
              <TrashIcon />
              선택 삭제
            </Button>
          ) : null}
        </div>
      </div>
      {/* 스크롤바 폭은 기기마다 달라, 안쪽 폭을 목록이 아닌 바깥 칸에서 재어 양끝을 위의 요약 칸과 맞춥니다. */}
      <ListMotion
        className="flex flex-col gap-5 pb-3 pl-4 pt-2 [scrollbar-gutter:stable] sm:pl-5 [&>*]:w-[calc(100cqw-2rem)] sm:[&>*]:w-[calc(100cqw-2.5rem)] md:min-h-0 md:flex-1 md:overflow-y-auto"
        foldKey={[...folderFolds].map((entry) => entry.join(":")).join()}
        layoutKey={items.map((item) => item.id).join()}
        listRef={listRef}
      >
        {groups.map((group) => {
          const isCollapsed = isFolded(group.key);
          const kind = group.isFolder ? "폴더" : "그룹";
          const GroupIcon = group.isFolder ? FolderIcon : FilesIcon;
          // 폴더가 하나뿐이면 구분할 대상이 없어 색을 입히지 않습니다.
          const tintHue = topFolderKeys.length > 1 ? folderTints.get(group.key) : undefined;
          const visibleSubfolders = group.subfolders.filter(
            ({ path }) => !isInsideCollapsedFolder(folderFolds, group.key, path),
          );
          const guides = getFolderGuides(visibleSubfolders.map(({ path }) => path));

          return (
            <section
              key={group.key}
              className={cn(
                // tree-step은 하위 폴더 한 단계의 폭, tree-inset은 선에서 폴더까지의 거리. 태블릿은 목록이 좁아 덜 밉니다.
                // step이 inset보다 커야 선이 부모 폴더의 바로 아래에서 시작합니다.
                "flex flex-col gap-(--folder-gap) [--folder-gap:8px] [--tree-inset:12px] [--tree-step:16px] md:[--tree-inset:10px] md:[--tree-step:12px] xl:[--tree-inset:12px] xl:[--tree-step:16px]",
                tintHue !== undefined && "folder-tint",
              )}
              data-media-group-key={group.key}
              data-testid={`media-group-${group.key}`}
              style={tintHue === undefined ? undefined : ({ "--tint-hue": tintHue } as CSSProperties)}
              onPointerUp={cancelGroupDrag}
              onPointerCancel={cancelGroupDrag}
            >
              {shouldShowGroupHeaders ? (
                <div
                  className={cn(
                    "group/head relative isolate flex min-h-[52px] scroll-mt-2 items-center [container-type:inline-size] gap-1 rounded-md bg-secondary py-1 pl-3 pr-1 transition-[background-color,box-shadow] duration-150",
                    draggingGroupKey === group.key && "bg-link-soft",
                    getDropIndicatorClass(groupDropTarget, group.key),
                  )}
                  data-motion-key={`group:${group.key}`}
                >
                  <FolderCheckbox
                    groupKey={group.key}
                    isChecked={isGroupFullyChecked(group.items, checkedIds)}
                    isMixed={isGroupPartiallyChecked(group.items, checkedIds)}
                    label={`${group.label} ${kind}`}
                    onToggle={() => toggleGroupChecked(group.items, checkedIds, onToggleChecked)}
                  />
                  <GroupDragHandle
                    groupKey={group.key}
                    label={`${group.label} ${kind}`}
                    onDragStart={setDraggingGroupKey}
                    onDragMove={handleGroupDragMove}
                    onDrop={commitGroupDrag}
                    onDragCancel={cancelGroupDrag}
                  />
                  {group.isFolder && editingFolderKey === group.key ? (
                    <NameInput
                      label={`${group.label} 폴더 새 이름`}
                      value={editingFolderName}
                      onCancel={cancelFolderRename}
                      onChange={setEditingFolderName}
                      onCommit={() => commitFolderRename(group)}
                    />
                  ) : (
                    <>
                      <FolderToggle
                        isCollapsed={isCollapsed}
                        label={`${group.label} ${kind}`}
                        onToggle={() => toggleGroupCollapsed(group)}
                      >
                        <GroupIcon
                          aria-hidden="true"
                          className={cn(
                            "size-[18px] shrink-0",
                            // 모바일에서는 이름에 폭을 주려고 숨기지만, 색으로 구분하는 폴더는 남깁니다.
                            tintHue === undefined && "max-sm:hidden",
                            group.isFolder ? "text-[hsl(var(--folder))]" : "text-muted-foreground",
                          )}
                          data-testid={`${group.isFolder ? "folder" : "loose"}-group-icon-${group.key}`}
                        />
                        <span className="min-w-0 truncate text-[15px] font-bold text-ink">{group.label}</span>
                        <ItemCount count={group.items.length} />
                      </FolderToggle>
                      {group.isFolder ? (
                        <>
                          <RenameButton
                            className="group-hover/head:opacity-100"
                            label={`${group.label} 폴더 이름 변경`}
                            onClick={() => startFolderRename(group)}
                          />
                          <Button
                            aria-label={`${group.label} 그룹 삭제`}
                            className="ml-auto text-muted-foreground hover:bg-transparent hover:text-destructive [&_svg]:size-4"
                            size="icon"
                            title="그룹 삭제"
                            variant="ghost"
                            onClick={() => onRemoveFolder(group.key)}
                          >
                            <TrashIcon />
                          </Button>
                        </>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
              {visibleSubfolders.map((subfolder, index) => {
                const subfolderKey = getFolderKey(group.key, subfolder.path);

                return (
                  <SubfolderSection
                    key={subfolderKey}
                    checkedIds={checkedIds}
                    guide={guides[index]}
                    isCollapsed={isFolded(subfolderKey)}
                    items={subfolder.allItems}
                    label={subfolder.path && `${group.label}/${subfolder.path}`}
                    sectionKey={subfolderKey}
                    onToggleChecked={onToggleChecked}
                    onToggleCollapsed={() => toggleSubfolderCollapsed(subfolderKey)}
                  >
                    {subfolder.items.map((item) => {
                      const isChecked = checkedIds.has(item.id);
                      const isBusy = item.status === "pending" || item.status === "processing";
                      const canDownload = Boolean(item.result) && !isBusy;
                      const isUnsupported = item.error?.code === "unsupported_file_type";

                      return (
                        <div
                          id={`media-row-${item.id}`}
                          key={item.id}
                          data-media-row-id={item.id}
                          data-motion-key={item.id}
                          data-testid={`media-row-${item.id}`}
                          role="listitem"
                          tabIndex={0}
                          onClick={() => onSelect(item.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onSelect(item.id);
                            }
                          }}
                          onPointerUp={cancelItemDrag}
                          onPointerCancel={cancelItemDrag}
                          className={cn(
                            "group/row relative flex w-full cursor-pointer items-center gap-1 rounded-md py-2 pr-1 transition-[background-color,box-shadow] duration-150 hover:bg-secondary/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-2",
                            // 폴더 줄과 같은 색을 연하게 깔아, 폴더와 그 안의 파일을 구분합니다.
                            group.isFolder && "bg-secondary/35",
                            isUnsupported && "bg-destructive-soft/60",
                            // 모바일에서는 미리보기가 시트로 따로 떠서, 옆 칸과 짝을 보여줄 때만 강조합니다.
                            selectedId === item.id && "md:bg-link-soft md:hover:bg-link-soft",
                            draggingId === item.id && "bg-link-soft",
                            getDropIndicatorClass(itemDropTarget, item.id),
                          )}
                        >
                          {/* 네모는 20px이지만 이름표가 감싸는 44px 어디를 눌러도 체크됩니다. */}
                          <label
                            className="grid size-11 shrink-0 cursor-pointer place-items-center xl:size-10"
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                          >
                            <Checkbox
                              aria-label={`${item.name} 선택`}
                              checked={isChecked}
                              onChange={() => onToggleChecked(item.id)}
                            />
                          </label>
                          <button
                            aria-label={`${item.name} 순서 변경`}
                            className={DRAG_HANDLE_HIT_AREA}
                            type="button"
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setDraggingId(item.id);
                              event.currentTarget.setPointerCapture?.(event.pointerId);
                            }}
                            onPointerMove={(event) => {
                              if (draggingId === item.id) {
                                handleItemDragMove(event, item.id);
                              }
                            }}
                            onPointerUp={(event) => {
                              event.stopPropagation();
                              commitItemDrag(item.id);
                            }}
                            onPointerCancel={cancelItemDrag}
                            onLostPointerCapture={cancelItemDrag}
                          >
                            <GripIcon className="size-4" />
                          </button>
                          <button
                            aria-label={`${item.name} 미리보기`}
                            className="shrink-0 rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelect(item.id);
                            }}
                            onPointerDown={(event) => event.stopPropagation()}
                          >
                            <MediaThumbnail item={item} />
                          </button>
                          <div className="ml-1 min-w-0 flex-1">
                            {editingId === item.id ? (
                              <NameInput
                                label={`${item.name} 새 이름`}
                                value={editingName}
                                onCancel={cancelRename}
                                onChange={setEditingName}
                                onCommit={() => commitRename(item)}
                              />
                            ) : (
                              <div className="flex min-w-0 items-center gap-1">
                                <span
                                  className="line-clamp-2 min-w-0 break-all text-[15px] font-semibold leading-5 text-ink"
                                  title={item.name}
                                >
                                  {item.name}
                                </span>
                                <RenameButton
                                  className="group-hover/row:opacity-100"
                                  label={`${item.name} 이름 변경`}
                                  onClick={() => startRename(item)}
                                />
                              </div>
                            )}
                            <RowStatus isBusy={isBusy} item={item} />
                          </div>
                          <div className="flex shrink-0 items-center">
                            {/* 좁은 화면에서는 변환 뒤에 버튼이 끼어들어 이름이 밀리지 않도록 미리보기의 결과 칸에 둡니다. */}
                            <Button
                              aria-label={`${item.name} 다운로드`}
                              className="hover:bg-link-soft hover:text-link-deep max-xl:hidden [&_svg]:size-4"
                              disabled={!canDownload}
                              size="icon"
                              variant="ghost"
                              onClick={(event) => {
                                event.stopPropagation();
                                onDownload(item.id);
                              }}
                              onPointerDown={(event) => event.stopPropagation()}
                            >
                              <DownloadIcon />
                            </Button>
                            <Button
                              aria-label={`${item.name} 삭제`}
                              className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive-deep [&_svg]:size-4"
                              size="icon"
                              variant="ghost"
                              onClick={(event) => {
                                event.stopPropagation();
                                onRemove(item.id);
                              }}
                              onPointerDown={(event) => event.stopPropagation()}
                            >
                              <TrashIcon />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </SubfolderSection>
                );
              })}
            </section>
          );
        })}
      </ListMotion>
    </div>
  );
}

/**
 * 이름 아래 한 줄. 변환 전에는 파일 정보, 변환 중에는 진행률, 끝나면 결과를 보여줍니다.
 * 셋을 같은 칸에 겹쳐 두어 상태가 바뀌어도 행 높이가 그대로입니다.
 */
function RowStatus({ item, isBusy }: { item: UploadedMedia; isBusy: boolean }) {
  const [wasBusy, setWasBusy] = useState(isBusy);

  if (isBusy && !wasBusy) {
    setWasBusy(true);
  }

  // 방금 끝난 행만 막대가 끝까지 찬 다음 결과로 넘어갑니다. 폴더를 다시 펼친 행은 바로 결과를 보여줍니다.
  const isFinishing = wasBusy && !isBusy && Boolean(item.result);

  return (
    <div
      className="mt-0.5 grid min-h-5 text-[13px] leading-5 text-muted-foreground [&>*]:col-start-1 [&>*]:row-start-1"
      data-testid={`media-status-${item.id}`}
    >
      {isBusy || isFinishing ? (
        <div
          aria-hidden={isFinishing}
          className={cn("flex h-5 items-center gap-2", isFinishing && "opacity-0 transition-opacity delay-[450ms] duration-200")}
        >
          <Progress aria-label={`${item.name} 변환 진행률`} value={item.progress} />
          <span className="w-9 shrink-0 text-right font-semibold text-link">{item.progress}%</span>
        </div>
      ) : null}
      {isBusy ? null : (
        <div className={cn("min-w-0", isFinishing && "animate-fade [animation-delay:550ms] [animation-fill-mode:backwards]")}>
          <RowSummary item={item} />
        </div>
      )}
    </div>
  );
}

function RowSummary({ item }: { item: UploadedMedia }) {
  // 다시 변환하다 실패하면 이전 결과가 남아 있어도 실패를 먼저 알립니다.
  if (item.error) {
    return (
      <p className="flex items-start gap-1 text-destructive-deep">
        <ErrorCircleIcon className="mt-0.5 size-4 shrink-0" />
        {item.error.message}
      </p>
    );
  }

  if (item.result) {
    return (
      // 좁아서 다 들어가지 않으면 줄을 늘리지 않고 뒤쪽 값부터 감춥니다.
      <p className="flex h-5 flex-wrap items-center gap-x-2 overflow-hidden">
        <span className="inline-flex items-center gap-1 font-semibold text-success">
          <CheckCircleIcon className="size-4" />
          변환 완료
        </span>
        <span>{formatBytes(item.result.size)}</span>
        <span>{formatPercentChange(item.size, item.result.size)}</span>
      </p>
    );
  }

  return (
    <p className="flex items-center gap-2">
      <span className="shrink-0">{formatBytes(item.size)}</span>
      <span className="truncate" data-testid={`mime-pill-${item.id}`}>
        {item.mimeType || "알 수 없는 형식"}
      </span>
    </p>
  );
}

/** 파일·폴더 이름을 그 자리에서 고치는 입력칸. Enter나 포커스 이동으로 저장하고 Escape로 취소합니다. */
function NameInput({
  label,
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <input
      aria-label={label}
      autoFocus
      className="h-11 w-full min-w-0 flex-1 rounded-sm bg-card px-3 text-base font-semibold text-ink outline-hidden ring-2 ring-ring xl:h-9 xl:text-[15px]"
      value={value}
      onBlur={onCommit}
      onChange={(event) => onChange(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();

        if (event.key === "Enter") {
          onCommit();
        }

        if (event.key === "Escape") {
          onCancel();
        }
      }}
      onPointerDown={(event) => event.stopPropagation()}
    />
  );
}

/** 마우스가 있으면 행에 올렸을 때만, 터치 화면에서는 늘 보이는 이름 변경 버튼. */
function RenameButton({ className, label, onClick }: { className: string; label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      className={cn(
        "relative flex size-7 shrink-0 items-center justify-center rounded-xs text-muted-foreground transition-[background-color,color,opacity] duration-150 before:absolute before:-inset-2 before:content-[''] hover:bg-border hover:text-ink focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:opacity-0",
        className,
      )}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <PencilIcon className="size-3.5" />
    </button>
  );
}

/**
 * 폴더 줄 전체가 여닫는 버튼입니다. 화살표만 누르게 하면 손가락으로 맞히기 어렵습니다.
 * ::after를 줄(`relative isolate`) 크기로 다른 버튼 밑에 깔아, 줄의 빈 곳만 이 버튼이 받습니다.
 * 줄에 onClick을 달면 순서 손잡이를 끌다 놓을 때도 클릭이 되어 폴더가 여닫힙니다.
 * 열면 그 폴더를 목록 맨 위로 올려, 아래쪽에 있던 폴더도 펼친 파일이 바로 보이게 합니다.
 */
function FolderToggle({
  children,
  isCollapsed,
  label,
  onToggle,
}: {
  children: ReactNode;
  isCollapsed: boolean;
  label: string;
  onToggle: () => void;
}) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const header = event.currentTarget.closest("[data-motion-key]");

    // 펼친 내용이 화면에 들어간 다음에야 폴더를 맨 위까지 올릴 자리가 생깁니다.
    flushSync(onToggle);

    if (isCollapsed) {
      header?.scrollIntoView({ block: "start", behavior: canAnimate() ? "smooth" : "auto" });
    }
  };

  return (
    <button
      aria-expanded={!isCollapsed}
      aria-label={`${label} ${isCollapsed ? "펼치기" : "접기"}`}
      className="flex min-h-11 min-w-0 items-center gap-2 rounded-xs pr-1 text-left after:absolute after:inset-0 after:-z-10 after:content-[''] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring xl:min-h-9"
      type="button"
      onClick={handleClick}
    >
      <ChevronRightIcon
        className={cn(
          "size-[18px] shrink-0 text-muted-foreground transition-transform duration-200 ease-soft",
          !isCollapsed && "rotate-90",
        )}
      />
      {children}
    </button>
  );
}

function ItemCount({ count }: { count: number }) {
  return (
    <span className="shrink-0 text-[13px] font-medium text-muted-foreground">
      {count}개<span className="max-sm:hidden"> 항목</span>
    </span>
  );
}

/**
 * 하위 폴더 왼쪽의 선. 단계(`--depth`)마다 `--tree-step`만큼 오른쪽에 있습니다.
 * 폴더 사이 간격(`--folder-gap`)만큼 위로 더 올려 그 틈을 메우므로 선이 끊기지 않습니다.
 */
const GUIDE_LINE_CLASS =
  "pointer-events-none absolute -top-(--folder-gap) border-l-[1.5px] border-[hsl(var(--folder-line)/0.8)] max-sm:hidden";

/**
 * 최상위 그룹 안의 하위 폴더 한 구역. 소제목으로 그 폴더의 파일만 체크하거나 접습니다.
 * `label`이 비어 있으면(최상위 폴더 바로 아래 파일·개별 파일) 소제목 없이 행만 그립니다.
 */
function SubfolderSection({
  label,
  sectionKey,
  items,
  checkedIds,
  guide,
  isCollapsed,
  children,
  onToggleChecked,
  onToggleCollapsed,
}: {
  /** 최상위 폴더부터의 경로. 예: `dev/dev2` */
  label: string;
  sectionKey: string;
  /** 안쪽 폴더까지 포함한 항목. 개수와 체크 범위에 씁니다. */
  items: UploadedMedia[];
  checkedIds: Set<string>;
  /** 들여쓰기와 왼쪽 선. */
  guide: FolderGuide;
  isCollapsed: boolean;
  children: ReactNode;
  onToggleChecked: (id: string) => void;
  onToggleCollapsed: () => void;
}) {
  // 안쪽 폴더가 있으면 파일도 그 폴더와 같은 자리로 밀어, 폴더로 내려가는 선이 체크박스와 겹치지 않게 합니다.
  const rows = isCollapsed ? null : (
    <div
      className={cn(
        "relative flex flex-col gap-0.5",
        guide.childLevel && (guide.depth === 0 ? "sm:pl-[calc(var(--tree-step)+var(--tree-inset))]" : "sm:pl-[var(--tree-step)]"),
      )}
      role="list"
    >
      {guide.childLevel ? (
        <span
          aria-hidden="true"
          className={cn(
            GUIDE_LINE_CLASS,
            "bottom-0",
            guide.depth === 0 ? "left-[var(--tree-step)]" : "left-[calc(var(--tree-step)-var(--tree-inset))]",
          )}
        />
      ) : null}
      {children}
    </div>
  );

  if (!label) {
    return rows;
  }

  // 마지막 폴더의 선은 머리글로 꺾여 들어가므로 아래로 내려 긋지 않습니다.
  const lineLevels = guide.isLast ? guide.openLevels : [...guide.openLevels, guide.depth];

  return (
    // 모바일은 행을 밀면 파일명이 잘려 소제목만 들여씁니다.
    <div
      aria-label={label}
      className="relative flex flex-col gap-(--folder-gap) sm:pl-[calc(var(--depth)*var(--tree-step)+var(--tree-inset))]"
      role="group"
      style={{ "--depth": guide.depth } as CSSProperties}
    >
      {lineLevels.map((level) => (
        <span
          key={level}
          aria-hidden="true"
          className={cn(GUIDE_LINE_CLASS, "bottom-0 left-[calc(var(--level)*var(--tree-step))]")}
          style={{ "--level": level } as CSSProperties}
        />
      ))}
      <div
        className="relative isolate flex min-h-11 scroll-mt-2 items-center gap-1 rounded-sm bg-secondary pl-3 pr-3 max-sm:ml-[calc(var(--depth)*12px)] xl:min-h-10"
        data-motion-key={`folder:${sectionKey}`}
      >
        {guide.isLast ? (
          <span
            aria-hidden="true"
            className={cn(GUIDE_LINE_CLASS, "bottom-1/2 right-full w-(--tree-inset) rounded-bl-[10px] border-b-[1.5px]")}
          />
        ) : null}
        <FolderCheckbox
          groupKey={sectionKey}
          isChecked={isGroupFullyChecked(items, checkedIds)}
          isMixed={isGroupPartiallyChecked(items, checkedIds)}
          label={`${label} 하위 폴더`}
          onToggle={() => toggleGroupChecked(items, checkedIds, onToggleChecked)}
        />
        <FolderToggle isCollapsed={isCollapsed} label={`${label} 하위 폴더`} onToggle={onToggleCollapsed}>
          <FolderIcon className="size-4 shrink-0 text-[hsl(var(--folder))] max-sm:hidden" />
          {/* 경로는 끝부분이 폴더 이름이라 말줄임하지 않고 줄을 바꿉니다. */}
          <span className="min-w-0 break-all py-1 text-sm font-semibold text-ink">{label}</span>
          <ItemCount count={items.length} />
        </FolderToggle>
      </div>
      {rows}
    </div>
  );
}

/**
 * 사용자가 여닫은 폴더의 상태. 여기에 없는 폴더는 방금 추가한 것이라 `files`로 접혀 있습니다.
 * - `all`: 하위 폴더 하나를 접은 상태. 안쪽 폴더까지 숨깁니다.
 * - `files`: 그룹 접기나 최상위 폴더 접기 상태. 구조를 한눈에 보도록 안쪽 폴더 이름은 남깁니다.
 */
type FolderFold = "open" | "all" | "files";
type FolderFolds = ReadonlyMap<string, FolderFold>;

function getFold(folds: FolderFolds, key: string): FolderFold {
  return folds.get(key) ?? (key === LOOSE_MEDIA_GROUP_KEY ? "open" : "files");
}

function getFolderKey(groupKey: string, path: string) {
  return path ? `${groupKey}/${path}` : groupKey;
}

/** 바깥 폴더 중 하나라도 안쪽까지 접혀 있으면 이 폴더는 이름도 보이지 않아야 합니다. */
function isInsideCollapsedFolder(folds: FolderFolds, groupKey: string, path: string) {
  return getOuterFolderKeys(groupKey, path).some((key) => folds.get(key) === "all");
}

function getOuterFolderKeys(groupKey: string, path: string) {
  const names = path.split("/");

  return names.map((_, index) => getFolderKey(groupKey, names.slice(0, index).join("/")));
}

/** 파일이 든 폴더를 펼치고, 그 폴더의 이름을 숨기던 바깥 폴더는 이름이 보이는 상태로 바꿉니다. */
function openFoldersTo(file: File, folds: FolderFolds): FolderFolds {
  const groupKey = getMediaFolderKey(file) ?? LOOSE_MEDIA_GROUP_KEY;
  const path = getMediaSubfolderPath(file);
  const hidingKeys = getOuterFolderKeys(groupKey, path).filter((key) => folds.get(key) === "all");

  return new Map([...folds, ...hidingKeys.map((key) => [key, "files"] as const), [getFolderKey(groupKey, path), "open"]]);
}

/** 하위 폴더는 파일의 실제 경로라 다른 하위 폴더로는 옮겨지지 않습니다. 놓을 수 없는 자리를 걸러냅니다. */
function isInOtherSubfolder(items: UploadedMedia[], sourceId: string, targetId: string) {
  const source = items.find((item) => item.id === sourceId);
  const target = items.find((item) => item.id === targetId);

  return (
    source !== undefined &&
    target !== undefined &&
    getMediaFolderKey(source.file) === getMediaFolderKey(target.file) &&
    getMediaSubfolderPath(source.file) !== getMediaSubfolderPath(target.file)
  );
}

function isGroupFullyChecked(items: UploadedMedia[], checkedIds: Set<string>) {
  return items.length > 0 && items.every((item) => checkedIds.has(item.id));
}

function isGroupPartiallyChecked(items: UploadedMedia[], checkedIds: Set<string>) {
  const checkedCount = items.filter((item) => checkedIds.has(item.id)).length;
  return checkedCount > 0 && checkedCount < items.length;
}

function toggleGroupChecked(items: UploadedMedia[], checkedIds: Set<string>, onToggleChecked: (id: string) => void) {
  const shouldCheck = !isGroupFullyChecked(items, checkedIds);

  items.forEach((item) => {
    if (checkedIds.has(item.id) !== shouldCheck) {
      onToggleChecked(item.id);
    }
  });
}

function GroupDragHandle({
  groupKey,
  label,
  onDragStart,
  onDragMove,
  onDrop,
  onDragCancel,
}: {
  groupKey: string;
  label: string;
  onDragStart: (groupKey: string) => void;
  onDragMove: (event: PointerEvent<HTMLElement>, groupKey: string) => void;
  /** 손을 뗐을 때. 여기서만 순서를 확정합니다. */
  onDrop: (groupKey: string) => void;
  onDragCancel: () => void;
}) {
  return (
    <button
      aria-label={`${label} 순서 변경`}
      className={DRAG_HANDLE_HIT_AREA}
      type="button"
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDragStart(groupKey);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => onDragMove(event, groupKey)}
      onPointerUp={(event) => {
        event.stopPropagation();
        onDrop(groupKey);
      }}
      onPointerCancel={onDragCancel}
      onLostPointerCapture={onDragCancel}
    >
      <GripIcon className="size-4" />
    </button>
  );
}

/**
 * 드래그 핸들 공통 스타일.
 * 손가락으로 잡기엔 28px이 작아 ::before로 사방 8px을 더해 잡는 영역만 44px로 넓힙니다.
 * 눈에 보이는 크기와 그리드 칸 폭은 그대로라 배치가 흔들리지 않습니다.
 */
const DRAG_HANDLE_HIT_AREA =
  "relative flex size-7 shrink-0 touch-none cursor-grab items-center justify-center rounded-xs text-faint transition-colors duration-150 before:absolute before:-inset-2 before:content-[''] hover:text-ink focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing";

/** 놓을 자리. 대상 행/그룹의 위(before)냐 아래(after)냐까지 담습니다. */
type DropTarget = { key: string; placement: ReorderPlacement };

/** 목록 가장자리에서 이만큼 안쪽에 들어오면 스크롤을 시작합니다. */
const AUTO_SCROLL_EDGE = 48;
const AUTO_SCROLL_STEP = 14;
/** 모바일에서 화면 아래를 가리는 고정 실행 바의 높이. 그 위에서부터 스크롤을 시작합니다. */
const FIXED_BAR_HEIGHT = 190;

/**
 * 화면 밖 위치로도 옮길 수 있게, 목록 위아래 끝에서 끌면 스크롤합니다.
 * 모바일에서는 목록이 페이지와 함께 흐르므로 목록 대신 페이지를 밉니다.
 * ponytail: 포인터가 움직일 때만 한 칸씩 밉니다. 끝에 가만히 대고 있어도 계속 흐르게
 * 하려면 타이머가 필요한데, 그만한 값어치가 없어 살짝 움직이는 것으로 대신합니다.
 */
function autoScrollListEdge(list: HTMLDivElement | null, pointerY: number) {
  if (!list) {
    return;
  }

  const page = document.scrollingElement;
  const isPageScroll = getComputedStyle(list).overflowY === "visible" && page !== null;
  const scroller = isPageScroll ? page : list;
  const rect = list.getBoundingClientRect();
  const top = isPageScroll ? 0 : rect.top;
  const bottom = isPageScroll ? window.innerHeight - FIXED_BAR_HEIGHT : rect.bottom;

  if (pointerY < top + AUTO_SCROLL_EDGE) {
    scroller.scrollTop -= AUTO_SCROLL_STEP;
    return;
  }

  if (pointerY > bottom - AUTO_SCROLL_EDGE) {
    scroller.scrollTop += AUTO_SCROLL_STEP;
  }
}

/** 놓을 자리를 알려주는 선. 대상 행 위/아래에 안쪽 그림자로 그려 높이가 흔들리지 않습니다. */
function getDropIndicatorClass(target: DropTarget | undefined, key: string) {
  if (target?.key !== key) {
    return undefined;
  }

  return target.placement === "before"
    ? "shadow-[inset_0_3px_0_0_hsl(var(--primary))]"
    : "shadow-[inset_0_-3px_0_0_hsl(var(--primary))]";
}

function getPointerDragTarget(event: PointerEvent<HTMLElement>, datasetKey: "mediaRowId" | "mediaGroupKey") {
  const element = document.elementFromPoint?.(event.clientX, event.clientY);
  const target = element?.closest<HTMLElement>(datasetKey === "mediaRowId" ? "[data-media-row-id]" : "[data-media-group-key]");
  const key = target?.dataset[datasetKey];

  if (!target || !key) {
    return undefined;
  }

  const rect = target.getBoundingClientRect();
  const pointerY = event.clientY || event.pageY || event.screenY;
  const placement: ReorderPlacement = pointerY > rect.top + rect.height / 2 ? "after" : "before";

  return { key, placement };
}

function FolderCheckbox({
  groupKey,
  isChecked,
  isMixed,
  label,
  onToggle,
}: {
  groupKey: string;
  isChecked: boolean;
  isMixed: boolean;
  label: string;
  onToggle: () => void;
}) {
  const state = isMixed ? "mixed" : isChecked ? "checked" : "unchecked";

  return (
    <button
      aria-checked={isMixed ? "mixed" : isChecked}
      aria-label={`${label} 선택`}
      className={cn(
        CHECKBOX_BOX_CLASS,
        "relative mr-1 before:absolute before:-inset-3 before:content-[''] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
        state === "unchecked" ? "border-input text-transparent" : "border-primary bg-primary text-primary-foreground",
      )}
      role="checkbox"
      type="button"
      onClick={onToggle}
    >
      <span data-state={state} data-testid={`folder-checkbox-icon-${groupKey}`} className="flex items-center justify-center">
        {state === "mixed" ? <MinusIcon className="size-3.5 animate-pop" strokeWidth={3.5} /> : null}
        {state === "checked" ? <CheckIcon className="size-3.5 animate-pop" strokeWidth={3.5} /> : null}
      </span>
    </button>
  );
}

/** 파일의 작은 그림. `src`를 주면 원본 대신 그 주소(변환 결과)를 그립니다. */
export function MediaThumbnail({ item, src = item.objectUrl }: { item: UploadedMedia; src?: string }) {
  // 360px보다 좁은 화면에서는 파일 이름이 한두 글자만 남지 않도록 줄입니다.
  const className = "size-12 max-[359px]:size-10 shrink-0 overflow-hidden rounded-sm bg-secondary object-cover";

  // 지원하지 않는 파일은 그릴 주소가 없어, 그대로 두면 깨진 이미지가 나옵니다.
  if (!src) {
    return (
      <span
        className={cn(className, "flex items-center justify-center text-destructive")}
        data-testid={`file-thumbnail-${item.id}`}
      >
        <FileIcon />
      </span>
    );
  }

  if (item.type === "video") {
    return (
      <span className="relative block">
        <video
          aria-label={`${item.name} 썸네일`}
          className={className}
          muted
          playsInline
          preload="metadata"
          src={src}
        />
        <span className="absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full bg-black/60 text-white">
          <PlayIcon className="size-3" />
        </span>
      </span>
    );
  }

  // 썸네일을 끌면 브라우저가 파일로 취급해, 화면에 놓는 순간 같은 이미지가 또 추가됩니다.
  return <img alt={`${item.name} 썸네일`} className={className} draggable={false} src={src} />;
}
